import { access } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createDatabasePool } from "./db/pool.js";
import { getMigrationStatus } from "./db/migrationRunner.js";
import { createPostgresRepositories } from "./repositories/postgres/index.js";
import { createJsonRepositories } from "./repositories/json/index.js";
import * as bookingStore from "./services/bookingStore.js";
import * as bookingIdempotencyStore from "./services/bookingIdempotencyStore.js";
import * as adminSettingsStore from "./services/adminSettingsStore.js";
import { createCatalogService } from "./services/catalogService.js";
import { createEstimateService } from "./services/estimateService.js";
import { createRepairIssueService } from "./services/repairIssueService.js";
import { createServiceAreaService } from "./services/serviceAreaService.js";
import { createVoiceService } from "./services/voiceService.js";
import { createRuntimePersistence } from "./services/runtimePersistence.js";
import {
  RuntimeReadinessError,
  resolveRuntimeConfig,
} from "./config/runtime.js";
import { createRuntimeSettings } from "./services/runtimeSettings.js";
import { createPostgresStaffAuthService, createUnavailableStaffAuthService } from "./security/staffAuth.js";
import { createAiOperationsService } from "./services/aiOperationsService.js";
import { createBookAiFixtureWorker } from "./workers/bookAiFixtureWorker.js";
import { createBookAiTurnProcessor } from "./services/bookAiTurnProcessor.js";
import { createPostgresTelegramConsentRepository } from "./repositories/postgres/postgresTelegramConsentRepository.js";
import { createPostgresServiceAuthService, createUnavailableServiceAuthService } from "./security/serviceAuth.js";
import { createQueueRuntime } from "./queues/runtime.js";
import { createWhatsAppAdapter } from "./integrations/whatsapp/adapter.js";
import { createRecipientTargetProtector } from "./security/recipientTargetProtector.js";
import {
  createUnavailableWhatsAppIngressService,
  createWhatsAppIngressService,
} from "./services/whatsappIngressService.js";
import { createOutboxDispatcher } from "./services/outboxDispatcher.js";
import { assertGeneratedTestSchema } from "./db/testSafety.js";
import { createTelegramCustomerAdapter } from "./integrations/telegram/customerAdapter.js";
import { createTelegramCustomerIngressService, createUnavailableTelegramCustomerIngressService } from "./services/telegramCustomerIngressService.js";
import { createTelegramAdminAdapter } from "./integrations/telegram/adapter.js";
import { createTelegramAdminService } from "./services/telegramAdminService.js";
import { createTelegramAdminReplyService } from "./services/telegramAdminReplyService.js";
import {
  createConversationProcessingService,
  createUnavailableConversationProcessingService,
} from "./services/conversationProcessing.js";
import { createPhase4AcceptanceProcessor } from "./services/phase4Acceptance.js";
import { createKnowledgeService, createUnavailableKnowledgeService } from "./services/knowledgeService.js";
import { createMediaProcessingService } from "./services/mediaProcessingService.js";
import { createMediaProcessingRuntime } from "./services/mediaProcessingRuntime.js";
import { createTelegramCustomerMediaSource } from "./media/source/telegramCustomerMediaSource.js";
import { createTelegramMediaHandleProtector } from "./security/telegramMediaHandleProtector.js";
import { createInboundMediaSource } from "./media/source/inboundMediaSource.js";
import { createProtectedFileStorage, createUnavailableMediaStorage } from "./media/storage/protectedFileStorage.js";
import { createFakeTranscriptionProvider, createUnavailableTranscriptionProvider } from "./media/providers/transcriptionProvider.js";
import { createFakeImageDescriptionProvider, createUnavailableImageDescriptionProvider } from "./media/providers/imageDescriptionProvider.js";
import { createMediaDeletionService } from "./services/mediaDeletionService.js";
import { createMediaRetentionService } from "./services/mediaRetentionService.js";
import { createTurnAssemblyService, createUnavailableTurnAssemblyService } from "./services/turnAssembly.js";
import { createAgentToolCoreService } from "./services/agentToolCoreService.js";
import {
  createCustomerResponseOutboxService,
  createUnavailableCustomerResponseOutboxService,
} from "./services/customerResponseOutboxService.js";
import { createConversationLanguageService } from "./services/conversationLanguageService.js";
import { createEscalationService } from "./services/escalationService.js";
import { createUnknownAnswerEscalationService } from "./services/unknownAnswerEscalationService.js";
import { createTicketDeduplicationService } from "./services/ticketDeduplicationService.js";
import { createEscalationPendingFollowUpService } from "./services/escalationPendingFollowUpService.js";
import { createTelegramEscalationNotificationService } from "./services/telegramEscalationNotificationService.js";
import { createTelegramEscalationNotificationWorker } from "./workers/telegramEscalationNotificationWorker.js";
import { createEscalationAnswerDeliveryService } from "./services/escalationAnswerDeliveryService.js";
import { createEscalationTimePolicyService } from "./services/escalationTimePolicyService.js";
import { createEscalationQueueService } from "./services/escalationQueueService.js";
import { createLocalRunService, createUnavailableLocalRunService } from "./services/localRunService.js";
import {
  createLangSmithTracingAdapter,
  createUnavailableLangSmithTracingAdapter,
} from "./services/langsmithTracing.js";
import { createOnlineMonitoringService } from "./services/onlineMonitoring.js";
import { createCostLatencyBudgetsService } from "./services/costLatencyBudgets.js";

