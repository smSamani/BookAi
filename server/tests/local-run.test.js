import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  LOCAL_RUN_MAX_DURATION_MS,
  deriveLocalRunIdempotencyKey,
  validateLocalRunRecord,
  validateLocalRunStartCommand,
} from "../../shared/contracts/localRun.js";
import { createDeterministicCustomerResponseVersionMetadata } from "../../shared/contracts/agentVersionMetadata.js";
import { createLocalRunService, LocalRunError } from "../services/localRunService.js";

const FIXED_START = "2026-08-11T10:00:00.000Z";
const FIXED_END = "2026-08-11T10:00:00.125Z";
const VERSION_METADATA = createDeterministicCustomerResponseVersionMetadata({
  releaseVersion: "test-fixture",
  templateKey: "booking.created",
  templateVersion: "v1",
  responseFlowVersion: "customer-response-flow-v1",
  languagePolicyVersion: "customer-language-policy-v1",
});

function startCommand(overrides = {}) {
  return {
    conversationId: randomUUID(),
    responseRequestId: randomUUID(),
    responseId: randomUUID(),
    outboxMessageId: randomUUID(),
    channel: "whatsapp",
    workflowType: "booking",
    workflowId: randomUUID(),
    workflowVersion: 1,
    route: "customer_response",
    directive: "BOOKING_CREATED",
    policyCodes: ["CUSTOMER_RESPONSE_DIRECTIVE_APPROVED"],
    nodePath: ["customer_response", "outbox_enqueue"],
    versionMetadata: VERSION_METADATA,
    ...overrides,
  };
}

function record(overrides = {}) {
  const commandFields = [
    "conversationId", "sourceTurnId", "processingBatchId", "invocationId", "responseRequestId", "responseId",
    "outboxMessageId", "channel", "workflowType", "workflowId", "workflowVersion", "route", "directive",
    "policyCodes", "nodePath",
  ];
  const input = startCommand(Object.fromEntries(commandFields
    .filter((field) => Object.hasOwn(overrides, field))
    .map((field) => [field, overrides[field]])));
  return {
    schemaVersion: "local-run-record-v1",
    runId: randomUUID(),
    conversationId: input.conversationId,
    sourceTurnId: null,
    processingBatchId: null,
    invocationId: null,
    responseRequestId: input.responseRequestId,
    responseId: input.responseId,
    outboxMessageId: input.outboxMessageId,
    idempotencyKey: deriveLocalRunIdempotencyKey(input),
    channel: input.channel,
    workflowType: input.workflowType,
    workflowId: input.workflowId,
    workflowVersion: input.workflowVersion,
    route: input.route,
    directive: input.directive,
    status: "running",
    startedAt: FIXED_START,
    completedAt: null,
    durationMs: null,
    outcomeCode: null,
    errorCode: null,
    errorCategory: null,
    retryable: null,
    policyCodes: input.policyCodes,
    nodePath: input.nodePath,
    versionMetadata: input.versionMetadata,
    createdAt: FIXED_START,
    updatedAt: FIXED_START,
    ...overrides,
  };
}

