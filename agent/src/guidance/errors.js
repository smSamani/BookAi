const SAFE_ERROR_CODE = /^REPAIR_GUIDANCE_[A-Z0-9_]{2,79}$/;

export class RepairGuidanceError extends Error {
  constructor(code, message = "The repair guidance workflow operation failed.", {
    retryable = false,
    category = "workflow",
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "RepairGuidanceError";
    this.code = SAFE_ERROR_CODE.test(code) ? code : "REPAIR_GUIDANCE_FAILED";
    this.retryable = Boolean(retryable);
    this.category = category;
  }
}

export function safeRepairGuidanceError(error, fallbackCode = "REPAIR_GUIDANCE_FAILED") {
  if (error instanceof RepairGuidanceError) return error;
  return new RepairGuidanceError(fallbackCode, "The repair guidance workflow operation failed.", { cause: error });
}

export function repairGuidanceFailure(error, fallbackCode = "REPAIR_GUIDANCE_FAILED") {
  const safe = safeRepairGuidanceError(error, fallbackCode);
  return Object.freeze({ code: safe.code, retryable: safe.retryable });
}
