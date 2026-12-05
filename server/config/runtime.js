import { z } from "zod";
import { getDatabaseConfig } from "../db/config.js";
import { createSecretConfig, SecretConfigurationError } from "./secrets.js";
import { redactErrorMessage } from "../security/redaction.js";
import { resolveHttpSecurityConfig } from "./httpSecurity.js";
import { resolveQueueConfig } from "./queues.js";
import { resolveWhatsAppAdapterConfig, resolveWhatsAppWebhookConfig } from "./whatsapp.js";
import { resolveRecipientTargetConfig } from "./recipientTarget.js";
import { MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME } from "./secrets.js";
import { OutboxDispatcherConfigurationError, resolveOutboxDispatcherConfig } from "./outboxDispatcher.js";
import { ConversationProcessingConfigurationError, resolveConversationProcessingConfig } from "./conversationProcessing.js";
import { Phase4AcceptanceConfigurationError, resolvePhase4AcceptanceConfig } from "./phase4Acceptance.js";
import { resolveTelegramCustomerConfig } from "./telegramCustomer.js";
import { resolveTelegramAdminConfig } from "./telegram.js";
import { EscalationTimePolicyConfigurationError, resolveEscalationTimePolicyConfig } from "./escalationTimePolicy.js";
import { MediaProcessingConfigurationError, resolveMediaProcessingConfig } from "./mediaProcessing.js";
import { TurnAssemblyConfigurationError, resolveTurnAssemblyConfig } from "./turnAssembly.js";
import { EscalationAnswerDeliveryConfigurationError, resolveEscalationAnswerDeliveryConfig } from "./escalationAnswerDelivery.js";
import { resolveLangSmithTracingConfig } from "./langsmith.js";
import { AgentVersionMetadataConfigurationError, resolveAgentVersionMetadataConfig } from "./agentVersionMetadata.js";
import { resolveOnlineMonitoringConfig } from "./onlineMonitoring.js";
import { resolveCostLatencyBudgetsConfig } from "./costLatencyBudgets.js";
import { isProductionLikeEnvironment, resolveEnvironmentName } from "./environment.js";

export { isProductionLikeEnvironment };

const persistenceDriverSchema = z.enum(["postgres", "json"]);
export class RuntimeConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "RuntimeConfigurationError";
    this.code = "runtime_configuration_invalid";
  }
}

export class RuntimeReadinessError extends Error {
  constructor(message, { cause, details } = {}) {
    super(message, { cause });
    this.name = "RuntimeReadinessError";
    this.code = "runtime_not_ready";
    if (details) this.details = details;
  }
}

function isTestEnvironment(env) {
  return String(env.NODE_ENV || "").trim().toLowerCase() === "test";
}

function safeEnvironmentName(env) {
  return resolveEnvironmentName(env);
}

function boundedDuration(env, name, fallback, minimum, maximum) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RuntimeConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

