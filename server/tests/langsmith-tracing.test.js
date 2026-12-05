import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  resolveLangSmithTracingConfig,
  LangSmithConfigurationError,
} from "../config/langsmith.js";
import {
  createLangSmithTraceEnvelope,
  createLangSmithProviderClient,
  createLangSmithTracingAdapter,
  createUnavailableLangSmithTracingAdapter,
} from "../services/langsmithTracing.js";
import {
  LANGSMITH_TRACE_SCHEMA_VERSION,
  validateLangSmithTraceEnvelope,
} from "../../shared/contracts/langsmithTrace.js";

const STARTED_AT = "2026-08-11T10:00:00.000Z";
const COMPLETED_AT = "2026-08-11T10:00:00.125Z";

function localRun(overrides = {}) {
  const runId = overrides.runId || randomUUID();
  return {
    runId,
    channel: "whatsapp",
    route: "customer_response",
    workflowType: "booking",
    directive: "BOOKING_CREATED",
    status: "completed",
    outcomeCode: "RESPONSE_QUEUED",
    errorCode: null,
    errorCategory: null,
    retryable: null,
    policyCodes: ["CUSTOMER_RESPONSE_DIRECTIVE_APPROVED"],
    startedAt: STARTED_AT,
    completedAt: COMPLETED_AT,
    durationMs: 125,
    ...overrides,
  };
}

function envelope(overrides = {}) {
  return createLangSmithTraceEnvelope({
    localRun: localRun(overrides.localRun),
    environment: overrides.environment || "test",
  });
}

function testConfig(overrides = {}) {
  return {
    ...resolveLangSmithTracingConfig({
      env: {
        NODE_ENV: "test",
        AGENT_LANGSMITH_TRACING_ENABLED: "true",
        LANGSMITH_API_KEY: "fixture-langsmith-key",
        LANGSMITH_ENDPOINT: "https://example.invalid",
        LANGSMITH_PROJECT: "ifixnow-test",
        AGENT_LANGSMITH_TIMEOUT_MS: "250",
        AGENT_LANGSMITH_MAX_RETRIES: "1",
        AGENT_LANGSMITH_MAX_QUEUE_SIZE: "4",
      },
    }),
    ...overrides,
  };
}

