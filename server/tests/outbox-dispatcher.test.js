import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { resolveOutboxDispatcherConfig } from "../config/outboxDispatcher.js";
import { adapterError } from "../integrations/whatsapp/errors.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createOutboundDeliveryService } from "../services/outboundDeliveryService.js";
import { createOutboxScanner } from "../services/outboxScanner.js";
import { createOutboxDispatcher } from "../services/outboxDispatcher.js";
import { createOutboxDeliveryWorker } from "../workers/outboxDeliveryWorker.js";

const KEY = Buffer.alloc(32, 11).toString("base64");

function validConfig(overrides = {}) {
  return {
    enabled: true,
    scanIntervalMs: 5_000,
    scanBatchSize: 20,
    workerConcurrency: 1,
    leaseDurationMs: 30_000,
    maxAttempts: 3,
    retryBaseDelayMs: 100,
    retryMaxDelayMs: 1_000,
    shutdownGraceMs: 1_000,
    ...overrides,
  };
}

function fixture({ target = "15551234567@c.us", recipientTarget = true } = {}) {
  const outboxId = randomUUID();
  const messageId = randomUUID();
  const conversationId = randomUUID();
  const identityId = randomUUID();
  const protector = createRecipientTargetProtector({ key: KEY, keyVersion: "v1" });
  const targetEnvelope = recipientTarget
    ? protector.protect({ channel: "whatsapp", normalizedTarget: target, identityId })
    : null;
  const state = {
    id: outboxId,
    messageId,
    conversationId,
    channel: "whatsapp",
    recipientIdentityId: identityId,
    status: "pending",
    sendPhase: "not_started",
    attemptCount: 0,
    leaseToken: null,
    availableAt: new Date().toISOString(),
  };
  const calls = [];
  const context = {
    outbox: { ...state },
    message: {
      id: messageId,
      conversationId,
      channel: "whatsapp",
      direction: "outbound",
      contentType: "text",
      recipientChannelIdentityId: identityId,
      status: "queued",
      text: "Synthetic Outbox response",
      metadata: {},
    },
    recipientTarget: targetEnvelope ? {
      identityId,
      channel: "whatsapp",
      ...targetEnvelope,
      sessionName: "default",
      updatedAt: new Date().toISOString(),
    } : null,
  };

  const repository = {
    calls,
    state,
    context,
    async claimOutboxMessage(id) {
      calls.push("claim");
      if (id !== state.id || state.status !== "pending" || state.sendPhase !== "not_started") return undefined;
      state.status = "processing";
      state.sendPhase = "claimed";
      state.attemptCount += 1;
      state.leaseToken = randomUUID();
      return { ...state };
    },
    async findOutboxDeliveryContext(id) {
      calls.push("context");
      if (id !== state.id) return undefined;
      return {
        ...context,
        outbox: { ...context.outbox, ...state },
      };
    },
    async markOutboxSubmissionStarted(id, token) {
      calls.push("submission_started");
      assert.equal(id, state.id);
      assert.equal(token, state.leaseToken);
      state.sendPhase = "submission_started";
    },
    async completeOutboxAccepted(id, token, externalMessageId) {
      calls.push("complete");
      assert.equal(id, state.id);
      assert.equal(token, state.leaseToken);
      assert.match(externalMessageId, /^\d+@c\.us$/);
      state.status = "sent";
      state.sendPhase = "provider_accepted";
      state.externalMessageId = externalMessageId;
      state.leaseToken = null;
    },
    async rescheduleOutboxTransient(id, token, failureCode, { retryAt }) {
      calls.push("reschedule");
      assert.equal(id, state.id);
      assert.equal(token, state.leaseToken);
      assert.equal(failureCode, "provider_unavailable");
      assert.ok(new Date(retryAt).getTime() >= Date.now() - 5_000);
      state.status = "pending";
      state.sendPhase = "not_started";
      state.leaseToken = null;
    },
    async markOutboxOutcomeUnknown(id, token, { failureCode }) {
      calls.push("outcome_unknown");
      assert.equal(id, state.id);
      assert.equal(token, state.leaseToken);
      assert.equal(failureCode, "provider_outcome_unknown");
      state.status = "failed";
      state.sendPhase = "outcome_unknown";
      state.leaseToken = null;
    },
    async markOutboxDeadLetter(id, failureCode, { leaseToken }) {
      calls.push("dead_letter");
      assert.equal(id, state.id);
      assert.equal(leaseToken, state.leaseToken);
      assert.ok(failureCode);
      state.status = "dead_letter";
      state.sendPhase = "not_started";
      state.leaseToken = null;
    },
    async listAvailableOutbox() {
      return state.status === "pending" ? [{ ...state }] : [];
    },
    async recoverExpiredOutboxLeases() {
      return [];
    },
    async getOutboxDeliveryMetrics() {
      return { pending: state.status === "pending" ? 1 : 0, eligible: 0, processing: state.status === "processing" ? 1 : 0, stalePreSend: 0, outcomeUnknown: state.sendPhase === "outcome_unknown" ? 1 : 0, deadLetter: state.status === "dead_letter" ? 1 : 0 };
    },
  };
  return { outboxId, protector, repository, state, calls };
}

