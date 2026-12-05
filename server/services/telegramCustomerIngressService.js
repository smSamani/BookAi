import { createHash, randomUUID } from "node:crypto";
import { TextDecoder } from "node:util";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createPostgresTelegramConsentRepository, TELEGRAM_CONSENT_NOTICE_VERSION } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { repositoryConflict } from "../repositories/repositoryErrors.js";
import { telegramError } from "../integrations/telegram/errors.js";
import { redactSensitiveText } from "../security/redaction.js";

const CHANNEL = "telegram";
const NOTICE = "Welcome to BookAi. We use automated assistance to help with repair bookings and tracking. You may request human support. Only provide information needed for your repair; do not send passwords or payment details. Reply /consent to allow automated assistance or /stop to withdraw. This is an isolated demo; use fictional information only.";
const DECODER = new TextDecoder("utf-8", { fatal: true });
const MAX_BODY = 256 * 1024;

function timestamp(clock) {
  const date = new Date(clock());
  if (!Number.isFinite(date.getTime())) throw new TypeError("Ingress clock is invalid.");
  return date.toISOString();
}

async function queueNotice(repos, { conversationId, identityId, eventId, at }) {
  const message = await repos.messageRepository.createMessage({
    conversationId, channel: CHANNEL, direction: "outbound", contentType: "text",
    senderType: "system", recipientChannelIdentityId: identityId, body: NOTICE, sanitizedText: NOTICE,
    metadata: { control: "consent_notice", version: TELEGRAM_CONSENT_NOTICE_VERSION },
    status: "queued", createdAt: at, updatedAt: at,
  });
  const result = await repos.outboxRepository.createOutboxMessage({
    id: randomUUID(), conversationId, channel: CHANNEL, recipientIdentityId: identityId,
    messageId: message.id, content: { type: "text", text: NOTICE },
    idempotencyKey: `telegram-consent-notice:${eventId}`, createdAt: at, updatedAt: at,
  });
  if (!result.created) throw repositoryConflict("Consent notice was already created.");
  return result.outbox.id;
}

/** Persist-first and no transport side effects. Raw webhook replies contain only
 * safe acknowledgement flags. A later worker owns all sends. */
