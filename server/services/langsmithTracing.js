import { createHash } from "node:crypto";
import { Client } from "langsmith";
import {
  LANGSMITH_TRACE_ROOT_NAME,
  LANGSMITH_TRACE_SCHEMA_VERSION,
  createLegacyUnknownAgentVersionMetadata,
  validateLangSmithTraceEnvelope,
} from "../../shared/contracts/langsmithTrace.js";
import { redactTraceMetadata, redactTracePayload } from "../security/tracePiiRedaction.js";

const FIXED_TAGS = Object.freeze(["ifixnow", "customer-response", "p8-t02"]);
const MAX_DIAGNOSTIC_CODE_LENGTH = 80;

function safeCode(value, fallback) {
  return typeof value === "string" && /^[A-Z][A-Z0-9_.-]{1,79}$/.test(value) ? value : fallback;
}

function safeDiagnosticCode(value) {
  return safeCode(value, "TRACE_EXPORT_FAILED").slice(0, MAX_DIAGNOSTIC_CODE_LENGTH);
}

function logSafe(logger, event, fields = {}) {
  if (typeof logger?.warn === "function") {
    try { logger.warn({ event, ...fields }); } catch { /* diagnostics must never affect service */ }
  }
}

function hashBucket(value) {
  const digest = createHash("sha256").update(`langsmith-sample:${value}`, "utf8").digest("hex");
  return Number.parseInt(digest.slice(0, 8), 16) / 0x1_0000_0000;
}

function errorStatus(error) {
  const value = error?.status ?? error?.statusCode ?? error?.response?.status;
  return Number.isInteger(Number(value)) ? Number(value) : null;
}

function isTimeout(error) {
  return error?.name === "TimeoutError"
    || error?.name === "AbortError"
    || error?.code === "ETIMEDOUT"
    || error?.code === "ECONNABORTED"
    || /timeout|timed out/i.test(String(error?.message || ""));
}

function isRetryable(error) {
  const status = errorStatus(error);
  return isTimeout(error)
    || status === 408
    || status === 425
    || status === 429
    || (status !== null && status >= 500 && status <= 599)
    || ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(error?.code);
}

function providerError(code, status = null) {
  const error = new Error(code);
  error.safeCode = code;
  error.status = status;
  return error;
}

