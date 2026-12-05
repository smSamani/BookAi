import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION,
  createDeterministicCustomerResponseVersionMetadata,
  createLegacyUnknownAgentVersionMetadata,
  serializeAgentVersionMetadata,
  validateAgentVersionMetadata,
  validateNewAgentVersionMetadata,
} from "../../shared/contracts/agentVersionMetadata.js";
import { resolveAgentVersionMetadataConfig, AgentVersionMetadataConfigurationError } from "../config/agentVersionMetadata.js";
import { createLangSmithTraceEnvelope, createLangSmithTracingAdapter } from "../services/langsmithTracing.js";

const RELEASE_A = "git-ac20c29653ed";
const RELEASE_B = "git-bbbbbbbbbbbb";

function metadata(releaseVersion = RELEASE_A) {
  return createDeterministicCustomerResponseVersionMetadata({
    releaseVersion,
    templateKey: "booking.created",
    templateVersion: "v1",
    responseFlowVersion: "customer-response-flow-v1",
    languagePolicyVersion: "customer-language-policy-v1",
  });
}

function localRun(versionMetadata = metadata()) {
  const runId = randomUUID();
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
    versionMetadata,
    startedAt: "2026-08-11T10:00:00.000Z",
    completedAt: "2026-08-11T10:00:00.125Z",
    durationMs: 125,
  };
}

function traceConfig() {
  return {
    enabled: true,
    environment: "test",
    project: "ifixnow-test",
    endpoint: "https://example.invalid",
    timeoutMs: 250,
    maxRetries: 0,
    sampleRate: 1,
    maxQueueSize: 4,
    shutdownTimeoutMs: 250,
  };
}

describe("P8-T04 agent behavior version metadata", () => {
  it("creates an immutable deterministic customer-response snapshot", () => {
    const value = metadata();
    assert.equal(value.schemaVersion, AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION);
    assert.equal(value.releaseVersion, RELEASE_A);
    assert.equal(value.graph.usage, "not_used");
    assert.equal(value.prompt.usage, "not_used");
    assert.equal(value.model.usage, "not_used");
    assert.equal(value.responseTemplate.usage, "used");
    assert.equal(value.responseTemplate.key, "booking.created");
    assert.equal(value.responseFlowVersion, "customer-response-flow-v1");
    assert.equal(value.languagePolicyVersion, "customer-language-policy-v1");
    assert.equal(Object.isFrozen(value), true);
    assert.equal(Object.isFrozen(value.responseTemplate), true);
    assert.equal(serializeAgentVersionMetadata(value), serializeAgentVersionMetadata({ ...value }));
    assert.doesNotMatch(JSON.stringify(value), /prompt text|template body|customer message|secret|token/i);
  });

  it("rejects unknown fields, unsafe identifiers, legacy new runs, and contradictory model states", () => {
    assert.throws(() => validateAgentVersionMetadata({ ...metadata(), unexpected: true }));
    assert.throws(() => createDeterministicCustomerResponseVersionMetadata({
      releaseVersion: "https://example.invalid/release",
      templateKey: "booking.created",
      templateVersion: "v1",
      responseFlowVersion: "customer-response-flow-v1",
      languagePolicyVersion: "customer-language-policy-v1",
    }));
    assert.throws(() => validateNewAgentVersionMetadata(createLegacyUnknownAgentVersionMetadata()));
    assert.throws(() => validateAgentVersionMetadata({
      ...metadata(),
      model: { usage: "used", provider: null, configuredModel: null, resolvedModel: null, resolution: "exact" },
    }));
    for (const value of ["latest", "main", "unknown", "legacy_unknown", " ", "user:password@release"]) {
      assert.throws(() => createDeterministicCustomerResponseVersionMetadata({
        releaseVersion: value,
        templateKey: "booking.created",
        templateVersion: "v1",
        responseFlowVersion: "customer-response-flow-v1",
        languagePolicyVersion: "customer-language-policy-v1",
      }));
    }
  });

  it("represents a provider model alias without pretending it is an exact revision", () => {
    const value = validateAgentVersionMetadata({
      ...metadata(),
      model: {
        usage: "used",
        provider: "gemini",
        configuredModel: "gemini-flash-lite-latest",
        resolvedModel: null,
        resolution: "configured_alias",
      },
    });
    assert.equal(value.model.resolution, "configured_alias");
    assert.equal(value.model.resolvedModel, null);
  });

  it("resolves explicit production releases and deterministic non-production fixtures", () => {
    assert.equal(resolveAgentVersionMetadataConfig({ env: { NODE_ENV: "test" } }).releaseVersion, "test-fixture");
    assert.equal(resolveAgentVersionMetadataConfig({ env: { NODE_ENV: "development" } }).releaseVersion, "local-development");
    assert.equal(resolveAgentVersionMetadataConfig({ env: { NODE_ENV: "production", APP_RELEASE_VERSION: RELEASE_A } }).releaseVersion, RELEASE_A);
    assert.throws(
      () => resolveAgentVersionMetadataConfig({ env: { NODE_ENV: "production" } }),
      AgentVersionMetadataConfigurationError,
    );
    assert.throws(
      () => resolveAgentVersionMetadataConfig({ env: { NODE_ENV: "production", APP_RELEASE_VERSION: "latest" } }),
      AgentVersionMetadataConfigurationError,
    );
  });

  it("projects the persisted snapshot into metadata-only LangSmith payloads", async () => {
    const calls = [];
    const adapter = createLangSmithTracingAdapter({
      config: traceConfig(),
      client: { async batchIngestRuns(value) { calls.push(value); } },
    });
    const trace = createLangSmithTraceEnvelope({ localRun: localRun(), environment: "test" });
    assert.equal((await adapter.traceRun(trace)).status, "accepted");
    await adapter.flush();
    const payload = calls[0].runCreates[0];
    assert.equal(payload.extra.metadata.release_version, RELEASE_A);
    assert.equal(payload.extra.metadata.graph_usage, "not_used");
    assert.equal(payload.extra.metadata.prompt_usage, "not_used");
    assert.equal(payload.extra.metadata.model_usage, "not_used");
    assert.equal(payload.extra.metadata.response_template_key, "booking.created");
    assert.equal(payload.extra.metadata.response_flow_version, "customer-response-flow-v1");
    assert.deepEqual(payload.inputs, {});
    assert.deepEqual(payload.outputs, {});
    assert.doesNotMatch(JSON.stringify(payload), /template body|customer message|graph state|model output|fixture-secret/i);
    await adapter.close();
  });

  it("keeps release A on a replayed trace while a new trace carries release B", () => {
    const oldTrace = createLangSmithTraceEnvelope({ localRun: localRun(metadata(RELEASE_A)), environment: "test" });
    const newTrace = createLangSmithTraceEnvelope({ localRun: localRun(metadata(RELEASE_B)), environment: "test" });
    assert.equal(oldTrace.versionMetadata.releaseVersion, RELEASE_A);
    assert.equal(newTrace.versionMetadata.releaseVersion, RELEASE_B);
  });
});
