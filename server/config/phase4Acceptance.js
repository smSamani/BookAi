export const PHASE4_ACCEPTANCE_RESPONSE = "iFixNow messaging acceptance test received successfully.";
export const PHASE4_ACCEPTANCE_IDEMPOTENCY_VERSION = "v1";
export const PHASE4_ACCEPTANCE_RUN_KEY = "phase4-live-v1";

export class Phase4AcceptanceConfigurationError extends Error {
  constructor(message, { cause, code = "phase4_acceptance_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "Phase4AcceptanceConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new Phase4AcceptanceConfigurationError(`${name} must be a boolean.`);
}

function failDependency(message, code) {
  throw new Phase4AcceptanceConfigurationError(message, { code });
}

export function resolvePhase4AcceptanceConfig({
  env = process.env,
  driver = "json",
  productionLike = false,
  queue,
  whatsappAdapter,
  whatsappWebhook,
  outboxDispatcher,
  conversationProcessing,
} = {}) {
  const enabled = parseBoolean(env.PHASE4_LIVE_ACCEPTANCE_ENABLED, "PHASE4_LIVE_ACCEPTANCE_ENABLED", false);
  const base = {
    enabled,
    maxResponses: 1,
    responseText: PHASE4_ACCEPTANCE_RESPONSE,
    idempotencyVersion: PHASE4_ACCEPTANCE_IDEMPOTENCY_VERSION,
    runKey: PHASE4_ACCEPTANCE_RUN_KEY,
  };

  if (!enabled) return Object.freeze(base);
  if (productionLike) failDependency("Phase 4 live acceptance must remain disabled in production-like environments.", "phase4_acceptance_production_forbidden");
  if (driver !== "postgres") failDependency("Phase 4 live acceptance requires PostgreSQL persistence.", "phase4_acceptance_postgres_required");
  if (!queue?.enabled) failDependency("Phase 4 live acceptance requires enabled Redis queue infrastructure.", "phase4_acceptance_queue_required");
  if (!whatsappAdapter?.enabled) failDependency("Phase 4 live acceptance requires an enabled WhatsApp Adapter.", "phase4_acceptance_adapter_required");
  if (!whatsappWebhook?.enabled) failDependency("Phase 4 live acceptance requires authenticated WhatsApp ingress.", "phase4_acceptance_ingress_required");
  if (!outboxDispatcher?.enabled) failDependency("Phase 4 live acceptance requires an enabled Outbox Dispatcher.", "phase4_acceptance_outbox_required");
  if (!conversationProcessing?.enabled) failDependency("Phase 4 live acceptance requires enabled conversation processing.", "phase4_acceptance_conversation_processing_required");

  return Object.freeze(base);
}
