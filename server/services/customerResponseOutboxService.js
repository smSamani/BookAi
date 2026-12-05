import { conversationReplyDirectiveSchema, renderConversationReply } from "../../shared/contracts/conversationReply.js";
import { randomUUID } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { repositoryConflict, repositoryNotFound } from "../repositories/repositoryErrors.js";
import { validateQueueCustomerResponseCommand } from "../../shared/contracts/customerResponse.js";
import { createDeterministicCustomerResponseVersionMetadata } from "../../shared/contracts/agentVersionMetadata.js";
import { createLangSmithTraceEnvelope } from "./langsmithTracing.js";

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

function assertExistingMatches(existing, message, command, grant) {
  const expectedContent = { type: "text", text: command.content.text };
  if (existing.conversationId !== command.conversationId
    || existing.channel !== command.channel
    || stableJson(existing.content) !== stableJson(expectedContent)
    || !message
    || message.conversationId !== command.conversationId
    || message.channel !== command.channel
    || (command.channel === "telegram" && (!grant || message.metadata?.sourceTurnId !== command.normalizedTurnId || message.metadata?.consentEpoch !== grant.consentEpoch || (message.metadata?.automationGeneration ?? "0") !== grant.automationGeneration))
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
    channel: command.channel,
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
      || existing.channel !== command.channel
      || (command.channel === "telegram" && existing.sourceTurnId !== command.normalizedTurnId)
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

async function findExisting(repositories, command, grant) {
  const existing = await repositories.outboxRepository.findOutboxMessageByIdempotencyKey(command.idempotencyKey);
  if (!existing) return undefined;
  const message = existing.messageId ? await repositories.messageRepository.findMessageById(existing.messageId) : undefined;
  assertExistingMatches(existing, message, command, grant);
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
        if (!identity || identity.channel !== command.channel) throw repositoryConflict("The customer response channel does not match the trusted conversation.");
        const grant = command.channel === "telegram"
          ? await createPostgresTelegramConsentRepository({ executor: client }).loadTurnGrant({ conversationId: conversation.id, normalizedTurnId: command.normalizedTurnId, forUpdate: true })
          : null;
        if (command.channel === "telegram" && (!grant || !identity.hasProtectedRecipientTarget)) {
          throw repositoryConflict("The Telegram response does not have a current source-turn consent grant.");
        }

        if(command.provenance.workflowType==="conversation"){
          const row=(await client.query("SELECT bookai_result_json FROM normalized_turns WHERE id=$1 AND conversation_id=$2",[command.normalizedTurnId,conversation.id])).rows[0]?.bookai_result_json;
          const directive=conversationReplyDirectiveSchema.safeParse(row?.directive);
          if(command.channel!=="telegram"||!grant||row?.type!=="conversation"||!directive.success||
             row.workflowId!==command.normalizedTurnId||row.workflowVersion!==1||directive.data.workflowId!==command.normalizedTurnId||
             directive.data.conversationId!==conversation.id||command.provenance.workflowId!==command.normalizedTurnId||
             command.provenance.workflowVersion!==1||command.provenance.directive!=="CONVERSATION_REPLY"||
             command.content.text!==renderConversationReply(directive.data))throw repositoryConflict("Conversation reply requires its exact fixed source-turn checkpoint.");
        }
        const existing = await findExisting(txRepositories, command, grant);
        if (existing) {
          await ensureResponseRun(txRepositories, command, existing.outboxMessageId, createdAt, "RESPONSE_EXISTING", versionMetadata);
          return { result: existing, traceRun: null };
        }

        const metadata = { ...provenanceMetadata(command), ...(grant ? { consentEpoch: grant.consentEpoch, automationGeneration: grant.automationGeneration, sourceTurnId: command.normalizedTurnId } : {}) };
        const message = await txRepositories.messageRepository.createMessage({
          id: randomUUID(),
          conversationId: conversation.id,
          channel: command.channel,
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
          channel: command.channel,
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
          assertExistingMatches(created.outbox, existingMessage, command, grant);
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
        const grant = command.channel === "telegram" ? await createPostgresTelegramConsentRepository({ executor: pool })
          .loadTurnGrant({ conversationId: command.conversationId, normalizedTurnId: command.normalizedTurnId }).catch(() => null) : null;
        const existing = await findExisting(repositories, command, grant).catch(() => undefined);
        if (existing) return existing;
      }
      throw error;
    }
  }

  return Object.freeze({ enabled: true, enqueue });
}
