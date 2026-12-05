import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  TRACE_REDACTION_LIMITS,
  TRACE_REDACTION_POLICY,
  TRACE_REDACTION_POLICY_VERSION,
  redactTracePayload,
} from "../security/tracePiiRedaction.js";
import { createLangSmithTraceEnvelope, createLangSmithTracingAdapter } from "../services/langsmithTracing.js";

const PHONE_A = "+44 7000 111 222";
const PHONE_B = "+90 500 000 00 00";
const EMAIL = "fixture.customer@example.test";
const TRACKING_REFERENCE = "ATA-20260716-0994E7";
const SECRET = "fixture-langsmith-secret-value";

function traceEnvelope() {
  const runId = randomUUID();
  return createLangSmithTraceEnvelope({
    environment: "test",
    localRun: {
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
      startedAt: "2026-08-11T10:00:00.000Z",
      completedAt: "2026-08-11T10:00:00.125Z",
      durationMs: 125,
    },
  });
}

function adapterConfig(overrides = {}) {
  return {
    enabled: true,
    environment: "test",
    project: "ifixnow-test",
    endpoint: "https://example.invalid",
    timeoutMs: 250,
    maxRetries: 1,
    sampleRate: 1,
    maxQueueSize: 4,
    shutdownTimeoutMs: 250,
    ...overrides,
  };
}

function payloadWithMetadata(metadata) {
  return {
    id: randomUUID(),
    inputs: {},
    outputs: {},
    extra: { metadata },
  };
}