describe("P8-T02 LangSmith configuration", () => {
  it("fails closed when ambient tracing is enabled but ignores project-only ambient variables", () => {
    for (const variable of ["LANGSMITH_TRACING", "LANGCHAIN_TRACING_V2", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING"]) {
      assert.throws(
        () => resolveLangSmithTracingConfig({
          env: { NODE_ENV: "test", [variable]: "true", LANGSMITH_PROJECT: "ambient-project" },
        }),
        (error) => error instanceof LangSmithConfigurationError
          && error.code === "langsmith_ambient_tracing_unsafe"
          && !String(error.message).includes("ambient-project"),
      );
    }
    const config = resolveLangSmithTracingConfig({
      env: {
        NODE_ENV: "test",
        LANGSMITH_PROJECT: "ambient-project",
        LANGCHAIN_PROJECT: "ambient-project",
        LANGCHAIN_API_KEY: "synthetic-ambient-key",
        LANGCHAIN_ENDPOINT: "https://example.invalid",
      },
    });
    assert.equal(config.enabled, false);
    assert.equal(config.project, null);
    assert.equal("background" in config, false);
    assert.equal(JSON.stringify(config).includes("ambient-project"), false);
  });

  it("requires a key and explicit non-default project only when enabled", () => {
    assert.throws(
      () => resolveLangSmithTracingConfig({ env: { NODE_ENV: "test", AGENT_LANGSMITH_TRACING_ENABLED: "true", LANGSMITH_PROJECT: "ifixnow-test" } }),
      LangSmithConfigurationError,
    );
    assert.throws(
      () => resolveLangSmithTracingConfig({ env: { NODE_ENV: "test", AGENT_LANGSMITH_TRACING_ENABLED: "true", LANGSMITH_API_KEY: "fixture", LANGSMITH_PROJECT: "default" } }),
      /cannot be default/,
    );
    const config = testConfig();
    assert.equal(config.enabled, true);
    assert.equal(config.environment, "test");
    assert.equal(config.project, "ifixnow-test");
    assert.equal(JSON.stringify(config).includes("fixture-langsmith-key"), false);
  });

  it("rejects unsafe endpoints and invalid bounds", () => {
    const base = {
      NODE_ENV: "test",
      AGENT_LANGSMITH_TRACING_ENABLED: "true",
      LANGSMITH_API_KEY: "fixture",
      LANGSMITH_PROJECT: "ifixnow-test",
    };
    assert.throws(() => resolveLangSmithTracingConfig({ env: { ...base, LANGSMITH_ENDPOINT: "http://example.invalid" } }), /HTTPS/);
    assert.throws(() => resolveLangSmithTracingConfig({ env: { ...base, LANGSMITH_ENDPOINT: "https://user:pass@example.invalid" } }), /credentials/);
    assert.throws(() => resolveLangSmithTracingConfig({ env: { ...base, AGENT_LANGSMITH_TIMEOUT_MS: "1" } }), /between/);
    assert.throws(() => resolveLangSmithTracingConfig({ env: { ...base, AGENT_LANGSMITH_MAX_RETRIES: "9" } }), /between/);
    assert.throws(() => resolveLangSmithTracingConfig({ env: { ...base, AGENT_LANGSMITH_SAMPLE_RATE: "1.1" } }), /between 0 and 1/);
  });

  it("enforces environment-separated production and staging projects", () => {
    const base = { AGENT_LANGSMITH_TRACING_ENABLED: "true", LANGSMITH_API_KEY: "fixture" };
    for (const variable of ["NODE_ENV", "APP_ENV", "ENVIRONMENT", "DEPLOYMENT_ENV"]) {
      const production = resolveLangSmithTracingConfig({
        env: { ...base, [variable]: "production", LANGSMITH_PROJECT: "ifixnow-production" },
      });
      assert.equal(production.environment, "production");
      assert.equal(production.productionLike, true);
      assert.equal(production.project, "ifixnow-production");
      assert.throws(
        () => resolveLangSmithTracingConfig({ env: { ...base, [variable]: "production", LANGSMITH_PROJECT: "ifixnow-development" } }),
        /production environment/,
      );

      const staging = resolveLangSmithTracingConfig({
        env: { ...base, [variable]: "staging", LANGSMITH_PROJECT: "ifixnow-staging" },
      });
      assert.equal(staging.environment, "staging");
      assert.equal(staging.productionLike, true);
      assert.equal(staging.project, "ifixnow-staging");
      assert.throws(
        () => resolveLangSmithTracingConfig({ env: { ...base, [variable]: "staging", LANGSMITH_PROJECT: "ifixnow-production" } }),
        /staging environment/,
      );
    }
    const productionWins = resolveLangSmithTracingConfig({
      env: { ...base, NODE_ENV: "development", DEPLOYMENT_ENV: "production", LANGSMITH_PROJECT: "ifixnow-production" },
    });
    assert.equal(productionWins.environment, "production");
    assert.throws(
      () => resolveLangSmithTracingConfig({
        env: { ...base, NODE_ENV: "development", DEPLOYMENT_ENV: "production", LANGSMITH_PROJECT: "ifixnow-development" },
      }),
      /production environment/,
    );
    const stagingWinsOverTest = resolveLangSmithTracingConfig({
      env: { ...base, NODE_ENV: "test", DEPLOYMENT_ENV: "staging", LANGSMITH_PROJECT: "ifixnow-staging" },
    });
    assert.equal(stagingWinsOverTest.environment, "staging");
    const productionWinsOverStaging = resolveLangSmithTracingConfig({
      env: { ...base, APP_ENV: "staging", DEPLOYMENT_ENV: "production", LANGSMITH_PROJECT: "ifixnow-production" },
    });
    assert.equal(productionWinsOverStaging.environment, "production");
  });
});

describe("P8-T02 trace envelope contract", () => {
  it("accepts a metadata-only root and bounded child span", () => {
    const root = envelope();
    const childId = randomUUID();
    const parsed = validateLangSmithTraceEnvelope({
      ...root,
      spans: [{
        spanId: childId,
        parentSpanId: root.traceId,
        name: "response",
        kind: "response",
        status: "completed",
        startedAt: STARTED_AT,
        completedAt: COMPLETED_AT,
        durationMs: 125,
        outcomeCode: "RESPONSE_QUEUED",
        errorCode: null,
        errorCategory: null,
        retryable: null,
      }],
    });
    assert.equal(parsed.schemaVersion, LANGSMITH_TRACE_SCHEMA_VERSION);
    assert.equal(parsed.spans[0].parentSpanId, root.traceId);
  });

  it("rejects content, provider data, arbitrary keys, invalid parents, cycles, and duplicate spans", () => {
    const root = envelope();
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, message: "customer content" }));
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, inputs: { text: "customer content" } }));
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, metadata: { phone: "+441234567890" } }));
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, spans: [{
      spanId: randomUUID(), parentSpanId: randomUUID(), name: "response", kind: "response", status: "completed",
      startedAt: STARTED_AT, completedAt: COMPLETED_AT, durationMs: 125, outcomeCode: "RESPONSE_QUEUED",
      errorCode: null, errorCategory: null, retryable: null,
    }] }));
    const spanId = randomUUID();
    const span = {
      spanId, parentSpanId: spanId, name: "response", kind: "response", status: "completed",
      startedAt: STARTED_AT, completedAt: COMPLETED_AT, durationMs: 125, outcomeCode: "RESPONSE_QUEUED",
      errorCode: null, errorCategory: null, retryable: null,
    };
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, spans: [span] }));
    assert.throws(() => validateLangSmithTraceEnvelope({ ...root, spans: [span, { ...span, spanId: randomUUID() }] }));
  });
});