function assertProviderResult(result) {
  if (result === undefined || result === null || result === true) return;
  if (!result || typeof result !== "object" || Array.isArray(result)) throw providerError("TRACE_PROVIDER_RESPONSE_INVALID");
  const status = result.status ?? result.statusCode;
  if (result.ok === false || (status !== undefined && (!Number.isInteger(Number(status)) || Number(status) < 200 || Number(status) >= 300))) {
    throw providerError("TRACE_PROVIDER_REJECTED", Number.isInteger(Number(status)) ? Number(status) : null);
  }
  if (result.ok === true || result.accepted === true || (status !== undefined && Number(status) >= 200 && Number(status) < 300)) return;
  throw providerError("TRACE_PROVIDER_RESPONSE_INVALID");
}

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("Trace export timed out."), { name: "TimeoutError", safeCode: "TRACE_EXPORT_TIMEOUT" })), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function retryDelay(attempt) {
  return Math.min(250 * (2 ** attempt), 1_000);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

export function createLangSmithProviderClient(config) {
  const providerClient = new Client({
    apiUrl: config.endpoint,
    apiKey: config.apiKey,
    workspaceId: config.workspaceId || undefined,
    timeout_ms: config.timeoutMs,
    callerOptions: {
      maxConcurrency: 1,
      maxRetries: 0,
      maxQueueSizeBytes: 512 * 1024,
    },
    hideInputs: true,
    hideOutputs: true,
    hideMetadata: redactTraceMetadata,
    omitTracedRuntimeInfo: true,
    autoBatchTracing: false,
    manualFlushMode: true,
    tracingMode: "langsmith",
    blockOnRootRunFinalization: true,
    maxIngestMemoryBytes: 512 * 1024,
    traceBatchConcurrency: 1,
  });
  // langsmith@0.8.9 applies its own default after callerOptions for the
  // general caller. Clamp both callers so the application retry loop remains
  // the only retry owner for every provider path.
  for (const caller of [providerClient.caller, providerClient.batchIngestCaller]) {
    if (caller && typeof caller === "object" && "maxRetries" in caller) caller.maxRetries = 0;
  }
  return providerClient;
}

function providerPayload(envelope, config) {
  const metadata = {
    schema_version: LANGSMITH_TRACE_SCHEMA_VERSION,
    local_run_id: envelope.localRunId,
    environment: envelope.environment,
    channel: envelope.channel,
    route: envelope.route,
    workflow_type: envelope.workflowType,
    directive: envelope.directive,
    status: envelope.status,
    outcome_code: envelope.outcomeCode,
    error_code: envelope.errorCode,
    error_category: envelope.errorCategory,
    retryable: envelope.retryable,
    policy_codes: [...envelope.policyCodes],
    release_version: envelope.versionMetadata.releaseVersion,
    graph_usage: envelope.versionMetadata.graph.usage,
    ...(envelope.versionMetadata.graph.usage === "used"
      ? { graph_name: envelope.versionMetadata.graph.name, graph_version: envelope.versionMetadata.graph.version }
      : {}),
    prompt_usage: envelope.versionMetadata.prompt.usage,
    ...(envelope.versionMetadata.prompt.usage === "used"
      ? { prompt_key: envelope.versionMetadata.prompt.key, prompt_version: envelope.versionMetadata.prompt.version }
      : {}),
    model_usage: envelope.versionMetadata.model.usage,
    model_resolution: envelope.versionMetadata.model.resolution,
    ...(envelope.versionMetadata.model.usage === "used"
      ? {
        ...(envelope.versionMetadata.model.provider ? { model_provider: envelope.versionMetadata.model.provider } : {}),
        ...(envelope.versionMetadata.model.configuredModel ? { model_configured: envelope.versionMetadata.model.configuredModel } : {}),
        ...(envelope.versionMetadata.model.resolvedModel ? { model_resolved: envelope.versionMetadata.model.resolvedModel } : {}),
      }
      : {}),
    response_template_usage: envelope.versionMetadata.responseTemplate.usage,
    ...(envelope.versionMetadata.responseTemplate.usage === "used"
      ? {
        response_template_key: envelope.versionMetadata.responseTemplate.key,
        response_template_version: envelope.versionMetadata.responseTemplate.version,
      }
      : {}),
    response_flow_version: envelope.versionMetadata.responseFlowVersion,
    language_policy_version: envelope.versionMetadata.languagePolicyVersion,
    duration_ms: envelope.durationMs,
  };
  return {
    id: envelope.traceId,
    trace_id: envelope.traceId,
    name: LANGSMITH_TRACE_ROOT_NAME,
    run_type: "chain",
    project_name: config.project,
    start_time: envelope.startedAt,
    ...(envelope.completedAt ? { end_time: envelope.completedAt } : {}),
    inputs: {},
    outputs: {},
    extra: { metadata },
    tags: [...FIXED_TAGS],
    ...(envelope.errorCode ? { error: envelope.errorCode } : {}),
  };
}

function createDisabledAdapter(reason = "TRACE_DISABLED") {
  const result = Object.freeze({ status: "disabled", reasonCode: reason });
  return Object.freeze({
    enabled: false,
    traceRun: async () => result,
    flush: async () => Object.freeze({ status: "disabled", reasonCode: reason }),
    health: async () => Object.freeze({ enabled: false, status: "disabled", reasonCode: reason }),
    getStats: () => Object.freeze({ enabled: false, status: "disabled", reasonCode: reason, queued: 0, exported: 0, inFlight: 0 }),
    async close() {},
  });
}

export function createUnavailableLangSmithTracingAdapter(reason = "TRACE_DISABLED") {
  return createDisabledAdapter(reason);
}

export function createLangSmithTracingAdapter({ config, client, clientFactory = createLangSmithProviderClient, logger, payloadFactory = providerPayload } = {}) {
  if (!config?.enabled) return createDisabledAdapter("TRACE_DISABLED");
  if (config.environment === "test" && !client) return createDisabledAdapter("TRACE_TEST_CLIENT_REQUIRED");

  let providerClient;
  try {
    providerClient = client || clientFactory(config);
  } catch {
    return createDisabledAdapter("TRACE_CLIENT_UNAVAILABLE");
  }
  if (!providerClient || (typeof providerClient.batchIngestRuns !== "function" && typeof providerClient.createRun !== "function")) {
    return createDisabledAdapter("TRACE_CLIENT_UNAVAILABLE");
  }

  const queue = [];
  const idle = deferred();
  idle.resolve();
  let idleSignal = idle;
  let inFlight = 0;
  let lifecycle = "open";
  let closePromise = null;
  let pumpScheduled = false;
  const counters = { queued: 0, exported: 0, failed: 0, sampledOut: 0, dropped: 0, timedOut: 0 };
  let lastOutcome = "none";

  function signalIdle() {
    if (queue.length === 0 && inFlight === 0) {
      idleSignal.resolve();
      idleSignal = deferred();
    }
  }

  async function send(envelope) {
    let payload;
    try {
      const projected = payloadFactory(envelope, config);
      const redacted = redactTracePayload(projected);
      if (!redacted.ok) {
        logSafe(logger, "langsmith_trace_redaction_failed", { reasonCode: redacted.reasonCode });
        return { status: "failed", reasonCode: "TRACE_REDACTION_FAILED", privacyRejected: true };
      }
      payload = redacted.value;
    } catch {
      logSafe(logger, "langsmith_trace_redaction_failed", { reasonCode: "TRACE_REDACTION_FAILED" });
      return { status: "failed", reasonCode: "TRACE_REDACTION_FAILED", privacyRejected: true };
    }
    const call = typeof providerClient.batchIngestRuns === "function"
      ? () => providerClient.batchIngestRuns({ runCreates: [payload] })
      : () => providerClient.createRun(payload);
    let attempt = 0;
    while (true) {
      try {
        const result = await withTimeout(Promise.resolve().then(call), config.timeoutMs);
        assertProviderResult(result);
        return { status: "accepted", reasonCode: "TRACE_ACCEPTED" };
      } catch (error) {
        const timeout = isTimeout(error);
        const retryable = isRetryable(error);
        if (retryable && attempt < config.maxRetries) {
          await wait(retryDelay(attempt));
          attempt += 1;
          continue;
        }
        return {
          status: timeout ? "timed_out" : "failed",
          reasonCode: safeDiagnosticCode(error?.safeCode || (timeout ? "TRACE_EXPORT_TIMEOUT" : "TRACE_EXPORT_FAILED")),
        };
      }
    }
  }

  function schedulePump() {
    if (pumpScheduled) return;
    pumpScheduled = true;
    setImmediate(() => {
      pumpScheduled = false;
      while (lifecycle !== "closed" && queue.length > 0 && inFlight < 1) {
        const entry = queue.shift();
        inFlight += 1;
        void send(entry.envelope).then((result) => {
          lastOutcome = result.status === "accepted" ? "accepted" : result.status;
          if (result.status === "accepted") counters.exported += 1;
          else if (result.status === "timed_out") counters.timedOut += 1;
          else counters.failed += 1;
          if (result.status !== "accepted") logSafe(logger, "langsmith_trace_export_failed", { reasonCode: result.reasonCode });
        }).catch(() => {
          counters.failed += 1;
          lastOutcome = "failed";
          logSafe(logger, "langsmith_trace_export_failed", { reasonCode: "TRACE_EXPORT_FAILED" });
        }).finally(() => {
          inFlight -= 1;
          signalIdle();
          schedulePump();
        });
      }
      signalIdle();
    });
  }

  async function traceRun(input) {
    if (lifecycle !== "open") {
      return Object.freeze({ status: "dropped", reasonCode: lifecycle === "closing" ? "TRACE_CLOSING" : "TRACE_CLOSED" });
    }
    let envelope;
    try {
      envelope = validateLangSmithTraceEnvelope(input);
    } catch {
      counters.dropped += 1;
      lastOutcome = "dropped";
      logSafe(logger, "langsmith_trace_dropped", { reasonCode: "TRACE_ENVELOPE_INVALID" });
      return Object.freeze({ status: "dropped", reasonCode: "TRACE_ENVELOPE_INVALID" });
    }
    if (hashBucket(envelope.localRunId) >= config.sampleRate) {
      counters.sampledOut += 1;
      lastOutcome = "sampled_out";
      return Object.freeze({ status: "sampled_out", reasonCode: "TRACE_SAMPLED_OUT" });
    }
    if (queue.length + inFlight >= config.maxQueueSize) {
      counters.dropped += 1;
      lastOutcome = "dropped";
      logSafe(logger, "langsmith_trace_dropped", { reasonCode: "TRACE_BUFFER_FULL" });
      return Object.freeze({ status: "dropped", reasonCode: "TRACE_BUFFER_FULL" });
    }
    queue.push({ envelope });
    counters.queued += 1;
    if (queue.length + inFlight === 1) idleSignal = deferred();
    schedulePump();
    return Object.freeze({ status: "accepted", reasonCode: "TRACE_QUEUED", traceId: envelope.traceId });
  }

  async function flush({ timeoutMs = config.shutdownTimeoutMs } = {}) {
    if (queue.length === 0 && inFlight === 0) return Object.freeze({ status: "flushed" });
    schedulePump();
    const timeout = Math.max(1, Number(timeoutMs) || config.shutdownTimeoutMs);
    let timer;
    const timed = new Promise((resolve) => { timer = setTimeout(() => resolve(false), timeout); });
    const completed = await Promise.race([idleSignal.promise.then(() => true), timed]);
    clearTimeout(timer);
    return completed
      ? Object.freeze({ status: "flushed" })
      : Object.freeze({ status: "timed_out", reasonCode: "TRACE_FLUSH_TIMEOUT" });
  }

  async function close() {
    if (closePromise) return closePromise;
    if (lifecycle === "closed") return;
    lifecycle = "closing";
    schedulePump();
    closePromise = (async () => {
      const result = await flush({ timeoutMs: config.shutdownTimeoutMs });
      lifecycle = "closed";
      const pending = queue.splice(0);
      if (pending.length > 0) {
        counters.dropped += pending.length;
        lastOutcome = "dropped";
      }
      signalIdle();
      return result;
    })();
    return closePromise;
  }

  return Object.freeze({
    enabled: true,
    traceRun,
    flush,
    health: async () => Object.freeze({ enabled: true, status: lifecycle, lastOutcome }),
    getStats: () => Object.freeze({ enabled: true, status: lifecycle, queued: queue.length, inFlight, lastOutcome, ...counters }),
    close,
  });
}

export function createLangSmithTraceEnvelope({ localRun, environment } = {}) {
  const versionMetadata = localRun.versionMetadata || createLegacyUnknownAgentVersionMetadata();
  return validateLangSmithTraceEnvelope({
    schemaVersion: LANGSMITH_TRACE_SCHEMA_VERSION,
    traceId: localRun.runId,
    localRunId: localRun.runId,
    name: LANGSMITH_TRACE_ROOT_NAME,
    runType: "chain",
    environment,
    channel: localRun.channel,
    route: localRun.route,
    workflowType: localRun.workflowType,
    directive: localRun.directive,
    status: localRun.status,
    outcomeCode: localRun.outcomeCode,
    errorCode: localRun.errorCode,
    errorCategory: localRun.errorCategory,
    retryable: localRun.retryable,
    policyCodes: [...localRun.policyCodes],
    versionMetadata,
    startedAt: localRun.startedAt,
    completedAt: localRun.completedAt,
    durationMs: localRun.durationMs,
    spans: [],
  });
}
