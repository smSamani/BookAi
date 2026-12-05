const DEFAULTS = Object.freeze({ recoveryBatchSize: 100 });

export class EscalationAnswerDeliveryConfigurationError extends Error {
  constructor(message, { cause, code = "escalation_answer_delivery_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "EscalationAnswerDeliveryConfigurationError";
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
  throw new EscalationAnswerDeliveryConfigurationError(`${name} must be a boolean.`);
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new EscalationAnswerDeliveryConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

export function resolveEscalationAnswerDeliveryConfig({ env = process.env, driver = "json", outboxDispatcher } = {}) {
  const enabled = parseBoolean(env.ESCALATION_ANSWER_DELIVERY_ENABLED, "ESCALATION_ANSWER_DELIVERY_ENABLED", false);
  const config = Object.freeze({
    enabled,
    recoveryBatchSize: parseInteger(env.ESCALATION_ANSWER_DELIVERY_RECOVERY_BATCH_SIZE, "ESCALATION_ANSWER_DELIVERY_RECOVERY_BATCH_SIZE", DEFAULTS.recoveryBatchSize, 1, 500),
    version: "escalation-answer-delivery-v1",
  });
  if (!enabled) return config;
  if (driver !== "postgres") {
    throw new EscalationAnswerDeliveryConfigurationError("Background escalation answer delivery requires PostgreSQL persistence.", { code: "escalation_answer_delivery_postgres_required" });
  }
  if (!outboxDispatcher?.enabled) {
    throw new EscalationAnswerDeliveryConfigurationError("Background escalation answer delivery requires the PostgreSQL Outbox dispatcher.", { code: "escalation_answer_delivery_outbox_required" });
  }
  return config;
}

export { DEFAULTS as ESCALATION_ANSWER_DELIVERY_DEFAULTS };