describe("trace-redaction-policy-v1", () => {
  it("exposes a strict static policy and preserves safe scalar metadata", () => {
    assert.equal(TRACE_REDACTION_POLICY_VERSION, "trace-redaction-policy-v1");
    assert.equal(TRACE_REDACTION_POLICY.version, TRACE_REDACTION_POLICY_VERSION);
    assert.equal(TRACE_REDACTION_POLICY.placeholderMode, "trace_local_ordinal");
    assert.deepEqual(redactTracePayload({ count: 3, enabled: true, empty: null, label: "safe" }).value, {
      count: 3,
      enabled: true,
      empty: null,
      label: "safe",
    });
  });

  it("redacts configured categories structurally and in bounded text", () => {
    const source = {
      phone: PHONE_A,
      secondPhone: PHONE_A,
      alternatePhone: PHONE_B,
      email: `(${EMAIL}),`,
      emailText: `Contact: (${EMAIL}),`,
      trackingReference: TRACKING_REFERENCE,
      customerName: "Fixture Customer",
      serviceAddress: "10 Downing Street",
      postcode: "B15 2TT",
      postalCode: "34710",
      payment: { cardNumber: "4111 1111 1111 1111", cvv: "123" },
      authorization: "Bearer fixture-token-value",
      secretText: "postgresql://fixture_user:fixture-password@localhost/fixture Bearer fixture-bearer api_key=fixture-api-key",
      privateKey: "fixture-private-material",
      nested: { note: `postcode B15 2TT and ${EMAIL}` },
    };
    const redacted = redactTracePayload(source);
    assert.equal(redacted.ok, true);
    assert.deepEqual(redacted.value.phone, "[PHONE_1]");
    assert.deepEqual(redacted.value.secondPhone, "[PHONE_1]");
    assert.deepEqual(redacted.value.alternatePhone, "[PHONE_2]");
    assert.equal(redacted.value.email, "[EMAIL_1]");
    assert.equal(redacted.value.emailText, "Contact: ([EMAIL_1]),");
    assert.equal(redacted.value.trackingReference, "[TRACKING_REFERENCE_1]");
    assert.equal(redacted.value.customerName, "[CUSTOMER_NAME_1]");
    assert.equal(redacted.value.serviceAddress, "[ADDRESS_1]");
    assert.equal(redacted.value.postcode, "[POSTCODE_1]");
    assert.equal(redacted.value.postalCode, "[POSTCODE_2]");
    assert.deepEqual(redacted.value.payment, "[PAYMENT_DATA]");
    assert.doesNotMatch(JSON.stringify(redacted.value), /fixture-token-value|fixture\.customer@example\.test|ATA-20260716-0994E7|10 Downing Street|fixture-password|fixture-bearer|fixture-api-key|fixture-private-key/i);
    assert.equal(source.phone, PHONE_A);
    assert.equal(source.payment.cardNumber, "4111 1111 1111 1111");
  });

  it("redacts supported phone formats while preserving ordinary numeric metadata", () => {
    const redacted = redactTracePayload({ phones: [PHONE_A, "+447000111222", "07400 111222", PHONE_B], values: [20260811, "1234567890", "2026-08-11", "4111 1111 1111 1112"] });
    assert.equal(redacted.ok, true);
    assert.deepEqual(redacted.value.phones, ["[PHONE_1]", "[PHONE_1]", "[PHONE_2]", "[PHONE_3]"]);
    assert.deepEqual(redacted.value.values, [20260811, "1234567890", "2026-08-11", "4111 1111 1111 1112"]);
  });

  it("uses a trace-local placeholder context rather than a global identifier", () => {
    const first = redactTracePayload({ phone: PHONE_A });
    const second = redactTracePayload({ phone: PHONE_A });
    assert.equal(first.value.phone, "[PHONE_1]");
    assert.equal(second.value.phone, "[PHONE_1]");
    assert.equal(JSON.stringify(first).includes(PHONE_A), false);
    assert.equal(JSON.stringify(second).includes(PHONE_A), false);
  });

  it("handles nested values, errors, and rejects raw conversation content", () => {
    const error = new Error(`provider failed for ${EMAIL}`);
    error.code = "provider_failed";
    const redacted = redactTracePayload({ nested: [{ error }, { email: EMAIL }] });
    assert.equal(redacted.ok, true);
    assert.deepEqual(redacted.value.nested[0].error, { name: "Error", code: "provider_failed" });
    assert.equal(JSON.stringify(redacted).includes(EMAIL), false);
    assert.deepEqual(redactTracePayload({ inputs: { text: "raw customer message" } }), {
      ok: false,
      policyVersion: TRACE_REDACTION_POLICY_VERSION,
      reasonCode: "TRACE_REDACTION_UNEXPORTABLE_CONTENT",
    });
  });

  it("fails closed for cycles, depth, size, unsupported values, and prototype pollution", () => {
    const circular = { safe: "value" };
    circular.self = circular;
    assert.equal(redactTracePayload(circular).reasonCode, "TRACE_REDACTION_CIRCULAR");

    let deep = { value: "safe" };
    for (let index = 0; index < TRACE_REDACTION_LIMITS.maxDepth + 2; index += 1) deep = { deep };
    assert.equal(redactTracePayload(deep).reasonCode, "TRACE_REDACTION_MAX_DEPTH");
    assert.equal(redactTracePayload("x".repeat(TRACE_REDACTION_LIMITS.maxStringLength + 1)).reasonCode, "TRACE_REDACTION_OVERSIZE");
    assert.equal(redactTracePayload(Array.from({ length: TRACE_REDACTION_LIMITS.maxEntriesPerContainer + 1 }, () => "safe")).reasonCode, "TRACE_REDACTION_LIMIT");
    assert.equal(redactTracePayload({ unsupported: () => SECRET }).reasonCode, "TRACE_REDACTION_UNSUPPORTED");
    assert.equal(redactTracePayload(JSON.parse(`{"__proto__":{"secret":"${SECRET}"}}`)).reasonCode, "TRACE_REDACTION_UNSUPPORTED");

    // Bound actual processing work, not time spent descheduled by parallel CI
    // test workers. Preserve the one-second computation ceiling.
    const adversarialStart = process.cpuUsage();
    assert.equal(redactTracePayload("+".repeat(TRACE_REDACTION_LIMITS.maxStringLength)).ok, true);
    const processingCpu = process.cpuUsage(adversarialStart);
    assert.ok(processingCpu.user + processingCpu.system < 1_000_000);
  });

  it("does not classify invalid card numbers, UUIDs, timestamps, or tracking near-matches as PII", () => {
    const safe = {
      invalidCard: "4111 1111 1111 1112",
      uuid: "11111111-1111-4111-8111-111111111111",
      timestamp: "2026-07-16T09:94:00.000Z",
      nearReference: "ATA-20260716-0994E",
      amount: "4111111111111112",
    };
    const result = redactTracePayload(safe);
    assert.equal(result.ok, true);
    assert.deepEqual(result.value, safe);
  });
});