export function createTelegramCustomerIngressService({ pool, adapter, recipientTargetProtector,
  conversationProcessing, turnAssembly, clock = () => Date.now(), logger } = {}) {
  if (!pool?.connect || !adapter?.acceptWebhook || !recipientTargetProtector?.protect) {
    throw new TypeError("PostgreSQL, authenticated customer adapter and recipient protector are required.");
  }
  const eligibility = createPostgresTelegramConsentRepository({ executor: pool });
  async function handle({ rawBody, request } = {}) {
    if (!Buffer.isBuffer(rawBody)) throw new TypeError("Raw webhook bytes are required.");
    if (rawBody.length > MAX_BODY) throw telegramError("invalid_input", "Webhook body is too large.", { status: 413, retryable: false });
    adapter.authenticate(request);
    let payload;
    try { payload = JSON.parse(DECODER.decode(rawBody)); }
    catch { throw telegramError("invalid_input", "Webhook body is invalid JSON.", { status: 400, retryable: false }); }
    const normalized = adapter.acceptWebhook({ payload, request });
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    const at = timestamp(clock);
    const result = await withTransaction(pool, async (client) => {
      const repos = createPostgresRepositories({ client });
      const consentRepo = createPostgresTelegramConsentRepository({ executor: client });
      const event = await repos.inboundEventRepository.createInboundEvent({
        channel: CHANNEL, externalEventId: normalized.eventId, payloadHash, signatureValid: true, receivedAt: at,
      });
      if (!event.created) {
        if (event.event.payloadHash !== payloadHash) throw repositoryConflict("Telegram event content conflicts with the existing event.");
        return { duplicate: true };
      }
      const eventId = event.event.id;
      await repos.inboundEventRepository.updateInboundEventProcessingStatus(eventId, "processing");
      async function finish(messageId) {
        await repos.inboundEventRepository.updateInboundEventProcessingStatus(eventId, "processed", { ...(messageId ? { messageId } : {}), processedAt: at });
      }
      if (normalized.ignored) { await finish(); return { ignored: true }; }
      const priorIdentity = await repos.channelIdentityRepository.findChannelIdentityByExternalId(CHANNEL, normalized.senderExternalId);
      const { identity } = await repos.channelIdentityRepository.createOrResolveChannelIdentity({
        customerId: priorIdentity?.customerId ?? null, channel: CHANNEL, externalUserId: normalized.senderExternalId,
        channelMetadata: { connector: "telegram_customer", direct: true, botScope: normalized.botScope }, createdAt: at, lastSeenAt: at,
      });
      let consent = await consentRepo.find(identity.id, { forUpdate: true });
      const sequence = normalized.messageSequence;
      // Command or consent notice decisions are monotonic within a private chat.
      if (consent && sequence <= consent.lastCommandSequence) { await finish(); return { ignored: true }; }
      const command = normalized.command;
      if (command === "stop") {
        await consentRepo.record({ identityId: identity.id, status: "withdrawn", noticeOutboxId: consent?.noticeOutboxId,
          sequence, inboundEventId: eventId, command, at });
        await finish();
        return { ignored: true };
      }
      const envelope = recipientTargetProtector.protect({ channel: CHANNEL, normalizedTarget: normalized.recipientTarget, identityId: identity.id });
      await repos.channelIdentityRepository.updateProtectedRecipientTarget(identity.id, envelope, at);
      const blocked = await client.query("SELECT 1 FROM conversations WHERE channel_identity_id = $1 AND status = 'blocked' LIMIT 1", [identity.id]);
      if (blocked.rowCount) { await finish(); return { ignored: true }; }
      const { conversation } = await repos.conversationRepository.findOrCreateActiveConversation({
        customerId: identity.customerId, channelIdentityId: identity.id, createdAt: at, updatedAt: at,
      });
      if ((!consent || consent.status === "withdrawn" && command === "start" || consent.noticeVersion !== TELEGRAM_CONSENT_NOTICE_VERSION)
        && conversation.status === "active") {
        const noticeOutboxId = await queueNotice(repos, { conversationId: conversation.id, identityId: identity.id, eventId, at });
        consent = await consentRepo.record({ identityId: identity.id, status: "pending", noticeOutboxId,
          sequence, inboundEventId: eventId, command: command === "text" ? "notice" : command, at });
        await finish();
        return { ignored: true };
      }
      if (command === "consent" && consent?.status === "pending" && conversation.status === "active") {
        const notice = await repos.outboxRepository.findOutboxMessageById(consent.noticeOutboxId);
        if (notice && notice.recipientIdentityId === identity.id && notice.channel === CHANNEL && ["sent", "delivered", "read"].includes(notice.status) && Number.isSafeInteger(notice.providerMessageSequence) && sequence > notice.providerMessageSequence) {
          await consentRepo.record({ identityId: identity.id, status: "granted", noticeOutboxId: consent.noticeOutboxId,
            sequence, inboundEventId: eventId, command, at });
        }
        await finish();
        return { ignored: true };
      }
      // No authored customer content is stored before consent or after withdrawal.
      if (command !== "text" || consent?.status !== "granted" || consent.noticeVersion !== TELEGRAM_CONSENT_NOTICE_VERSION) {
        await finish(); return { ignored: true };
      }
      const body = redactSensitiveText(normalized.text);
      const automation = await client.query("SELECT automation_generation::text AS generation FROM conversations WHERE id=$1",[conversation.id]);
      const automationGeneration = automation.rows[0]?.generation;
      if (automationGeneration === undefined) throw repositoryConflict("Telegram conversation generation is unavailable.");
      const input = {
        channel: CHANNEL, conversationId: conversation.id, direction: "inbound", contentType: "text", senderType: "customer",
        senderRole: "customer", senderChannelIdentityId: identity.id, body, sanitizedText: body,
        metadata: { connector: "telegram_customer", consentEpoch: String(consent.lastCommandSequence), channelSequence: String(sequence), automationGeneration, ...(normalized.replyToExternalMessageId ? { replyToExternalMessageId: normalized.replyToExternalMessageId } : {}) },
        externalMessageId: normalized.externalMessageId, status: "received", createdAt: at, updatedAt: at,
      };
      const message = await repos.messageRepository.createInboundMessageIdempotent(input);
      if (message.message.conversationId !== conversation.id || message.message.senderChannelIdentityId !== identity.id || message.message.body !== body) {
        throw repositoryConflict("Telegram message conflicts with existing content.");
      }
      if (message.created) await repos.conversationRepository.updateConversationActivity(conversation.id, { inboundAt: at, updatedAt: at });
      await finish(message.message.id);
      return { duplicate: !message.created, ...(message.created && conversation.status === "active" ? { conversationId: conversation.id, messageId: message.message.id } : {}) };
    });
    // Never enqueue until transaction commit; a failed wake is recoverable by the existing durable scanner.
    if (result.messageId) {
      try {
        if (turnAssembly?.enabled) await turnAssembly.enqueueMessage({ conversationId: result.conversationId, messageId: result.messageId });
        else if (conversationProcessing?.enabled) await conversationProcessing.enqueueConversation(result.conversationId);
      } catch { logger?.warn?.("telegram_customer_wake_deferred"); }
    }
    return { statusCode: result.duplicate ? 200 : 202, body: { accepted: true, ...(result.duplicate ? { duplicate: true } : {}), ...(result.ignored ? { ignored: true } : {}) } };
  }
  return Object.freeze({ enabled: Boolean(adapter.enabled), handle, loadEligibility: eligibility.loadEligibility });
}

export { NOTICE as TELEGRAM_CUSTOMER_CONSENT_NOTICE };

export function createUnavailableTelegramCustomerIngressService() {
  return Object.freeze({ enabled: false, async handle() { throw telegramError("telegram_disabled", "Telegram customer transport is disabled.", { status: 503, retryable: false }); } });
}