function acceptedResult() {
  return {
    provider: "waha",
    sessionName: "default",
    externalMessageId: "15551234567@c.us",
    externalChatId: "15551234567@c.us",
    acceptedAt: new Date().toISOString(),
    providerStatus: "accepted",
  };
}

describe("Outbox dispatcher configuration", () => {
  it("is disabled without Redis, adapter, or encryption requirements", () => {
    const config = resolveOutboxDispatcherConfig({ env: { NODE_ENV: "test" } });
    assert.equal(config.enabled, false);
    assert.equal(config.scanBatchSize, 20);
  });

  it("requires PostgreSQL, Redis, and an enabled adapter when enabled", () => {
    assert.throws(
      () => resolveOutboxDispatcherConfig({ env: { OUTBOX_DISPATCHER_ENABLED: "true" }, driver: "json" }),
      (error) => error.code === "outbox_dispatcher_postgres_required",
    );
    assert.throws(
      () => resolveOutboxDispatcherConfig({ env: { OUTBOX_DISPATCHER_ENABLED: "true" }, driver: "postgres", queue: { enabled: false }, whatsappAdapter: { enabled: true, requestTimeoutMs: 5_000 } }),
      (error) => error.code === "outbox_dispatcher_queue_required",
    );
    assert.throws(
      () => resolveOutboxDispatcherConfig({ env: { OUTBOX_DISPATCHER_ENABLED: "true" }, driver: "postgres", queue: { enabled: true }, whatsappAdapter: { enabled: false, requestTimeoutMs: 5_000 } }),
      (error) => error.code === "outbox_dispatcher_adapter_required",
    );
  });

  it("bounds scan, retry, concurrency, and lease settings", () => {
    const config = resolveOutboxDispatcherConfig({
      env: {
        OUTBOX_DISPATCHER_ENABLED: "true",
        OUTBOX_SCAN_INTERVAL_MS: "2000",
        OUTBOX_SCAN_BATCH_SIZE: "4",
        OUTBOX_WORKER_CONCURRENCY: "2",
        OUTBOX_LEASE_DURATION_MS: "10000",
        OUTBOX_MAX_ATTEMPTS: "4",
        OUTBOX_RETRY_BASE_DELAY_MS: "200",
        OUTBOX_RETRY_MAX_DELAY_MS: "2000",
        OUTBOX_SHUTDOWN_GRACE_MS: "3000",
      },
      driver: "postgres",
      queue: { enabled: true },
      whatsappAdapter: { enabled: true, requestTimeoutMs: 5_000 },
    });
    assert.deepEqual(
      Object.fromEntries(Object.entries(config).filter(([key]) => key !== "defaults")),
      {
        enabled: true,
        scanIntervalMs: 2_000,
        scanBatchSize: 4,
        workerConcurrency: 2,
        leaseDurationMs: 10_000,
        maxAttempts: 4,
        retryBaseDelayMs: 200,
        retryMaxDelayMs: 2_000,
        shutdownGraceMs: 3_000,
      },
    );
    assert.throws(
      () => resolveOutboxDispatcherConfig({ env: { OUTBOX_DISPATCHER_ENABLED: "true", OUTBOX_SCAN_INTERVAL_MS: "999" }, driver: "postgres", queue: { enabled: true }, whatsappAdapter: { enabled: true, requestTimeoutMs: 5_000 } }),
      /OUTBOX_SCAN_INTERVAL_MS/,
    );
    assert.throws(
      () => resolveOutboxDispatcherConfig({ env: { OUTBOX_DISPATCHER_ENABLED: "true", OUTBOX_LEASE_DURATION_MS: "5000" }, driver: "postgres", queue: { enabled: true }, whatsappAdapter: { enabled: true, requestTimeoutMs: 5_000 } }),
      /OUTBOX_LEASE_DURATION_MS/,
    );
  });
});

