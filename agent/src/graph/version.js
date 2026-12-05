export const FOUNDATION_GRAPH_NAME = "ifixnow_foundation";
export const FOUNDATION_GRAPH_VERSION = "ifixnow-customer-agent-foundation-v1";
export const FOUNDATION_CHECKPOINT_NAMESPACE = "ifixnow.foundation.v1";
export const BOOKING_CHECKPOINT_NAMESPACE = "ifixnow.booking.v1";
export const STATUS_CHECKPOINT_NAMESPACE = "ifixnow.status.v1";
export const GUIDANCE_CHECKPOINT_NAMESPACE = "ifixnow.guidance.v1";

export const FOUNDATION_POLICY_CODES = Object.freeze({
  INVOCATION_VALIDATED: "foundation.invocation_validated",
  BATCH_PROJECTION_LOADED: "foundation.batch_projection_loaded",
  FOUNDATION_COMPLETE: "foundation.complete",
});

export const FOUNDATION_NODE_NAMES = Object.freeze([
  "validate_invocation",
  "load_safe_batch_projection",
  "record_foundation_result",
]);
