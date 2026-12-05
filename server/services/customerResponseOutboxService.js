import { randomUUID } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { repositoryConflict, repositoryNotFound } from "../repositories/repositoryErrors.js";
import { validateQueueCustomerResponseCommand } from "../../shared/contracts/customerResponse.js";
import { createDeterministicCustomerResponseVersionMetadata } from "../../shared/contracts/agentVersionMetadata.js";
import { createLangSmithTraceEnvelope } from "./langsmithTracing.js";

const CHANNEL = "whatsapp";

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function provenanceMetadata(command) {
  return {
    source: "customer_response_flow",
    responseId: command.responseId,
    responseRequestId: command.responseRequestId,
    workflowType: command.provenance.workflowType,
    workflowId: command.provenance.workflowId,
    workflowVersion: command.provenance.workflowVersion,
    directive: command.provenance.directive,
    templateKey: command.provenance.templateKey,
    templateVersion: command.provenance.templateVersion,
    locale: command.provenance.locale,
    languagePolicyVersion: command.provenance.languagePolicyVersion,
    responseFlowVersion: command.provenance.responseFlowVersion,
  };
}

function comparableMetadata(metadata = {}) {
  return {
    source: metadata.source,
    responseId: metadata.responseId,
    workflowType: metadata.workflowType,
    workflowId: metadata.workflowId,
    workflowVersion: metadata.workflowVersion,
    directive: metadata.directive,
    templateKey: metadata.templateKey,
    templateVersion: metadata.templateVersion,
    locale: metadata.locale,
    languagePolicyVersion: metadata.languagePolicyVersion,
    responseFlowVersion: metadata.responseFlowVersion,
  };
}

function assertExistingMatches(existing, message, command) {
  const expectedContent = { type: "text", text: command.content.text };
  if (existing.conversationId !== command.conversationId
    || existing.channel !== CHANNEL
    || stableJson(existing.content) !== stableJson(expectedContent)
    || !message
    || message.conversationId !== command.conversationId
    || message.recipientChannelIdentityId !== existing.recipientIdentityId
    || stableJson(comparableMetadata(message.metadata)) !== stableJson(comparableMetadata(provenanceMetadata(command)))) {
    throw repositoryConflict("The customer response idempotency key is bound to different delivery data.");
  }
}

function responseRunInput(command, { startedAt, outboxMessageId, versionMetadata } = {}) {
  return {
    conversationId: command.conversationId,
    ...(command.normalizedTurnId ? { sourceTurnId: command.normalizedTurnId } : {}),
    responseRequestId: command.responseRequestId,
    responseId: command.responseId,
    outboxMessageId,
    channel: CHANNEL,
    workflowType: command.provenance.workflowType,
    workflowId: command.provenance.workflowId,
    workflowVersion: command.provenance.workflowVersion,
    route: "customer_response",
    directive: command.provenance.directive,
    policyCodes: [
      "CUSTOMER_RESPONSE_DIRECTIVE_APPROVED",
      "CUSTOMER_RESPONSE_TEMPLATE_FIXED",
      "CUSTOMER_RESPONSE_CONTENT_BOUNDED",
      ...(command.provenance.workflowType === "status" ? ["CUSTOMER_RESPONSE_STATUS_PUBLIC_PROJECTION"] : []),
      ...(command.provenance.workflowType === "escalation_follow_up" ? ["CUSTOMER_RESPONSE_ESCALATION_PENDING_FOLLOW_UP"] : []),
    ],
    nodePath: ["customer_response", "outbox_enqueue"],
    versionMetadata,
    ...(startedAt ? { startedAt } : {}),
  };
}

async function ensureResponseRun(repositories, command, outboxMessageId, createdAt, outcomeCode, versionMetadata) {
  const localRuns = repositories.localRunRepository;
  if (!localRuns) throw repositoryConflict("Local run persistence is required for customer responses.");
  const existing = await localRuns.findByResponseId(command.responseId);
  if (existing) {
    if (existing.conversationId !== command.conversationId
      || existing.responseId !== command.responseId
      || existing.outboxMessageId !== outboxMessageId) {
      throw repositoryConflict("The customer response is linked to conflicting local run evidence.");
    }
    if (existing.status !== "running") return existing;
    await localRuns.completeRun({
      runId: existing.runId,
      responseRequestId: command.responseRequestId,
      responseId: command.responseId,
      outboxMessageId,
      outcomeCode,
      completedAt: createdAt,
    });
    return localRuns.findByResponseId(command.responseId);
  }

  const started = await localRuns.startRun(responseRunInput(command, { startedAt: createdAt, outboxMessageId, versionMetadata }));
  if (started.run.status !== "running") {
    if (started.run.responseId === command.responseId && started.run.outboxMessageId === outboxMessageId) return started.run;
    throw repositoryConflict("The response local run is already bound to different delivery evidence.");
  }
  const completed = await localRuns.completeRun({
    runId: started.run.runId,
    responseRequestId: command.responseRequestId,
    responseId: command.responseId,
    outboxMessageId,
    outcomeCode,
    completedAt: createdAt,
  });
  return completed.run;
}

