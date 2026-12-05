import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { TextDecoder } from "node:util";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { repositoryConflict } from "../repositories/repositoryErrors.js";
import { isWhatsAppAdapterError } from "../integrations/whatsapp/errors.js";
import { SUPPORTED_WAHA_WEBHOOK_EVENTS, whatsappExternalIdPattern } from "../config/whatsapp.js";
import { redactSensitiveText } from "../security/redaction.js";
import { RecipientTargetProtectionError } from "../security/recipientTargetProtector.js";

const EXTERNAL_ID_PATTERN = new RegExp(whatsappExternalIdPattern);
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
const HMAC_SIGNATURE_PATTERN = /^[0-9a-f]{128}$/i;
const CHANNEL = "whatsapp";

export class WhatsAppIngressError extends Error {
  constructor(code, message, { status = 400, category = "validation", retryable = false, cause } = {}) {
    super(message, { cause });
    this.name = "WhatsAppIngressError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
  }
}

function ingressError(code, message, options = {}) {
  return new WhatsAppIngressError(code, message, options);
}

function headerValues(request, name) {
  const wanted = String(name).toLowerCase();
  const rawHeaders = request?.rawHeaders;
  if (Array.isArray(rawHeaders)) {
    const values = [];
    for (let index = 0; index < rawHeaders.length; index += 2) {
      if (String(rawHeaders[index] || "").toLowerCase() === wanted) values.push(String(rawHeaders[index + 1] || ""));
    }
    return values;
  }
  const value = request?.headers?.[wanted] ?? request?.headers?.[name];
  if (Array.isArray(value)) return value.map((entry) => String(entry));
  return value === undefined ? [] : [String(value)];
}

function singleHeader(request, name) {
  const values = headerValues(request, name);
  if (values.length !== 1 || !values[0].trim()) {
    throw ingressError("webhook_authentication_failed", "Webhook authentication failed.", {
      status: 401,
      category: "authorization",
    });
  }
  return values[0].trim();
}

export function verifyWhatsAppWebhookHmac({ rawBody, request, secret } = {}) {
  if (!Buffer.isBuffer(rawBody)) throw new TypeError("A raw webhook body Buffer is required.");
  if (typeof secret !== "string" || !secret) {
    throw ingressError("whatsapp_ingress_unavailable", "WhatsApp webhook ingress is unavailable.", {
      status: 503,
      category: "dependency",
      retryable: true,
    });
  }

  const algorithm = singleHeader(request, "x-webhook-hmac-algorithm").toLowerCase();
  const received = singleHeader(request, "x-webhook-hmac");
  if (algorithm !== "sha512" || !HMAC_SIGNATURE_PATTERN.test(received)) {
    throw ingressError("webhook_authentication_failed", "Webhook authentication failed.", {
      status: 401,
      category: "authorization",
    });
  }

  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const receivedBytes = Buffer.from(received, "hex");
  if (receivedBytes.length !== expected.length || !timingSafeEqual(receivedBytes, expected)) {
    throw ingressError("webhook_authentication_failed", "Webhook authentication failed.", {
      status: 401,
      category: "authorization",
    });
  }
  return true;
}

function hashRawBody(rawBody) {
  return createHash("sha256").update(rawBody).digest("hex");
}