const DEFAULT_JSON_PATHS = Object.freeze([
  new URL("./storage/bookings.json", import.meta.url),
  new URL("./storage/admin-settings.json", import.meta.url),
]);

async function verifyJsonReadiness(paths = DEFAULT_JSON_PATHS) {
  for (const path of paths) await access(path);
}

async function verifyPostgresReadiness(pool) {
  try {
    await pool.query("SELECT 1");
    const plan = await getMigrationStatus({ pool, createMetadata: false });
    const pending = plan.filter((entry) => entry.state === "pending");
    if (pending.length > 0) {
      throw new RuntimeReadinessError("PostgreSQL has pending migrations.", {
        details: { pendingVersions: pending.map(({ migration }) => migration.version) },
      });
    }
    return Object.freeze({ migrationCount: plan.length });
  } catch (error) {
    if (error instanceof RuntimeReadinessError) throw error;
    throw new RuntimeReadinessError("PostgreSQL runtime readiness verification failed.", { cause: error });
  }
}

function createServiceBundle({ aiOperations = null, settings, persistence, staffAuth, serviceAuth, whatsappIngress, telegramCustomerIngress = createUnavailableTelegramCustomerIngressService(), outboxDispatcher, escalationAnswerDelivery, escalationTimePolicy, escalationQueue, localRun, tracing, onlineMonitoring, costLatencyBudgets, telegramAdmin, telegramAdminReply, telegramEscalationNotification, conversationLanguage, conversationProcessing, turnAssembly, knowledge, mediaProcessing, mediaRuntime, mediaDeletion, mediaRetention, customerResponseOutbox, escalation, unknownAnswerEscalation, ticketDeduplication, escalationPendingFollowUp }) {
  const catalog = createCatalogService({ settings });
  const estimate = createEstimateService({ settings });
  const repairIssues = createRepairIssueService({ settings });
  const serviceArea = createServiceAreaService({ settings });
  const agentTools = createAgentToolCoreService({
    services: { catalog, repairIssues, estimate, serviceArea, persistence },
  });
  return Object.freeze({
    aiOperations,
    catalog,
    estimate,
    repairIssues,
    serviceArea,
    voice: createVoiceService({ settings }),
    settings,
    persistence,
    staffAuth,
    serviceAuth,
    whatsappIngress,
    telegramCustomerIngress,
    outboxDispatcher,
    escalationAnswerDelivery,
    escalationTimePolicy,
    escalationQueue,
    localRun,
    tracing,
    onlineMonitoring,
    costLatencyBudgets,
    customerResponseOutbox,
    escalation,
    unknownAnswerEscalation,
    ticketDeduplication,
    escalationPendingFollowUp,
    telegramAdmin,
    telegramAdminReply,
    telegramEscalationNotification,
    conversationLanguage,
    conversationProcessing,
    turnAssembly,
    knowledge,
    knowledgeGateway: knowledge,
    mediaProcessing,
    mediaRuntime,
    mediaDeletion,
    mediaRetention,
    agentTools,
  });
}