describe("PostgreSQL-authoritative delivery service", () => {
  it("commits submission_started before sending and makes a duplicate job a no-op", async () => {
    const fixtureValue = fixture();
    let sends = 0;
    const adapter = {
      config: { sessionName: "default" },
      async sendText(input) {
        sends += 1;
        assert.equal(fixtureValue.state.sendPhase, "submission_started");
        assert.deepEqual(input, { sessionName: "default", recipientExternalId: "15551234567@c.us", text: "Synthetic Outbox response" });
        return acceptedResult();
      },
    };
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter,
      config: validConfig(),
      leaseOwner: "fixture-worker",
    });
    const delivered = await service.process(fixtureValue.outboxId);
    const duplicate = await service.process(fixtureValue.outboxId);
    assert.equal(delivered.outcome, "sent");
    assert.equal(duplicate.outcome, "noop");
    assert.equal(sends, 1);
    assert.deepEqual(fixtureValue.calls.slice(0, 5), ["claim", "context", "submission_started", "complete", "claim"]);
    assert.equal(fixtureValue.state.status, "sent");
  });

  it("reschedules a safe transient failure with bounded PostgreSQL timing", async () => {
    const fixtureValue = fixture();
    const adapter = {
      config: { sessionName: "default" },
      async sendText() {
        throw adapterError("provider_unavailable", "Synthetic provider unavailable", { retryable: true });
      },
    };
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter,
      config: validConfig({ maxAttempts: 2 }),
      leaseOwner: "fixture-worker",
    });
    const result = await service.process(fixtureValue.outboxId);
    assert.equal(result.outcome, "rescheduled");
    assert.equal(fixtureValue.state.status, "pending");
    assert.equal(fixtureValue.state.sendPhase, "not_started");
    assert.equal(fixtureValue.state.leaseToken, null);
  });

  it("dead-letters missing recipient targets without calling the adapter", async () => {
    const fixtureValue = fixture({ recipientTarget: false });
    let sends = 0;
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter: { config: { sessionName: "default" }, async sendText() { sends += 1; return acceptedResult(); } },
      config: validConfig(),
      leaseOwner: "fixture-worker",
    });
    const result = await service.process(fixtureValue.outboxId);
    assert.equal(result.outcome, "dead_letter");
    assert.equal(fixtureValue.state.status, "dead_letter");
    assert.equal(sends, 0);
    assert.equal(fixtureValue.calls.includes("submission_started"), false);
  });

  it("quarantines an ambiguous outcome and never replays it", async () => {
    const fixtureValue = fixture();
    let sends = 0;
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter: {
        config: { sessionName: "default" },
        async sendText() {
          sends += 1;
          throw adapterError("unknown_outcome", "Synthetic ambiguous provider result", { retryable: false });
        },
      },
      config: validConfig(),
      leaseOwner: "fixture-worker",
    });
    const first = await service.process(fixtureValue.outboxId);
    const second = await service.process(fixtureValue.outboxId);
    assert.equal(first.outcome, "outcome_unknown");
    assert.equal(second.outcome, "noop");
    assert.equal(fixtureValue.state.sendPhase, "outcome_unknown");
    assert.equal(sends, 1);
  });

  it("does not call the Adapter when the durable submission boundary fails", async () => {
    const fixtureValue = fixture();
    fixtureValue.repository.markOutboxSubmissionStarted = async () => {
      fixtureValue.calls.push("submission_boundary_failed");
      throw Object.assign(new Error("fixture database unavailable"), { code: "repository_unavailable" });
    };
    let sends = 0;
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter: { config: { sessionName: "default" }, async sendText() { sends += 1; return acceptedResult(); } },
      config: validConfig(),
      leaseOwner: "fixture-worker",
    });
    const result = await service.process(fixtureValue.outboxId);
    assert.equal(result.outcome, "deferred");
    assert.equal(sends, 0);
    assert.equal(fixtureValue.state.sendPhase, "claimed");
  });
});