export function resolveRuntimeConfig({ env = process.env, driver: requestedDriver } = {}) {
  const productionLike = isProductionLikeEnvironment(env);
  const rawDriver = requestedDriver === undefined ? env.PERSISTENCE_DRIVER : requestedDriver;
  const hasExplicitDriver = rawDriver !== undefined && String(rawDriver).trim() !== "";
  const driverValue = hasExplicitDriver ? String(rawDriver).trim().toLowerCase() : productionLike ? "" : "json";

  const parsedDriver = persistenceDriverSchema.safeParse(driverValue);
  if (!parsedDriver.success) {
    throw new RuntimeConfigurationError(
      productionLike
        ? "PERSISTENCE_DRIVER must be explicitly set to postgres in production-like environments."
        : "PERSISTENCE_DRIVER must be postgres or json.",
    );
  }
  const driver = parsedDriver.data;
  if (productionLike && driver !== "postgres") {
    throw new RuntimeConfigurationError("JSON persistence is not allowed in production-like environments.");
  }

  let databaseConfig;
  if (driver === "postgres") {
    try {
      databaseConfig = getDatabaseConfig({
        purpose: isTestEnvironment(env) && env.TEST_DATABASE_URL ? "test" : "runtime",
        env,
      });
    } catch (error) {
      throw new RuntimeConfigurationError(
        "PostgreSQL runtime configuration is invalid; check DATABASE_URL, DATABASE_SSL, and pool settings.",
        { cause: error },
      );
    }
  }

  let agentVersionMetadata;
  try {
    agentVersionMetadata = resolveAgentVersionMetadataConfig({ env });
  } catch (error) {
    if (error instanceof AgentVersionMetadataConfigurationError) throw new RuntimeConfigurationError(error.message, { cause: error });
    throw error;
  }

  const whatsappWebhook = resolveWhatsAppWebhookConfig({ env, productionLike });
  const telegram = resolveTelegramAdminConfig({ env, productionLike });
  const telegramCustomer = resolveTelegramCustomerConfig({ env });
  if (telegramCustomer.enabled && (driver !== "postgres" || !isTestEnvironment(env) || productionLike || !env.TEST_DATABASE_URL || databaseConfig?.purpose !== "test")) {
    throw new RuntimeConfigurationError("Telegram customer transport is limited to explicit PostgreSQL test fixtures.");
  }
  const httpSecurity = resolveHttpSecurityConfig({ env, productionLike, isTest: isTestEnvironment(env) });
  const queue = resolveQueueConfig({ env });
  let escalationTimePolicy;
  try {
    escalationTimePolicy = resolveEscalationTimePolicyConfig({ env });
  } catch (error) {
    if (error instanceof EscalationTimePolicyConfigurationError) throw new RuntimeConfigurationError(error.message, { cause: error });
    throw error;
  }
  if (telegram.escalationNotificationsEnabled && driver !== "postgres") {
    throw new RuntimeConfigurationError("Telegram escalation notifications require PostgreSQL persistence.");
  }
  if (telegram.escalationNotificationsEnabled && !queue.enabled) {
    throw new RuntimeConfigurationError("Telegram escalation notifications require enabled Redis queue infrastructure.");
  }
  if (telegram.escalationNotificationsEnabled && telegram.notificationMaxAttempts > queue.defaultAttempts) {
    throw new RuntimeConfigurationError("Telegram escalation retry attempts cannot exceed the queue default attempt limit.");
  }
  if (escalationTimePolicy.enabled && driver !== "postgres") {
    throw new RuntimeConfigurationError("Escalation time policy requires PostgreSQL persistence.");
  }
  if (escalationTimePolicy.enabled && !queue.enabled) {
    throw new RuntimeConfigurationError("Escalation time policy requires enabled Redis queue infrastructure.");
  }
  if (escalationTimePolicy.enabled && !telegram.escalationNotificationsEnabled) {
    throw new RuntimeConfigurationError("Escalation time policy requires enabled Telegram escalation notifications.");
  }
  let mediaProcessing;
  try {
    mediaProcessing = resolveMediaProcessingConfig({ env, productionLike });
  } catch (error) {
    if (error instanceof MediaProcessingConfigurationError) throw new RuntimeConfigurationError(error.message, { cause: error });
    throw error;
  }
  if (telegramCustomer.enabled && mediaProcessing.enabled &&
    (mediaProcessing.storageDriver !== "local" || mediaProcessing.transcriptionProvider !== "fake" || mediaProcessing.imageDescriptionProvider !== "fake")) {
    throw new RuntimeConfigurationError("Telegram customer fixture media requires protected local storage and explicitly fake providers.");
  }
  if (mediaProcessing.enabled && driver !== "postgres") {
    throw new RuntimeConfigurationError("Media processing requires PostgreSQL persistence.");
  }
  if (mediaProcessing.enabled && !queue.enabled) {
    throw new RuntimeConfigurationError("Media processing requires enabled Redis queue infrastructure.");
  }
  const whatsappAdapter = resolveWhatsAppAdapterConfig({ env, productionLike });
  if (telegramCustomer.enabled && (whatsappAdapter.enabled || whatsappWebhook.enabled)) {
    throw new RuntimeConfigurationError("Only one customer transport may be enabled.");
  }
  let outboxDispatcher;
  try {
    outboxDispatcher = resolveOutboxDispatcherConfig({
      env,
      driver,
      queue,
      whatsappAdapter,
      telegramCustomer,
    });
  } catch (error) {
    if (error instanceof OutboxDispatcherConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }

  let escalationAnswerDelivery;
  try {
    escalationAnswerDelivery = resolveEscalationAnswerDeliveryConfig({ env, driver, outboxDispatcher });
  } catch (error) {
    if (error instanceof EscalationAnswerDeliveryConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }

  let conversationProcessing;
  try {
    conversationProcessing = resolveConversationProcessingConfig({ env, driver, queue });
  } catch (error) {
    if (error instanceof ConversationProcessingConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }

  let turnAssembly;
  try {
    turnAssembly = resolveTurnAssemblyConfig({ env, driver, queue });
  } catch (error) {
    if (error instanceof TurnAssemblyConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }
  if (turnAssembly.enabled && conversationProcessing.enabled) {
    throw new RuntimeConfigurationError("TURN_ASSEMBLY_ENABLED cannot run with CONVERSATION_PROCESSING_ENABLED; the successor collector must be the only active debounce path.");
  }

  let phase4Acceptance;
  try {
    phase4Acceptance = resolvePhase4AcceptanceConfig({
      env,
      driver,
      productionLike,
      queue,
      whatsappAdapter,
      whatsappWebhook,
      outboxDispatcher,
      conversationProcessing,
    });
  } catch (error) {
    if (error instanceof Phase4AcceptanceConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }

  let secretConfig;
  try {
    secretConfig = createSecretConfig({
      env,
      productionLike,
      required: whatsappWebhook.enabled || outboxDispatcher.enabled || telegramCustomer.enabled ? [MESSAGING_IDENTITY_ENCRYPTION_KEY_NAME] : [],
    });
  } catch (error) {
    if (error instanceof SecretConfigurationError) {
      throw new RuntimeConfigurationError(error.message, { cause: error });
    }
    throw error;
  }

  const recipientTarget = resolveRecipientTargetConfig({
    env,
    secrets: secretConfig,
    protectedMessagingEnabled: whatsappWebhook.enabled || outboxDispatcher.enabled || telegramCustomer.enabled,
  });
  if (driver === "json" && whatsappWebhook.enabled) {
    throw new RuntimeConfigurationError("JSON persistence mode cannot enable WhatsApp webhook ingress.");
  }

  const langsmithTracing = resolveLangSmithTracingConfig({ env });
  if (telegramCustomer.enabled && langsmithTracing.enabled) throw new RuntimeConfigurationError("External tracing is disabled in Telegram customer fixture mode.");
  const config = {
    driver,
    environment: safeEnvironmentName(env),
    productionLike,
    isTest: isTestEnvironment(env),
    corsOrigin: env.CORS_ORIGIN || env.ALLOWED_ORIGINS || (httpSecurity.wildcardNonCredentialed ? "*" : httpSecurity.allowedOrigins.join(",")),
    httpSecurity,
    staffSessionTtlMs: boundedDuration(env, "STAFF_SESSION_TTL_HOURS", 8, 1, 168) * 60 * 60 * 1000,
    staffInactivityTtlMs: boundedDuration(env, "STAFF_SESSION_IDLE_MINUTES", 30, 5, 1_440) * 60 * 1000,
    staffMaxFailedLogins: boundedDuration(env, "STAFF_MAX_FAILED_LOGINS", 5, 3, 20),
    staffLockoutMs: boundedDuration(env, "STAFF_LOCKOUT_MINUTES", 15, 1, 120) * 60 * 1000,
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 8787),
    databaseConfig,
    agentVersionMetadata,
    queue,
    escalationTimePolicy,
    mediaProcessing,
    outboxDispatcher,
    escalationAnswerDelivery,
    conversationProcessing,
    turnAssembly,
    phase4Acceptance,
    langsmithTracing,
    onlineMonitoring: resolveOnlineMonitoringConfig({ env }),
    costLatencyBudgets: resolveCostLatencyBudgetsConfig({ env }),
    recipientTarget,
    whatsapp: Object.freeze({ adapter: whatsappAdapter, webhook: whatsappWebhook }),
    telegram,
    telegramCustomer,
    secretMetadata: secretConfig.metadata,
  };
  Object.defineProperty(config, "secretConfig", { value: secretConfig, enumerable: false });
  return Object.freeze(config);
}

export function redactRuntimeError(error) {
  return redactErrorMessage(error || "Unknown runtime error")
    .replace(/postgres(?:ql)?:\/\/[^\s)]+/gi, "[redacted database URL]");
}
