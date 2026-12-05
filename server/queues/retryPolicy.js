import { redactSensitiveText } from "../security/redaction.js";

const JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const ALLOWED_OVERRIDE_KEYS = new Set(["attempts", "backoff", "jobId", "delay"]);

export class QueueJobOptionsError extends Error {
  constructor(message) {
    super(message);
    this.name = "QueueJobOptionsError";
    this.code = "queue_job_options_invalid";
  }
}

function boundedInteger(value, name, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new QueueJobOptionsError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function retentionOptions(config) {
  return {
    removeOnComplete: {
      age: config.completedJobRetentionAgeSeconds,
      count: config.completedJobRetentionCount,
    },
    removeOnFail: {
      age: config.failedJobRetentionAgeSeconds,
      count: config.failedJobRetentionCount,
    },
  };
}

export function createDefaultJobOptions(config) {
  return {
    attempts: config.defaultAttempts,
    backoff: {
      type: config.defaultBackoffType,
      delay: config.defaultBackoffDelayMs,
    },
    ...retentionOptions(config),
  };
}

function assertBackoffBound(delay, type, attempts, config) {
  const multiplier = type === "exponential" ? 2 ** Math.max(attempts - 1, 0) : 1;
  if (!Number.isSafeInteger(delay * multiplier) || delay * multiplier > config.maxBackoffDelayMs) {
    throw new QueueJobOptionsError("backoff would exceed the configured maximum delay.");
  }
}

function validateBackoff(backoff, config, attempts) {
  if (typeof backoff === "number") {
    const delay = boundedInteger(backoff, "backoff", 100, config.maxBackoffDelayMs);
    assertBackoffBound(delay, "fixed", attempts, config);
    return delay;
  }
  if (!backoff || typeof backoff !== "object" || Array.isArray(backoff)) {
    throw new QueueJobOptionsError("backoff must be a bounded delay or a fixed/exponential backoff object.");
  }
  const type = String(backoff.type || "").toLowerCase();
  if (!["fixed", "exponential"].includes(type)) throw new QueueJobOptionsError("backoff.type must be fixed or exponential.");
  const delay = boundedInteger(backoff.delay, "backoff.delay", 100, config.maxBackoffDelayMs);
  assertBackoffBound(delay, type, attempts, config);
  return {
    type,
    delay,
  };
}

export function validateJobOptions(overrides = {}, config) {
  if (!config || typeof config !== "object") throw new QueueJobOptionsError("Queue configuration is required.");
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new QueueJobOptionsError("Job options must be an object.");
  }
  const unknown = Object.keys(overrides).filter((key) => !ALLOWED_OVERRIDE_KEYS.has(key));
  if (unknown.length) throw new QueueJobOptionsError("Only bounded retry, delay, and stable job ID overrides are allowed.");

  const attempts = overrides.attempts === undefined
    ? config.defaultAttempts
    : boundedInteger(overrides.attempts, "attempts", 1, config.defaultAttempts);
  const result = {};
  if (overrides.attempts !== undefined) result.attempts = attempts;
  if (overrides.backoff !== undefined) {
    result.backoff = validateBackoff(overrides.backoff, config, attempts);
  }
  if (overrides.delay !== undefined) result.delay = boundedInteger(overrides.delay, "delay", 0, config.maxBackoffDelayMs);
  if (overrides.jobId !== undefined) {
    if (typeof overrides.jobId !== "string" || !JOB_ID_PATTERN.test(overrides.jobId)) {
      throw new QueueJobOptionsError("jobId must be an opaque identifier without colons and no longer than 128 characters.");
    }
    result.jobId = overrides.jobId;
  }
  return result;
}

export function sanitizeQueueFailure(error, { category } = {}) {
  const safeMessage = redactSensitiveText(error?.message || String(error || "Unknown queue failure."))
    .replace(/\b(?:password|passwd|secret|token|api[-_]?key)\s*[=:]\s*[^\s,;]+/gi, "[redacted credential]")
    .slice(0, 500);
  return Object.freeze({
    category: category || error?.failureCategory || (error?.retryable === false ? "permanent" : "transient"),
    code: error?.code ? redactSensitiveText(error.code).slice(0, 100) : "queue_job_failed",
    message: safeMessage,
  });
}

export function createSanitizedQueueError(error, options = {}) {
  const safe = sanitizeQueueFailure(error, options);
  const safeError = new Error(safe.message);
  safeError.name = "QueueJobFailure";
  safeError.code = safe.code;
  safeError.failureCategory = safe.category;
  safeError.retryable = error?.retryable !== undefined
    ? Boolean(error.retryable)
    : safe.category !== "permanent";
  if (safe.category === "permanent") safeError.permanent = true;
  if (safe.category === "uncertain_side_effect") safeError.uncertainSideEffect = true;
  return safeError;
}

export function classifyQueueFailure(error) {
  if (error?.uncertainSideEffect === true) return "uncertain_side_effect";
  if (error?.retryable === false || error?.permanent === true) return "permanent";
  return "transient";
}

export function isValidJobId(value) {
  return typeof value === "string" && JOB_ID_PATTERN.test(value);
}