describe("LangSmith outbound trace privacy boundary", () => {
  it("redacts the complete fake provider payload while keeping inputs and outputs empty", async () => {
    const calls = [];
    const adapter = createLangSmithTracingAdapter({
      config: adapterConfig(),
      client: { async batchIngestRuns(value) { calls.push(value); } },
      payloadFactory: (envelope) => ({
        ...payloadWithMetadata({
          phone: PHONE_A,
          email: EMAIL,
          customerName: "Fixture Customer",
          address: "10 Downing Street",
          postcode: "B15 2TT",
          trackingReference: TRACKING_REFERENCE,
          paymentToken: "fixture-payment-token",
          apiKey: SECRET,
        }),
        id: envelope.traceId,
      }),
    });
    await adapter.traceRun(traceEnvelope());
    assert.equal((await adapter.flush({ timeoutMs: 5_000 })).status, "flushed");
    assert.equal(calls.length, 1);
    const payload = calls[0].runCreates[0];
    assert.deepEqual(payload.inputs, {});
    assert.deepEqual(payload.outputs, {});
    assert.doesNotMatch(JSON.stringify(payload), /\+44|fixture\.customer@example\.test|Fixture Customer|10 Downing Street|B15 2TT|ATA-20260716-0994E7|fixture-payment-token|fixture-langsmith-secret-value/i);
    assert.equal(payload.extra.metadata.phone, "[PHONE_1]");
    assert.equal(payload.extra.metadata.email, "[EMAIL_1]");
    assert.equal(payload.extra.metadata.paymentToken, "[PAYMENT_DATA]");
    await adapter.close();
  });

  it("blocks an unsafe post-redaction payload before provider submission and keeps the queue usable", async () => {
    const calls = [];
    const logs = [];
    let payloadCount = 0;
    const adapter = createLangSmithTracingAdapter({
      config: adapterConfig(),
      logger: { warn(value) { logs.push(value); } },
      client: { async batchIngestRuns(value) { calls.push(value); } },
      payloadFactory: (envelope) => {
        payloadCount += 1;
        if (payloadCount === 1) return { ...payloadWithMetadata({}), unsafe: () => PHONE_A };
        return { ...payloadWithMetadata({ safe: "value" }), id: envelope.traceId };
      },
    });
    await adapter.traceRun(traceEnvelope());
    await adapter.traceRun(traceEnvelope());
    assert.equal((await adapter.flush({ timeoutMs: 5_000 })).status, "flushed");
    assert.equal(calls.length, 1);
    assert.equal(adapter.getStats().failed, 1);
    assert.equal(adapter.getStats().exported, 1);
    assert.equal(JSON.stringify(logs).includes(PHONE_A), false);
    await adapter.close();
  });

  it("does not call or retry the provider for deterministic privacy rejection", async () => {
    let calls = 0;
    const adapter = createLangSmithTracingAdapter({
      config: adapterConfig({ maxRetries: 2 }),
      client: { async batchIngestRuns() { calls += 1; } },
      payloadFactory: () => ({ inputs: { customerMessage: PHONE_A }, outputs: {} }),
    });
    await adapter.traceRun(traceEnvelope());
    assert.equal((await adapter.flush({ timeoutMs: 5_000 })).status, "flushed");
    assert.equal(calls, 0);
    assert.equal(adapter.getStats().failed, 1);
    await adapter.close();
  });
});