async function findExisting(repositories, command) {
  const existing = await repositories.outboxRepository.findOutboxMessageByIdempotencyKey(command.idempotencyKey);
  if (!existing) return undefined;
  const message = existing.messageId ? await repositories.messageRepository.findMessageById(existing.messageId) : undefined;
  assertExistingMatches(existing, message, command);
  return { outboxMessageId: existing.id, status: "existing" };
}

export function createUnavailableCustomerResponseOutboxService() {
  return Object.freeze({
    enabled: false,
    async enqueue() {
      const error = new Error("Customer response Outbox persistence requires PostgreSQL.");
      error.code = "customer_response_outbox_unavailable";
      throw error;
    },
  });
}

export function createCustomerResponseOutboxService({
  pool,
  repositories,
  clock = () => new Date(),
  tracing,
  traceEnvironment = "development",
  versionMetadataConfig,
} = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required for customer response Outbox persistence.");
  if (!repositories?.messageRepository || !repositories?.outboxRepository || !repositories?.conversationRepository || !repositories?.channelIdentityRepository) {
    throw new TypeError("PostgreSQL messaging repositories are required for customer response Outbox persistence.");
  }
  if (tracing !== undefined && typeof tracing?.traceRun !== "function") {
    throw new TypeError("The customer response tracing adapter is invalid.");
  }
  if (!versionMetadataConfig || typeof versionMetadataConfig.releaseVersion !== "string") {
    throw new TypeError("A release version configuration is required for customer response local-run evidence.");
  }

  function now() {
    const value = typeof clock === "function" ? clock() : clock;
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) throw new TypeError("The customer response clock is invalid.");
    return date.toISOString();
  }

  async function enqueue(input) {
    const command = validateQueueCustomerResponseCommand(input);
    const createdAt = now();
    const versionMetadata = createDeterministicCustomerResponseVersionMetadata({
      releaseVersion: versionMetadataConfig.releaseVersion,
      templateKey: command.provenance.templateKey,
      templateVersion: command.provenance.templateVersion,
      responseFlowVersion: command.provenance.responseFlowVersion,
      languagePolicyVersion: command.provenance.languagePolicyVersion,
    });
    try {
      const committed = await withTransaction(pool, async (client) => {
        const txRepositories = createPostgresRepositories({ client });
        const conversation = await txRepositories.conversationRepository.findConversationById(command.conversationId);
        if (!conversation) throw repositoryNotFound("Customer response conversation");
        if (conversation.status !== "active") throw repositoryConflict("Customer responses may only target an active conversation.");
        const identity = await txRepositories.channelIdentityRepository.findChannelIdentityById(conversation.channelIdentityId);
        if (!identity || identity.channel !== CHANNEL) throw repositoryConflict("The customer response conversation is not a WhatsApp conversation.");

        const existing = await findExisting(txRepositories, command);
        if (existing) {
          await ensureResponseRun(txRepositories, command, existing.outboxMessageId, createdAt, "RESPONSE_EXISTING", versionMetadata);
          return { result: existing, traceRun: null };
        }

        const metadata = provenanceMetadata(command);
        const message = await txRepositories.messageRepository.createMessage({
          id: randomUUID(),
          conversationId: conversation.id,
          channel: CHANNEL,
          direction: "outbound",
          contentType: "text",
          senderType: "agent",
          recipientChannelIdentityId: identity.id,
          body: command.content.text,
          sanitizedText: command.content.text,
          metadata,
          status: "queued",
          createdAt,
          updatedAt: createdAt,
        });
        const created = await txRepositories.outboxRepository.createOutboxMessage({
          id: randomUUID(),
          messageId: message.id,
          conversationId: conversation.id,
          channel: CHANNEL,
          recipientIdentityId: identity.id,
          content: { type: "text", text: command.content.text },
          idempotencyKey: command.idempotencyKey,
          createdAt,
          updatedAt: createdAt,
        });
        if (!created.created) {
          const existingMessage = created.outbox.messageId
            ? await txRepositories.messageRepository.findMessageById(created.outbox.messageId)
            : undefined;
          assertExistingMatches(created.outbox, existingMessage, command);
          throw repositoryConflict("Concurrent customer response creation requires a replay.", {
            details: { retryableReplay: true },
          });
        }
        const localRun = await ensureResponseRun(txRepositories, command, created.outbox.id, createdAt, "RESPONSE_QUEUED", versionMetadata);
        return {
          result: { outboxMessageId: created.outbox.id, status: "queued" },
          traceRun: localRun,
        };
      });
      if (committed.traceRun && tracing) {
        try {
          const envelope = createLangSmithTraceEnvelope({ localRun: committed.traceRun, environment: traceEnvironment });
          void Promise.resolve(tracing.traceRun(envelope)).catch(() => undefined);
        } catch {
          // Trace projection is optional telemetry and must never affect the committed response.
        }
      }
      return committed.result;
    } catch (error) {
      if (error?.code === "repository_conflict" && error.details?.retryableReplay === true) {
        const existing = await findExisting(repositories, command).catch(() => undefined);
        if (existing) return existing;
      }
      throw error;
    }
  }

  return Object.freeze({ enabled: true, enqueue });
}