describe("P8-T02 LangSmith adapter", () => {
  it("does not construct or call a provider in disabled or test-without-fake mode", async () => {
    let constructed = false;
    const disabled = createLangSmithTracingAdapter({
      config: resolveLangSmithTracingConfig({ env: { NODE_ENV: "test" } }),
      clientFactory: () => { constructed = true; throw new Error("must not construct"); },
    });
    assert.equal((await disabled.traceRun(envelope())).status, "disabled");
    const enabledWithoutFake = createLangSmithTracingAdapter({ config: testConfig(), clientFactory: () => { constructed = true; } });
    assert.equal((await enabledWithoutFake.traceRun(envelope())).status, "disabled");
    assert.equal(constructed, false);
  });

  it("exports one safe root with stable identity and no inputs or outputs", async () => {
    const calls = [];
    const adapter = createLangSmithTracingAdapter({ config: testConfig(), client: { async batchIngestRuns(value) { calls.push(value); } } });
    const trace = envelope();
    assert.equal((await adapter.traceRun(trace)).status, "accepted");
    await adapter.flush();
    assert.equal(calls.length, 1);
    const payload = calls[0].runCreates[0];
    assert.equal(payload.id, trace.localRunId);
    assert.equal(payload.trace_id, trace.localRunId);
    assert.deepEqual(payload.inputs, {});
    assert.deepEqual(payload.outputs, {});
    assert.equal(payload.project_name, "ifixnow-test");
    assert.deepEqual(payload.tags, ["ifixnow", "customer-response", "p8-t02"]);
    assert.equal(JSON.stringify(payload).includes("fixture-langsmith-key"), false);
    assert.equal(JSON.stringify(payload).includes("customer content"), false);
    assert.equal(adapter.getStats().queued, 1);
    assert.equal(adapter.getStats().exported, 1);
    await adapter.close();
  });

  it("uses deterministic sampling and exact application-owned retry bounds", async () => {
    let calls = 0;
    const adapter = createLangSmithTracingAdapter({
      config: testConfig({ sampleRate: 0 }),
      client: { async batchIngestRuns() { calls += 1; } },
    });
    assert.equal((await adapter.traceRun(envelope())).status, "sampled_out");
    await adapter.flush();
    assert.equal(calls, 0);
    await adapter.close();

    for (const maxRetries of [0, 1, 2]) {
      let attempts = 0;
      const retrying = createLangSmithTracingAdapter({
        config: testConfig({ maxRetries }),
        client: { async batchIngestRuns() { attempts += 1; throw Object.assign(new Error("provider unavailable"), { status: 503 }); } },
      });
      await retrying.traceRun(envelope());
      await retrying.flush({ timeoutMs: 2_000 });
      assert.equal(attempts, maxRetries + 1);
      assert.equal((await retrying.health()).status, "open");
      await retrying.close();
    }
  });

  it("disables SDK retries for both general and batch callers", () => {
    const client = createLangSmithProviderClient(testConfig({ maxRetries: 2 }));
    assert.equal(client.caller.maxRetries, 0);
    assert.equal(client.batchIngestCaller.maxRetries, 0);
  });

  it("drains queued traces before close and rejects new work while closing", async () => {
    const calls = [];
    let release;
    const firstStarted = new Promise((resolve) => {
      release = resolve;
    });
    let unblock;
    const blocked = new Promise((resolve) => { unblock = resolve; });
    const adapter = createLangSmithTracingAdapter({
      config: testConfig({ maxQueueSize: 4 }),
      client: {
        async batchIngestRuns({ runCreates }) {
          calls.push(runCreates[0].id);
          if (calls.length === 1) {
            release();
            await blocked;
          }
        },
      },
    });
    await adapter.traceRun(envelope({ localRun: { runId: "11111111-1111-4111-8111-111111111111" } }));
    await adapter.traceRun(envelope({ localRun: { runId: "22222222-2222-4222-8222-222222222222" } }));
    await firstStarted;
    const closing = adapter.close();
    assert.deepEqual(await adapter.traceRun(envelope({ localRun: { runId: "33333333-3333-4333-8333-333333333333" } })), {
      status: "dropped",
      reasonCode: "TRACE_CLOSING",
    });
    unblock();
    assert.deepEqual(await closing, { status: "flushed" });
    assert.deepEqual(calls, [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
    ]);
    assert.equal((await adapter.health()).status, "closed");
    await adapter.close();
  });

  it("drains multiple queued traces in order before the deadline", async () => {
    const calls = [];
    const adapter = createLangSmithTracingAdapter({
      config: testConfig({ maxQueueSize: 4 }),
      client: { async batchIngestRuns({ runCreates }) { calls.push(runCreates[0].id); } },
    });
    for (const id of [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    ]) await adapter.traceRun(envelope({ localRun: { runId: id } }));
    assert.deepEqual(await adapter.close(), { status: "flushed" });
    assert.deepEqual(calls, [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    ]);
  });

  it("keeps flush timeout separate from lifecycle close", async () => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    let started;
    const providerStarted = new Promise((resolve) => { started = resolve; });
    const adapter = createLangSmithTracingAdapter({
      config: testConfig({ maxQueueSize: 1 }),
      client: { async batchIngestRuns() { started(); await pending; } },
    });
    assert.equal((await adapter.traceRun(envelope())).status, "accepted");
    await providerStarted;
    assert.equal((await adapter.flush({ timeoutMs: 10 })).status, "timed_out");
    assert.equal((await adapter.health()).status, "open");
    release();
    await adapter.flush({ timeoutMs: 2_000 });
    await adapter.close();
    await adapter.close();
    assert.equal((await adapter.traceRun(envelope())).status, "dropped");
  });

  it("bounds close when the provider never resolves and drops only the remainder", async () => {
    let started;
    const providerStarted = new Promise((resolve) => { started = resolve; });
    const adapter = createLangSmithTracingAdapter({
      config: testConfig({ maxQueueSize: 4, shutdownTimeoutMs: 20 }),
      client: {
        async batchIngestRuns() {
          started();
          return new Promise(() => {});
        },
      },
    });
    await adapter.traceRun(envelope({ localRun: { runId: "11111111-1111-4111-8111-111111111111" } }));
    await adapter.traceRun(envelope({ localRun: { runId: "22222222-2222-4222-8222-222222222222" } }));
    await providerStarted;
    const result = await adapter.close();
    assert.equal(result.status, "timed_out");
    const stats = adapter.getStats();
    assert.equal(stats.status, "closed");
    assert.equal(stats.queued, 2);
    assert.equal(stats.dropped, 1);
    assert.equal((await adapter.traceRun(envelope())).reasonCode, "TRACE_CLOSED");
  });

  it("does not retry authentication, authorization, or malformed responses", async () => {
    for (const response of [
      Object.assign(new Error("unauthorized"), { status: 401 }),
      Object.assign(new Error("forbidden"), { status: 403 }),
      new Error("malformed"),
    ]) {
      let attempts = 0;
      const adapter = createLangSmithTracingAdapter({
        config: testConfig({ maxRetries: 2 }),
        client: { async batchIngestRuns() { attempts += 1; throw response; } },
      });
      await adapter.traceRun(envelope());
      await adapter.flush({ timeoutMs: 2_000 });
      assert.equal(attempts, 1);
      await adapter.close();
    }
  });
});

describe("P8-T02 disabled adapter", () => {
  it("has a stable no-op boundary", async () => {
    const adapter = createUnavailableLangSmithTracingAdapter();
    assert.equal(adapter.enabled, false);
    assert.equal((await adapter.health()).status, "disabled");
    assert.equal((await adapter.flush()).status, "disabled");
    assert.equal((await adapter.traceRun(envelope())).reasonCode, "TRACE_DISABLED");
    await adapter.close();
  });
});