function createHealth({ config, driver, ready, checkReadiness, voiceProvider, queueRuntime, outboxDispatcher, escalationTimePolicy, tracing, onlineMonitoring, telegramAdmin, conversationProcessing, turnAssembly, mediaRuntime }) {
  return async function health() {
    let persistenceReadiness = ready;
    try {
      await checkReadiness();
      persistenceReadiness = true;
    } catch {
      persistenceReadiness = false;
    }
    const queue = await queueRuntime.health();
    const dispatcher = await outboxDispatcher.health();
    const timePolicy = await escalationTimePolicy.health();
    const langsmithTracing = await tracing.health();
    const telegram = await telegramAdmin.health();
    const conversation = await conversationProcessing.health();
    const turn = await turnAssembly.health();
    const media = await mediaRuntime.health();
    onlineMonitoring.observeRuntimeHealth({
      queue,
      dispatcher,
      conversationProcessing: conversation,
      escalationTimePolicy: timePolicy,
      telegram,
      langsmithTracing,
      turnAssembly: turn,
      mediaProcessing: media,
      tracingStats: typeof tracing.getStats === "function" ? tracing.getStats() : undefined,
    });
    const monitoring = await onlineMonitoring.health();
    const queueReadiness = queue.status === "healthy" || queue.status === "disabled";
    const readiness = persistenceReadiness && queueReadiness;
    let currentVoiceProvider = "unavailable";
    if (readiness) {
      try {
        currentVoiceProvider = await voiceProvider();
      } catch {
        currentVoiceProvider = "unavailable";
      }
    }
    return {
      ok: readiness,
      liveness: "ok",
      readiness: readiness ? "ready" : "not_ready",
      persistence: {
        driver,
        status: persistenceReadiness ? "ready" : "unavailable",
      },
      queue,
      dispatcher: {
        enabled: Boolean(dispatcher.enabled),
        status: dispatcher.status,
      },
      langsmithTracing,
      escalationTimePolicy: timePolicy,
      telegram,
      conversationProcessing: conversation,
      turnAssembly: turn,
      mediaProcessing: media,
      monitoring,
      service: "ata-repair-backend",
      voiceProvider: currentVoiceProvider,
      time: new Date().toISOString(),
      environment: config.environment,
    };
  };
}

export function createJsonRuntime({ env = process.env, config = resolveRuntimeConfig({ env, driver: "json" }), storagePaths, queueRuntime = createQueueRuntime({ config: config.queue }) } = {}) {
  const repositories = createJsonRepositories({
    bookingStore,
    idempotencyStore: bookingIdempotencyStore,
    settingsStore: adminSettingsStore,
  });
  const settings = createRuntimeSettings({ driver: "json", jsonStore: adminSettingsStore, env, secrets: config.secretConfig });
  const persistence = createRuntimePersistence({ driver: "json", repositories });
  const paths = storagePaths || DEFAULT_JSON_PATHS;
  const outboxDispatcher = createOutboxDispatcher({ config: config.outboxDispatcher, queueRuntime });
  const escalationTimePolicy = createEscalationTimePolicyService({ config: config.escalationTimePolicy });
  const localRun = createUnavailableLocalRunService();
  const tracing = createUnavailableLangSmithTracingAdapter("TRACE_JSON_RUNTIME_UNAVAILABLE");
  const customerResponseOutbox = createUnavailableCustomerResponseOutboxService();
  const escalationAnswerDelivery = null;
  const telegramAdapter = createTelegramAdminAdapter({ env, config: config.telegram });
  const telegramAdmin = createTelegramAdminService({ adapter: telegramAdapter, config: config.telegram });
  const conversationLanguage = createConversationLanguageService({ repository: repositories.conversationRepository });
  const conversationProcessing = createUnavailableConversationProcessingService();
  const turnAssembly = createUnavailableTurnAssemblyService();
  const knowledge = createUnavailableKnowledgeService();
  const mediaProcessing = Object.freeze({ enabled: false });
  const mediaRuntime = createMediaProcessingRuntime({ config: config.mediaProcessing, queueRuntime });
  const mediaDeletion = Object.freeze({ enabled: false });
  const mediaRetention = Object.freeze({ enabled: false });
  const onlineMonitoring = createOnlineMonitoringService({ config: config.onlineMonitoring });
  const costLatencyBudgets = createCostLatencyBudgetsService({ config: config.costLatencyBudgets, monitoring: onlineMonitoring });
  const checkReadiness = async () => verifyJsonReadiness(paths);
  const services = createServiceBundle({
    settings,
    persistence,
    staffAuth: createUnavailableStaffAuthService(),
    serviceAuth: createUnavailableServiceAuthService(),
    whatsappIngress: createUnavailableWhatsAppIngressService(),
    outboxDispatcher,
    escalationAnswerDelivery,
    escalationTimePolicy,
    escalationQueue: null,
    localRun,
    tracing,
    onlineMonitoring,
    costLatencyBudgets,
    telegramAdmin,
    telegramAdminReply: null,
    telegramEscalationNotification: null,
    conversationLanguage,
    conversationProcessing,
    turnAssembly,
    knowledge,
    mediaProcessing,
    mediaRuntime,
    mediaDeletion,
    mediaRetention,
    customerResponseOutbox,
    escalation: null,
    unknownAnswerEscalation: null,
    ticketDeduplication: null,
  });
  return Object.freeze({
    config,
    driver: "json",
    repositories,
    persistence,
    queues: queueRuntime,
    services,
    checkReadiness,
    async start() { await queueRuntime.start(); await onlineMonitoring.start(); },
    health: createHealth({
      config,
      driver: "json",
      ready: true,
      checkReadiness,
      voiceProvider: () => settings.activeVoiceProvider(),
      queueRuntime,
      outboxDispatcher,
      escalationTimePolicy,
      tracing,
      onlineMonitoring,
      telegramAdmin,
      conversationProcessing,
      turnAssembly,
      mediaRuntime,
    }),
    async close() {
      let failure;
      try { await outboxDispatcher.close(); } catch (error) { failure = error; }
      try { await escalationTimePolicy.close(); } catch (error) { failure ||= error; }
      try { await conversationProcessing.close(); } catch (error) { failure ||= error; }
      try { await turnAssembly.close(); } catch (error) { failure ||= error; }
      try { await mediaRuntime.close(); } catch (error) { failure ||= error; }
      try { await tracing.close(); } catch (error) { failure ||= error; }
      try { await costLatencyBudgets.close(); } catch (error) { failure ||= error; }
      try { await onlineMonitoring.close(); } catch (error) { failure ||= error; }
      try { await telegramAdmin.close(); } catch (error) { failure ||= error; }
      try { await queueRuntime.close(); } catch (error) { failure ||= error; }
      try { await persistence.close(); } catch (error) { failure ||= error; }
      if (failure) throw failure;
    },
  });
}