function decodeJson(rawBody) {
  let text;
  try {
    text = UTF8_DECODER.decode(rawBody);
  } catch (error) {
    throw ingressError("invalid_json", "The request body is not valid UTF-8 JSON.", { cause: error });
  }
  return JSON.parse(text);
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requireEventId(payload) {
  if (typeof payload.id !== "string" || !EXTERNAL_ID_PATTERN.test(payload.id)) {
    throw ingressError("webhook_payload_invalid", "The authenticated webhook event is invalid.", { status: 422 });
  }
  return payload.id;
}

function nowIso(clock) {
  const value = typeof clock === "function" ? clock() : Date.now();
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The ingress clock must return a valid time.");
  return date.toISOString();
}

function safeMessageMetadata(normalized) {
  return {
    connector: normalized.connector,
    sessionName: normalized.sessionName,
    isGroup: normalized.metadata.isGroup,
    hasMedia: normalized.metadata.hasMedia,
    ...(normalized.metadata.source ? { source: normalized.metadata.source } : {}),
    ...(normalized.metadata.recognizedContentType ? { recognizedContentType: normalized.metadata.recognizedContentType } : {}),
    ...(normalized.metadata.mediaMimeType ? { mediaMimeType: normalized.metadata.mediaMimeType } : {}),
    ...(normalized.metadata.filename ? { filename: normalized.metadata.filename } : {}),
    ...(normalized.replyToExternalMessageId ? { replyToExternalMessageId: normalized.replyToExternalMessageId } : {}),
  };
}

function messageInput(normalized, conversationId, identityId, receivedAt) {
  const body = normalized.contentType === "text"
    ? redactSensitiveText(normalized.text)
    : normalized.caption
      ? redactSensitiveText(normalized.caption)
      : "";
  return {
    conversationId,
    channel: CHANNEL,
    direction: "inbound",
    contentType: normalized.contentType,
    senderType: "customer",
    senderRole: "customer",
    senderChannelIdentityId: identityId,
    body,
    sanitizedText: body || undefined,
    metadata: safeMessageMetadata(normalized),
    externalMessageId: normalized.externalMessageId,
    status: "received",
    createdAt: receivedAt,
    updatedAt: receivedAt,
  };
}

function sameMessage(existing, expected) {
  const existingReply = existing.metadata?.replyToExternalMessageId;
  const expectedReply = expected.metadata?.replyToExternalMessageId;
  return existing.conversationId === expected.conversationId
    && existing.contentType === expected.contentType
    && existing.senderChannelIdentityId === expected.senderChannelIdentityId
    && existing.body === expected.body
    && (!existingReply || !expectedReply || existingReply === expectedReply);
}

async function lockMessageKey(client, externalMessageId) {
  // A transaction-scoped advisory lock supplements the existing lookup index
  // without changing historical message constraints in migration 0006.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [`${CHANNEL}:${externalMessageId}`]);
}

function mapAdapterError(error) {
  if (error.code === "adapter_disabled") {
    return ingressError("whatsapp_ingress_unavailable", "WhatsApp webhook ingress is unavailable.", {
      status: 503,
      category: "dependency",
      retryable: true,
      cause: error,
    });
  }
  if (error.code === "unsupported_event") {
    return ingressError("webhook_event_unsupported", "The authenticated webhook event is not supported.", {
      status: 202,
      category: "unsupported",
      cause: error,
    });
  }
  return ingressError("webhook_payload_invalid", "The authenticated webhook event is invalid.", {
    status: 422,
    category: "validation",
    cause: error,
  });
}

function conflictError(code, message) {
  return ingressError(code, message, { status: 409, category: "conflict" });
}

export function createWhatsAppIngressService({ pool, adapter, config, recipientTargetProtector, conversationProcessing, turnAssembly, mediaProcessing, clock = () => Date.now(), logger } = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required for WhatsApp ingress.");
  if (!adapter || typeof adapter.normalizeInbound !== "function" || typeof adapter.normalizeSessionStatus !== "function") {
    throw new TypeError("A WhatsApp adapter with inbound normalization is required.");
  }
  if (!config || typeof config !== "object") throw new TypeError("WhatsApp webhook configuration is required.");
  if (config.enabled && (!recipientTargetProtector || typeof recipientTargetProtector.protect !== "function")) {
    throw new TypeError("An enabled WhatsApp ingress requires protected recipient-target encryption.");
  }
  const supportedEvents = new Set(config.events || SUPPORTED_WAHA_WEBHOOK_EVENTS);

  function log(event, fields = {}) {
    if (typeof logger?.info === "function") logger.info({ event, ...fields });
  }

  async function handle({ rawBody, request, _requestId } = {}) {
    if (!config.enabled) {
      throw ingressError("whatsapp_ingress_disabled", "WhatsApp webhook ingress is disabled.", {
        status: 503,
        category: "dependency",
        retryable: true,
      });
    }
    if (!Buffer.isBuffer(rawBody)) throw new TypeError("A raw webhook body Buffer is required.");
    if (Number.isInteger(config.maxBodyBytes) && rawBody.length > config.maxBodyBytes) {
      throw ingressError("request_body_too_large", "The request body exceeds the permitted limit.", { status: 413 });
    }

    verifyWhatsAppWebhookHmac({ rawBody, request, secret: config.hmacSecret });
    let payload;
    try {
      payload = decodeJson(rawBody);
    } catch (error) {
      if (error instanceof WhatsAppIngressError) throw error;
      throw error;
    }
    if (!isObject(payload) || typeof payload.event !== "string" || !payload.event.trim()) {
      throw ingressError("webhook_payload_invalid", "The authenticated webhook envelope is invalid.", { status: 400 });
    }

    const eventName = payload.event.trim();
    if (!supportedEvents.has(eventName)) {
      log("whatsapp_webhook_ignored", { provider: "waha", eventType: eventName, result: "unsupported" });
      return { statusCode: 202, body: { accepted: true, ignored: true } };
    }

    const externalEventId = requireEventId(payload);
    const payloadHash = hashRawBody(rawBody);
    const receivedAt = nowIso(clock);

    try {
      const result = await withTransaction(pool, async (client) => {
        const repositories = createPostgresRepositories({ client });
        const eventResult = await repositories.inboundEventRepository.createInboundEvent({
          channel: CHANNEL,
          externalEventId,
          payloadHash,
          signatureValid: true,
          receivedAt,
        });

        if (!eventResult.created) {
          if (eventResult.event.payloadHash !== payloadHash) {
            throw conflictError("webhook_event_conflict", "The webhook event ID was previously received with different content.");
          }
          log("whatsapp_webhook_duplicate", { provider: "waha", eventType: eventName, result: "duplicate" });
          return { statusCode: 200, body: { accepted: true, duplicate: true } };
        }

        await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
          eventResult.event.id,
          "processing",
        );

        if (eventName === "session.status") {
          try {
            adapter.normalizeSessionStatus(payload);
          } catch (error) {
            if (isWhatsAppAdapterError(error)) throw mapAdapterError(error);
            throw error;
          }
          await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
            eventResult.event.id,
            "processed",
            { processedAt: receivedAt },
          );
          log("whatsapp_webhook_processed", { provider: "waha", eventType: eventName, result: "session_status" });
          return { statusCode: 202, body: { accepted: true, duplicate: false } };
        }

        if (eventName === "presence.update") {
          try {
            const normalizedPresence = adapter.normalizePresence(payload);
            const identity = await repositories.channelIdentityRepository.findChannelIdentityByExternalId(CHANNEL, normalizedPresence.externalChatId);
            const conversation = identity
              ? await repositories.conversationRepository.findActiveConversationByIdentity(identity.id)
              : undefined;
            if (conversation && turnAssembly?.enabled && typeof turnAssembly.recordPresence === "function") {
              await turnAssembly.recordPresence({
                conversationId: conversation.id,
                kind: normalizedPresence.kind,
                providerOccurredAt: normalizedPresence.providerOccurredAt,
                receivedAt,
              });
            }
          } catch (error) {
            if (isWhatsAppAdapterError(error)) throw mapAdapterError(error);
            throw error;
          }
          await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
            eventResult.event.id,
            "processed",
            { processedAt: receivedAt },
          );
          log("whatsapp_webhook_processed", { provider: "waha", eventType: eventName, result: "presence_hint" });
          return { statusCode: 202, body: { accepted: true, ignored: !turnAssembly?.enabled } };
        }

        let normalized;
        try {
          normalized = adapter.normalizeInbound(payload);
        } catch (error) {
          if (isWhatsAppAdapterError(error)) throw mapAdapterError(error);
          throw error;
        }

        if (normalized.direction !== "inbound" || normalized.isFromSelf) {
          await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
            eventResult.event.id,
            "processed",
            { processedAt: receivedAt },
          );
          log("whatsapp_webhook_ignored", { provider: "waha", eventType: eventName, result: "self_message" });
          return { statusCode: 202, body: { accepted: true, ignored: true } };
        }

        if (normalized.metadata.isGroup) {
          await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
            eventResult.event.id,
            "processed",
            { processedAt: receivedAt },
          );
          log("whatsapp_webhook_ignored", { provider: "waha", eventType: eventName, result: "group_message" });
          return { statusCode: 202, body: { accepted: true, ignored: true } };
        }

        const existingIdentity = await repositories.channelIdentityRepository.findChannelIdentityByExternalId(
          CHANNEL,
          normalized.externalUserId,
        );
        const customerId = existingIdentity?.customerId ?? null;
        const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
          customerId,
          channel: CHANNEL,
          externalUserId: normalized.externalUserId,
          channelMetadata: {
            connector: normalized.connector,
            sessionName: normalized.sessionName,
            direct: true,
          },
          createdAt: receivedAt,
          lastSeenAt: receivedAt,
        });
        const identity = identityResult.identity;
        let protectedRecipientTarget;
        try {
          protectedRecipientTarget = recipientTargetProtector.protect({
            channel: CHANNEL,
            normalizedTarget: normalized.externalChatId,
            identityId: identity.id,
          });
        } catch (error) {
          if (error instanceof RecipientTargetProtectionError) {
            throw ingressError("whatsapp_ingress_unavailable", "WhatsApp webhook ingress is unavailable.", {
              status: 503,
              category: "dependency",
              retryable: true,
              cause: error,
            });
          }
          throw error;
        }
        await repositories.channelIdentityRepository.updateProtectedRecipientTarget(
          identity.id,
          protectedRecipientTarget,
          receivedAt,
        );
        const conversationResult = await repositories.conversationRepository.findOrCreateActiveConversation({
          customerId: identity.customerId,
          channelIdentityId: identity.id,
          createdAt: receivedAt,
          updatedAt: receivedAt,
        });
        const conversation = conversationResult.conversation;
        const input = messageInput(normalized, conversation.id, identity.id, receivedAt);

        await lockMessageKey(client, normalized.externalMessageId);
        const messageResult = await repositories.messageRepository.createInboundMessageIdempotent(input);
        if (!sameMessage(messageResult.message, input)) {
          throw conflictError("webhook_message_conflict", "The WhatsApp message ID was previously received with different content.");
        }

        if (messageResult.created) {
          await repositories.conversationRepository.updateConversationActivity(conversation.id, {
            inboundAt: receivedAt,
            updatedAt: receivedAt,
          });
        }
        let mediaJobId;
        if (messageResult.created && mediaProcessing?.service?.enabled && typeof mediaProcessing.service.prepareInboundMessage === "function") {
          const prepared = await mediaProcessing.service.prepareInboundMessage({
            message: messageResult.message,
            declaredMimeType: normalized.metadata.mediaMimeType,
            repositories,
          });
          mediaJobId = prepared.job?.id;
        }
        await repositories.inboundEventRepository.updateInboundEventProcessingStatus(
          eventResult.event.id,
          "processed",
          { messageId: messageResult.message.id, processedAt: receivedAt },
        );
        log("whatsapp_webhook_processed", {
          provider: "waha",
          eventType: eventName,
          result: messageResult.created ? "direct_message" : "duplicate_message",
        });
        return {
          statusCode: messageResult.created ? 202 : 200,
          body: { accepted: true, duplicate: !messageResult.created },
          wakeConversationId: messageResult.created ? conversation.id : undefined,
          conversationId: conversation.id,
          messageId: messageResult.message.id,
          mediaJobId,
        };
      });
      if (result.mediaJobId && mediaProcessing?.runtime?.enqueue) {
        try {
          await mediaProcessing.runtime.enqueue(result.mediaJobId);
        } catch (error) {
          log("error", "whatsapp_media_enqueue_failed", {
            provider: "waha",
            failureCategory: /^[a-z][a-z0-9_.-]{0,99}$/.test(String(error?.code || "")) ? error.code : "media_queue_enqueue_failed",
          });
        }
      }
      if (result.wakeConversationId && conversationProcessing?.enabled && typeof conversationProcessing.enqueueConversation === "function") {
        try {
          await conversationProcessing.enqueueConversation(result.wakeConversationId);
        } catch (error) {
          log("error", "whatsapp_conversation_enqueue_failed", {
            provider: "waha",
            failureCategory: /^[a-z][a-z0-9_.-]{0,99}$/.test(String(error?.code || "")) ? error.code : "conversation_queue_enqueue_failed",
          });
        }
      }
      if (result.messageId && turnAssembly?.enabled && typeof turnAssembly.enqueueMessage === "function") {
        try {
          await turnAssembly.enqueueMessage({ messageId: result.messageId, conversationId: result.conversationId });
        } catch (error) {
          log("error", "whatsapp_turn_assembly_enqueue_failed", {
            provider: "waha",
            failureCategory: /^[a-z][a-z0-9_.-]{0,99}$/.test(String(error?.code || "")) ? error.code : "turn_attachment_failed",
          });
        }
      }
      if (result.wakeConversationId) {
        return { statusCode: result.statusCode, body: result.body };
      }
      return result;
    } catch (error) {
      if (error instanceof WhatsAppIngressError) throw error;
      if (isWhatsAppAdapterError(error)) throw mapAdapterError(error);
      if (error instanceof Error && error.code === "23505") {
        throw repositoryConflict("The webhook event conflicts with existing data.");
      }
      throw error;
    }
  }

  return Object.freeze({
    enabled: Boolean(config.enabled),
    handle,
  });
}

export function createUnavailableWhatsAppIngressService() {
  return Object.freeze({
    enabled: false,
    async handle() {
      throw ingressError("whatsapp_ingress_unavailable", "WhatsApp webhook ingress is unavailable.", {
        status: 503,
        category: "dependency",
        retryable: true,
      });
    },
  });
}