describe("scanner and worker contracts", () => {
  it("enqueues bounded opaque jobs and leaves PostgreSQL unchanged when Redis fails", async () => {
    const fixtureValue = fixture();
    const jobs = [];
    const scanner = createOutboxScanner({
      outboxRepository: fixtureValue.repository,
      queueRuntime: {
        async addJob(name, jobName, data, options) {
          jobs.push({ name, jobName, data, options });
        },
      },
      config: validConfig({ scanBatchSize: 1 }),
    });
    const result = await scanner.scanOnce();
    assert.equal(result.enqueued, 1);
    assert.deepEqual(jobs[0].data, { outboxId: fixtureValue.outboxId });
    assert.equal(jobs[0].options.jobId, `outbox-${fixtureValue.outboxId}`);
    assert.equal(jobs[0].options.attempts, 1);
    assert.deepEqual(Object.keys(jobs[0].data), ["outboxId"]);
    assert.equal(JSON.stringify(jobs).includes("Synthetic Outbox response"), false);
    assert.equal(JSON.stringify(jobs).includes("15551234567@c.us"), false);

    const failingScanner = createOutboxScanner({
      outboxRepository: fixtureValue.repository,
      queueRuntime: { async addJob() { throw Object.assign(new Error("Redis unavailable"), { code: "redis_unavailable" }); } },
      config: validConfig(),
    });
    const failed = await failingScanner.scanOnce();
    assert.equal(failed.enqueueFailures, 1);
    assert.equal(fixtureValue.state.status, "pending");
  });

  it("keeps Worker business logic in the delivery service and bounds shutdown", async () => {
    const fixtureValue = fixture();
    const adapter = { config: { sessionName: "default" }, async sendText() { return acceptedResult(); } };
    const service = createOutboundDeliveryService({
      outboxRepository: fixtureValue.repository,
      recipientTargetProtector: fixtureValue.protector,
      adapter,
      config: validConfig(),
      leaseOwner: "fixture-worker",
    });
    let processor;
    let workerOptions;
    const queueRuntime = {
      async createWorker(_name, callback, options) {
        processor = callback;
        workerOptions = options;
        return {
          on() {},
          async close() {},
        };
      },
    };
    const controller = await createOutboxDeliveryWorker({ queueRuntime, deliveryService: service, config: validConfig() });
    const result = await processor({ data: { outboxId: fixtureValue.outboxId } });
    assert.equal(result.outcome, "sent");
    assert.equal(workerOptions.concurrency, 1);
    assert.equal(workerOptions.autorun, true);
    await controller.close();
    assert.equal(controller.health().running, false);
  });

  it("creates no scanner or Worker when disabled", async () => {
    let workers = 0;
    const dispatcher = createOutboxDispatcher({
      config: { enabled: false },
      queueRuntime: { async createWorker() { workers += 1; } },
    });
    assert.equal(await dispatcher.start(), false);
    assert.equal(workers, 0);
    assert.equal((await dispatcher.health()).status, "disabled");
  });
});