export async function createRuntime({ env = process.env, driver, pool: suppliedPool, ownPool = !suppliedPool, telegramCustomerFetch, telegramAdminFetch, fixtureGeminiNotice=false } = {}) {
  const config = resolveRuntimeConfig({ env, driver });
  if(fixtureGeminiNotice!==false&&fixtureGeminiNotice!==true)throw new RuntimeReadinessError("Invalid fixture notice mode.");
  if(fixtureGeminiNotice&&(!config.telegramCustomer.enabled||config.mediaProcessing.enabled))throw new RuntimeReadinessError("Gemini notice requires a text-only customer fixture.");
  if (config.telegramCustomer.enabled) {
    if (config.telegram.enabled && typeof telegramAdminFetch !== "function") {
      throw new RuntimeReadinessError("Operator Telegram requires a separate injected fixture fetch in customer fixture mode.");
    }
    if (typeof telegramCustomerFetch !== "function" || !suppliedPool) {
      throw new RuntimeReadinessError("Telegram customer transport requires an explicitly injected fixture fetch and isolated test pool.");
    }
    try {
      const check = await suppliedPool.query("SELECT current_database() AS database, current_schema() AS schema");
      if (check.rows[0]?.database !== config.databaseConfig.databaseName) throw new Error("Test database mismatch");
      assertGeneratedTestSchema(check.rows[0].schema);
      if(fixtureGeminiNotice){
        const existing=await suppliedPool.query("SELECT EXISTS (SELECT 1 FROM telegram_customer_consents) AS has_consent");
        if(existing.rows[0]?.has_consent!==false)throw new Error("Gemini fixture requires fresh consent schema.");
      }
    } catch {
      throw new RuntimeReadinessError("Telegram customer transport requires a verified isolated test schema.");
    }
  }
  const queueRuntime = createQueueRuntime({ config: config.queue });
  if (config.driver === "json") {
    const runtime = createJsonRuntime({ config, env, queueRuntime });
    try {
      await runtime.start();
      return runtime;
    } catch (error) {
      await runtime.close().catch(() => undefined);
      throw new RuntimeReadinessError("Queue runtime could not be initialized.", { cause: error });
    }
  }

  const pool = suppliedPool || createDatabasePool({
    purpose: "runtime",
    env,
    config: config.databaseConfig,
    applicationName: "ifixnow-db-runtime",
  });
  let whatsappAdapter;
  let telegramCustomerAdapter;
  let outboxDispatcher;
  let telegramAdmin;
  let telegramAdminReply;
  let telegramEscalationNotification;
  let telegramEscalationNotificationWorker;
  let conversationLanguage;
  let conversationProcessing;
  let turnAssembly;
  let mediaProcessing;
  let mediaRuntime;
  let mediaDeletion;
  let mediaRetention;
  let customerResponseOutbox;
  let escalationAnswerDelivery;
  let escalationTimePolicy;
  let escalation;
  let unknownAnswerEscalation;
  let ticketDeduplication;
  let escalationPendingFollowUp;
  let escalationQueue;
  let localRun;
  let tracing;
  let onlineMonitoring;
  let costLatencyBudgets;
  let bookAiFixtureWorker;
  let runtimeClosed = false;
  let runtimeClosePromise;
  try {
    await queueRuntime.start();
    onlineMonitoring = createOnlineMonitoringService({ config: config.onlineMonitoring });
    await onlineMonitoring.start();
    costLatencyBudgets = createCostLatencyBudgetsService({ config: config.costLatencyBudgets, monitoring: onlineMonitoring });
    await verifyPostgresReadiness(pool);
    const repositories = createPostgresRepositories({ pool });
    escalation = createEscalationService({ repository: repositories.escalationTicketRepository });
    unknownAnswerEscalation = createUnknownAnswerEscalationService({ escalationService: escalation });
    conversationLanguage = createConversationLanguageService({ repository: repositories.conversationRepository });
    tracing = createLangSmithTracingAdapter({ config: config.langsmithTracing });
    customerResponseOutbox = createCustomerResponseOutboxService({
      pool,
      repositories,
      tracing,
      traceEnvironment: config.langsmithTracing.environment,
      versionMetadataConfig: config.agentVersionMetadata,
    });
    escalationAnswerDelivery = createEscalationAnswerDeliveryService({
      config: config.escalationAnswerDelivery,
      pool,
      repositories,
      escalationService: escalation,
    });
    const knowledge = createKnowledgeService({ pool, repositories });
    const staffAuth = createPostgresStaffAuthService({
      userRepository: repositories.staffUserRepository,
      sessionRepository: repositories.staffSessionRepository,
      config,
    });
    const serviceAuth = createPostgresServiceAuthService({ repository: repositories.serviceIdentityRepository });
    const settings = createRuntimeSettings({ driver: "postgres", repository: repositories.settingsRepository, env, secrets: config.secretConfig });
    const persistence = createRuntimePersistence({ driver: "postgres", repositories, pool });
    const checkReadiness = () => verifyPostgresReadiness(pool);
    whatsappAdapter = createWhatsAppAdapter({ env, config: config.whatsapp.adapter });
    telegramCustomerAdapter = createTelegramCustomerAdapter({ config: config.telegramCustomer, fetchImpl: telegramCustomerFetch, mediaConfig: config.mediaProcessing });
    const telegramAdapter = createTelegramAdminAdapter({ env, config: config.telegram, fetchImpl: telegramAdminFetch });
    telegramAdminReply = createTelegramAdminReplyService({
      config: config.telegram,
      adapter: telegramAdapter,
      repository: repositories.escalationTicketRepository,
      onAnswerAccepted: ({ answer }) => escalationAnswerDelivery.schedule({
        ticketId: answer.ticketId,
        answerId: answer.answerId,
        conversationId: answer.conversationId,
        deliveryOperationId: randomUUID(),
        requestedAt: new Date().toISOString(),
      }),
    });
    telegramAdmin = createTelegramAdminService({ adapter: telegramAdapter, config: config.telegram, replyHandler: telegramAdminReply });
    telegramEscalationNotification = createTelegramEscalationNotificationService({
      config: config.telegram,
      notificationRepository: repositories.escalationTicketNotificationRepository,
      escalationService: escalation,
      telegramNotifier: telegramAdapter,
      normalizedTurnRepository: repositories.normalizedTurnRepository,
      authorizeSource: async ({conversationId,normalizedTurnId}) => {
        const conversation=await repositories.conversationRepository.findConversationById(conversationId);
        const identity=conversation && await repositories.channelIdentityRepository.findChannelIdentityById(conversation.channelIdentityId);
        if (!identity) return false;
        if(identity.channel==="whatsapp") return true;
        return identity.channel==="telegram" && Boolean(normalizedTurnId && await createPostgresTelegramConsentRepository({executor:pool}).loadTurnGrant({conversationId,normalizedTurnId}));
      },
      queueRuntime,
    });
    escalationTimePolicy = createEscalationTimePolicyService({
      config: config.escalationTimePolicy,
      ticketRepository: repositories.escalationTicketRepository,
      notificationRepository: repositories.escalationTicketNotificationRepository,
      escalationService: escalation,
      telegramNotificationService: telegramEscalationNotification,
    });
    escalationQueue = createEscalationQueueService({ repository: repositories.escalationQueueRepository });
    localRun = createLocalRunService({ repository: repositories.localRunRepository });
    if (config.telegram.escalationNotificationsEnabled) {
      telegramEscalationNotificationWorker = await createTelegramEscalationNotificationWorker({
        queueRuntime,
        service: telegramEscalationNotification,
        config: config.telegram,
        onEvent: ({ type, result } = {}) => {
          try {
            onlineMonitoring.recordTelegramNotification({ outcome: type === "failed" || result?.outcome === "failed" ? "failed" : result?.outcome === "sent" ? "success" : "unknown" });
          } catch {
            // Monitoring must not affect Telegram notification processing.
          }
        },
      });
    }
    ticketDeduplication = createTicketDeduplicationService({
      unknownAnswerEscalation,
      notificationService: telegramEscalationNotification,
    });
    escalationPendingFollowUp = createEscalationPendingFollowUpService({ escalationService: escalation });
    const conversationProcessor = config.phase4Acceptance.enabled
      ? createPhase4AcceptanceProcessor({ pool, config: config.phase4Acceptance })
      : undefined;
    conversationProcessing = config.turnAssembly.enabled
      ? createUnavailableConversationProcessingService()
      : createConversationProcessingService({
        config: config.conversationProcessing,
        repositories,
        queueRuntime,
        processor: conversationProcessor,
      });
    turnAssembly = config.turnAssembly.enabled
      ? createTurnAssemblyService({ pool, repositories, queueRuntime, config: config.turnAssembly })
      : createUnavailableTurnAssemblyService();
    const telegramMediaProtector=config.telegramCustomer.enabled&&config.mediaProcessing.enabled
      ?createTelegramMediaHandleProtector({key:config.recipientTarget.key}):undefined;
    if (config.mediaProcessing.enabled) {
      const mediaStorage = config.mediaProcessing.storageDriver === "local"
        ? createProtectedFileStorage({ root: config.mediaProcessing.storageRoot })
        : createUnavailableMediaStorage();
      const transcriptionProvider = config.mediaProcessing.transcriptionProvider === "fake"
        ? createFakeTranscriptionProvider({ processingVersion: config.mediaProcessing.processingVersion })
        : createUnavailableTranscriptionProvider();
      const imageDescriptionProvider = config.mediaProcessing.imageDescriptionProvider === "fake"
        ? createFakeImageDescriptionProvider({ processingVersion: config.mediaProcessing.processingVersion })
        : createUnavailableImageDescriptionProvider();
      mediaProcessing = createMediaProcessingService({
        pool,
        repositories,
        config: config.mediaProcessing,
        source: telegramMediaProtector ? createTelegramCustomerMediaSource({pool,adapter:telegramCustomerAdapter,protector:telegramMediaProtector}) : createInboundMediaSource({ pool, adapter: whatsappAdapter }),
        storage: mediaStorage,
        transcriptionProvider,
        imageDescriptionProvider,
      });
      mediaRuntime = createMediaProcessingRuntime({
        config: config.mediaProcessing,
        repositories,
        queueRuntime,
        service: mediaProcessing,
      });
      mediaDeletion = createMediaDeletionService({ repositories, storage: mediaStorage });
      mediaRetention = createMediaRetentionService({ repositories, deletionService: mediaDeletion });
    } else {
      mediaProcessing = Object.freeze({ enabled: false });
      mediaRuntime = createMediaProcessingRuntime({ config: config.mediaProcessing, queueRuntime });
      mediaDeletion = Object.freeze({ enabled: false });
      mediaRetention = Object.freeze({ enabled: false });
    }
    const recipientTargetProtector = config.outboxDispatcher.enabled || config.whatsapp.webhook.enabled || config.telegramCustomer.enabled
      ? createRecipientTargetProtector({ key: config.recipientTarget.key, keyVersion: config.recipientTarget.keyVersion })
      : undefined;
    const whatsappIngress = createWhatsAppIngressService({
      pool,
      adapter: whatsappAdapter,
      config: config.whatsapp.webhook,
      recipientTargetProtector,
      conversationProcessing,
      turnAssembly,
      mediaProcessing: { service: mediaProcessing, runtime: mediaRuntime },
    });
    const telegramCustomerIngress = config.telegramCustomer.enabled
      ? createTelegramCustomerIngressService({ pool, adapter: telegramCustomerAdapter, recipientTargetProtector, conversationProcessing, turnAssembly, mediaHandleProtector:telegramMediaProtector, mediaProcessing:{service:mediaProcessing,runtime:mediaRuntime},fixtureGeminiNotice })
      : createUnavailableTelegramCustomerIngressService();
    outboxDispatcher = createOutboxDispatcher({
      config: config.outboxDispatcher,
      repositories,
      queueRuntime,
      adapter: whatsappAdapter,
      telegramCustomerAdapter,
      recipientTargetProtector,
      onDeliveryOutcome: (event) => {
        try {
          const outcome = typeof event?.outcome === "string" ? event.outcome.toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 32) : "unknown";
          if (event?.channel === "telegram") {
            if (typeof event?.latencyMs === "number") onlineMonitoring.observeDuration("outbox.delivery_latency_ms", event.latencyMs, { source: "outbox_outcome" });
          } else {
            onlineMonitoring.recordCounter("channel.whatsapp.outbound_messages", 1, { labels: { outcome }, source: "outbox_outcome" });
            if (typeof event?.latencyMs === "number") onlineMonitoring.observeDuration("channel.whatsapp.latency_ms", event.latencyMs, { source: "outbox_outcome" });
            if (outcome === "dead_letter") onlineMonitoring.recordCounter("channel.whatsapp.dead_letter_count", 1, { source: "outbox_outcome" });
          }
        } catch {
          // Monitoring must never delay or suppress the authoritative delivery outcome.
        }
        return escalationAnswerDelivery.handleOutboxOutcome(event);
      },
    });
    await outboxDispatcher.start();
    await escalationAnswerDelivery.start();
    await escalationTimePolicy.start();
    await conversationProcessing.start();
    await turnAssembly.start();
    await mediaRuntime.start();
    const aiOperations = createAiOperationsService({
      pool,fixtureEnabled:config.telegramCustomer.enabled,
      workerHealth:()=>bookAiFixtureWorker?.health()||{status:"stopped"},
      componentHealth:{redis:()=>queueRuntime.health(),turn_assembly:()=>turnAssembly.health(),outbox:()=>outboxDispatcher.health(),media_processing:()=>mediaRuntime.health()},
    });
    const services = createServiceBundle({ aiOperations, settings, persistence, staffAuth, serviceAuth, whatsappIngress, telegramCustomerIngress, outboxDispatcher, escalationAnswerDelivery, escalationTimePolicy, escalationQueue, localRun, tracing, onlineMonitoring, costLatencyBudgets, telegramAdmin, telegramAdminReply, telegramEscalationNotification, conversationLanguage, conversationProcessing, turnAssembly, knowledge, mediaProcessing, mediaRuntime, mediaDeletion, mediaRetention, customerResponseOutbox, escalation, unknownAnswerEscalation, ticketDeduplication, escalationPendingFollowUp });
    return Object.freeze({
      config,
      driver: "postgres",
      pool,
      queues: queueRuntime,
      repositories,
      persistence,
      services,
      checkReadiness,
      // Explicit programmatic fixture opt-in, never environment-only or an HTTP control.
      async startBookAiFixture({model,modelName,gateway,knowledgeGateway,approvedGuidanceResolver,dialogueProvider,classifierConfig,intervalMs,batchSize}={}) {
        if(runtimeClosed) throw new RuntimeReadinessError("Runtime is closed.");
        if(!config.telegramCustomer.enabled || !config.turnAssembly.enabled || !config.outboxDispatcher.enabled) {
          throw new RuntimeReadinessError("BookAi fixture requires isolated customer Telegram, turn assembly and Outbox configuration.");
        }
        if(bookAiFixtureWorker) throw new RuntimeReadinessError("BookAi fixture worker already started.");
        if((model?.providerKind==="gemini-fixture"||dialogueProvider?.requiresGeminiDisclosure)&&!fixtureGeminiNotice)
          throw new RuntimeReadinessError("Gemini requires the explicit synthetic disclosure.");
        const processor=createBookAiTurnProcessor({pool,repositories,model,modelName,gateway,knowledgeGateway,approvedGuidanceResolver,dialogueProvider,classifierConfig,requireGeminiDisclosure:fixtureGeminiNotice,
          customerResponseOutbox,conversationLanguage,ticketDeduplication,escalation,logger:console});
        bookAiFixtureWorker=createBookAiFixtureWorker({processor,intervalMs,batchSize});
        bookAiFixtureWorker.start();
      },
      bookAiFixtureHealth() {
        return bookAiFixtureWorker?.health() || {status:"stopped",running:false,scans:0,totals:{}};
      },
      health: createHealth({
        config,
        driver: "postgres",
        ready: true,
        checkReadiness,
        voiceProvider: () => settings.activeVoiceProvider(),
        queueRuntime,
        outboxDispatcher,
        escalationTimePolicy,
        tracing,
        onlineMonitoring,
        telegramAdmin,
        conversationProcessing,
        turnAssembly,
        mediaRuntime,
      }),
      close() {
        if(runtimeClosePromise) return runtimeClosePromise;
        runtimeClosed = true;
        runtimeClosePromise = (async () => {
          let failure;
          try { await bookAiFixtureWorker?.close(); } catch (error) { failure = error; }
          try { await mediaRuntime.close(); } catch (error) { failure ||= error; }
          try { await conversationProcessing.close(); } catch (error) { failure ||= error; }
          try { await turnAssembly.close(); } catch (error) { failure ||= error; }
          try { await outboxDispatcher.close(); } catch (error) { failure ||= error; }
          try { await escalationTimePolicy?.close(); } catch (error) { failure ||= error; }
          try { await escalationAnswerDelivery?.close(); } catch (error) { failure ||= error; }
          try { await tracing?.close(); } catch (error) { failure ||= error; }
          try { await costLatencyBudgets?.close(); } catch (error) { failure ||= error; }
          try { await onlineMonitoring?.close(); } catch (error) { failure ||= error; }
          try { await telegramEscalationNotificationWorker?.close(); } catch (error) { failure ||= error; }
          try { await telegramAdmin.close(); } catch (error) { failure ||= error; }
          try { await queueRuntime.close(); } catch (error) { failure ||= error; }
          try { whatsappAdapter?.close(); } catch (error) { failure ||= error; }
          try { telegramCustomerAdapter?.close(); } catch (error) { failure ||= error; }
          if (ownPool) {
            try { await pool.end(); } catch (error) { failure ||= error; }
          }
          if (failure) throw failure;
        })();
        return runtimeClosePromise;
      },
    });
  } catch (error) {
    try { await conversationProcessing?.close(); } catch { /* best-effort cleanup */ }
    try { await turnAssembly?.close(); } catch { /* best-effort cleanup */ }
    try { await mediaRuntime?.close(); } catch { /* best-effort cleanup */ }
    try { await outboxDispatcher?.close(); } catch { /* best-effort cleanup */ }
    try { await escalationTimePolicy?.close(); } catch { /* best-effort cleanup */ }
    try { await escalationAnswerDelivery?.close(); } catch { /* best-effort cleanup */ }
    try { await tracing?.close(); } catch { /* best-effort cleanup */ }
    try { await costLatencyBudgets?.close(); } catch { /* best-effort cleanup */ }
    try { await onlineMonitoring?.close(); } catch { /* best-effort cleanup */ }
    try { await telegramEscalationNotificationWorker?.close(); } catch { /* best-effort cleanup */ }
    try { await telegramAdmin?.close(); } catch { /* best-effort cleanup */ }
    try { whatsappAdapter?.close(); } catch { /* best-effort cleanup */ }
    try { telegramCustomerAdapter?.close(); } catch { /* best-effort cleanup */ }
    await queueRuntime.close().catch(() => undefined);
    if (ownPool) await pool.end().catch(() => undefined);
    if (error instanceof RuntimeReadinessError) throw error;
    throw new RuntimeReadinessError("PostgreSQL runtime could not be initialized.", { cause: error });
  }
}

export { verifyJsonReadiness, verifyPostgresReadiness };
