import { requiredUuid, timestamp } from "./messagingValidation.js";
import { repositoryConflict } from "../repositoryErrors.js";

const NOTICE_VERSION = "telegram-consent-v1";
const statuses = new Set(["pending", "granted", "withdrawn"]);
const commands = new Set(["start", "consent", "stop", "notice"]);

export function createPostgresTelegramConsentRepository({ executor } = {}) {
  if (typeof executor?.query !== "function") throw new TypeError("A PostgreSQL executor is required.");
  async function find(identityId, { forUpdate = false } = {}) {
    const result = await executor.query(
      `SELECT identity_id, status, notice_version, notice_outbox_id, last_command_sequence
       FROM telegram_customer_consents WHERE identity_id = $1 ${forUpdate ? "FOR UPDATE" : ""}`,
      [requiredUuid(identityId, "identityId")],
    );
    const row = result.rows[0];
    return row ? { identityId: row.identity_id, status: row.status, noticeVersion: row.notice_version,
      noticeOutboxId: row.notice_outbox_id, lastCommandSequence: Number(row.last_command_sequence) } : null;
  }
  async function record({ identityId, status, noticeOutboxId = null, sequence, inboundEventId, command, at } = {}) {
    requiredUuid(identityId, "identityId"); requiredUuid(inboundEventId, "inboundEventId");
    if (noticeOutboxId !== null) requiredUuid(noticeOutboxId, "noticeOutboxId");
    if (!statuses.has(status) || !commands.has(command) || !Number.isSafeInteger(sequence) || sequence < 1) {
      throw new TypeError("Invalid Telegram consent decision.");
    }
    const now = timestamp(at, "recordedAt");
    // Caller uses an identity-serialized transaction. The sequence guard also
    // prevents an older command from reversing a newer decision.
    const result = await executor.query(
      `INSERT INTO telegram_customer_consents
         (identity_id, status, notice_version, notice_outbox_id, last_command_sequence, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (identity_id) DO UPDATE SET status = EXCLUDED.status,
         notice_version = EXCLUDED.notice_version, notice_outbox_id = EXCLUDED.notice_outbox_id,
         last_command_sequence = EXCLUDED.last_command_sequence, updated_at = EXCLUDED.updated_at
       WHERE telegram_customer_consents.last_command_sequence < EXCLUDED.last_command_sequence
       RETURNING identity_id`, [identityId,status,NOTICE_VERSION,noticeOutboxId,sequence,now],
    );
    if (result.rowCount !== 1) throw repositoryConflict("A newer Telegram consent decision exists.");
    await executor.query(
      `INSERT INTO telegram_customer_consent_events
         (inbound_event_id, identity_id, command, status, notice_version, message_sequence, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [inboundEventId,identityId,command,status,NOTICE_VERSION,sequence,now],
    );
    return find(identityId);
  }
  async function loadEligibility({ conversationId } = {}) {
    const id = requiredUuid(conversationId, "conversationId");
    const result = await executor.query(
      `SELECT conversation.id, conversation.status AS conversation_status, consent.status AS consent_status,
              consent.notice_version
       FROM conversations conversation
       JOIN channel_identities identity ON identity.id = conversation.channel_identity_id AND identity.channel = 'telegram'
       LEFT JOIN telegram_customer_consents consent ON consent.identity_id = identity.id
       WHERE conversation.id = $1`, [id],
    );
    const row = result.rows[0];
    return row ? { conversationId: row.id, consentGranted: row.consent_status === "granted" && row.notice_version === NOTICE_VERSION,
      automationAllowed: row.conversation_status === "active" } : null;
  }
  return Object.freeze({ find, record, loadEligibility });
}

export { NOTICE_VERSION as TELEGRAM_CONSENT_NOTICE_VERSION };