describe("P8-T01 local run contract", () => {
  it("accepts a bounded running customer-response record with opaque linkage", () => {
    const parsed = validateLocalRunRecord(record());
    assert.equal(parsed.schemaVersion, "local-run-record-v1");
    assert.equal(parsed.status, "running");
    assert.equal(parsed.outcomeCode, null);
    assert.equal(parsed.policyCodes.length, 1);
  });

  it("accepts a response-less completed run only with the no-response outcome", () => {
    const input = startCommand({ responseRequestId: null, responseId: null, outboxMessageId: null, invocationId: randomUUID() });
    const completed = record({
      conversationId: input.conversationId,
      responseRequestId: null,
      responseId: null,
      outboxMessageId: null,
      invocationId: input.invocationId,
      idempotencyKey: deriveLocalRunIdempotencyKey(input),
      status: "completed",
      completedAt: FIXED_END,
      durationMs: 125,
      outcomeCode: "NO_RESPONSE",
      updatedAt: FIXED_END,
    });
    assert.equal(validateLocalRunRecord(completed).outcomeCode, "NO_RESPONSE");
    assert.throws(() => validateLocalRunRecord({ ...completed, outcomeCode: "RESPONSE_QUEUED" }));
  });

  it("rejects malformed identifiers, invalid linkage, duplicate policy codes, and oversized fields", () => {
    assert.throws(() => validateLocalRunStartCommand({ ...startCommand(), conversationId: "not-a-uuid" }));
    assert.throws(() => validateLocalRunStartCommand({ ...startCommand(), responseId: null }));
    assert.throws(() => validateLocalRunStartCommand({ ...startCommand(), policyCodes: ["DUPLICATE", "DUPLICATE"] }));
    assert.throws(() => validateLocalRunStartCommand({ ...startCommand(), nodePath: Array.from({ length: 33 }, () => "node") }));
    assert.throws(() => validateLocalRunStartCommand({ ...startCommand(), unexpected: "rejected" }));
    assert.throws(() => validateLocalRunRecord({ ...record(), durationMs: LOCAL_RUN_MAX_DURATION_MS + 1, status: "completed", completedAt: FIXED_END, outcomeCode: "RESPONSE_QUEUED", updatedAt: FIXED_END }));
    assert.throws(() => validateLocalRunRecord({ ...record(), status: "failed", completedAt: FIXED_END, durationMs: 125, outcomeCode: "RESPONSE_QUEUED", errorCode: "LOCAL_RUN_UNEXPECTED_FAILURE", errorCategory: "dependency", retryable: true, updatedAt: FIXED_END }));
    assert.throws(() => validateLocalRunRecord({ ...record(), status: "aborted", completedAt: FIXED_END, durationMs: 125, outcomeCode: "RUN_ABORTED", errorCode: "LOCAL_RUN_ABORTED", errorCategory: "internal", retryable: false, updatedAt: FIXED_END }));
  });

  it("does not provide fields for customer content, provider data, secrets, or private reasoning", () => {
    assert.throws(() => validateLocalRunRecord({ ...record(), questionText: "private customer content" }));
    assert.throws(() => validateLocalRunRecord({ ...record(), providerResponse: { ok: true } }));
    assert.throws(() => validateLocalRunRecord({ ...record(), apiKey: "secret" }));
    assert.throws(() => validateLocalRunRecord({ ...record(), stackTrace: "private stack" }));
    assert.throws(() => validateLocalRunRecord({ ...record(), prompt: "private prompt" }));
  });

  it("derives stable idempotency identities from server-owned correlation IDs", () => {
    const input = startCommand();
    assert.equal(deriveLocalRunIdempotencyKey(input), `local-run-v1:response:${input.responseId}`);
    const invocation = startCommand({ responseRequestId: null, responseId: null, outboxMessageId: null, invocationId: randomUUID() });
    assert.equal(deriveLocalRunIdempotencyKey(invocation), `local-run-v1:invocation:${invocation.invocationId}`);
  });
});

describe("P8-T01 local run service", () => {
  it("uses an injected clock and server-owned run ID", async () => {
    const calls = [];
    const repository = {
      async startRun(input) {
        calls.push(input);
        return { created: true, run: { runId: input.runId, status: "running" } };
      },
      async completeRun() {},
    };
    const service = createLocalRunService({ repository, clock: () => FIXED_START });
    const input = startCommand();
    await service.startRun(input);
    assert.equal(calls.length, 1);
    assert.match(calls[0].runId, /^[0-9a-f-]{36}$/);
    assert.equal(calls[0].startedAt, FIXED_START);
    assert.equal(Object.hasOwn(calls[0], "rawContent"), false);
  });

  it("rejects completion when the injected clock precedes the persisted start", async () => {
    const run = record();
    const service = createLocalRunService({
      repository: {
        async startRun() {},
        async completeRun() { throw new Error("must not complete"); },
        async findById() { return run; },
      },
      clock: () => "2026-08-11T09:59:59.999Z",
    });
    await assert.rejects(
      service.completeRun({ runId: run.runId, responseRequestId: run.responseRequestId, responseId: run.responseId, outboxMessageId: run.outboxMessageId, outcomeCode: "RESPONSE_QUEUED" }),
      (error) => error instanceof LocalRunError && error.code === "LOCAL_RUN_CLOCK_REGRESSION",
    );
  });
});
