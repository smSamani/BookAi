import { requiredUuid, timestamp } from "./messagingValidation.js";
import { repositoryConflict } from "../repositoryErrors.js";

const NOTICE_VERSION = "telegram-consent-v4";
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
  async function matchesNotice({identityId,conversationId,noticeOutboxId,noticeText,noticeVariant=null,sequence=null}={}){
    if(!noticeOutboxId||typeof noticeText!=="string"||!noticeText)return false;
    const result=await executor.query(`SELECT EXISTS(
      SELECT 1 FROM outbox_messages outbox JOIN messages message ON message.id=outbox.message_id
        AND message.conversation_id=outbox.conversation_id
      WHERE outbox.id=$1 AND outbox.recipient_identity_id=$2 AND outbox.conversation_id=$3 AND outbox.channel='telegram'
        AND message.channel='telegram' AND message.direction='outbound' AND message.sender_type='system'
        AND message.recipient_channel_identity_id=$2
        AND message.metadata_json->>'control'='consent_notice' AND message.metadata_json->>'version'=$4
        AND message.metadata_json->>'fixtureProvider' IS NOT DISTINCT FROM $5::text
        AND message.body=$6 AND message.sanitized_text=$6
        AND outbox.content_json->>'type'='text' AND outbox.content_json->>'text'=$6
        AND ($7::bigint IS NULL OR (outbox.status IN ('sent','delivered','read')
          AND message.status IN ('sent','delivered','read') AND outbox.provider_message_sequence<$7))
      ) AS matches`,[requiredUuid(noticeOutboxId,"noticeOutboxId"),requiredUuid(identityId,"identityId"),
      requiredUuid(conversationId,"conversationId"),NOTICE_VERSION,noticeVariant,noticeText,sequence]);
    return result.rows[0]?.matches===true;
  }

  async function record({ identityId, status, noticeOutboxId = null, sequence, inboundEventId, command, at, conversationId, noticeText, noticeVariant } = {}) {
    requiredUuid(identityId, "identityId"); requiredUuid(inboundEventId, "inboundEventId");
    if (noticeOutboxId !== null) requiredUuid(noticeOutboxId, "noticeOutboxId");
    if (!statuses.has(status) || !commands.has(command) || !Number.isSafeInteger(sequence) || sequence < 1) {
      throw new TypeError("Invalid Telegram consent decision.");
    }
    if(status==="granted"&&!await matchesNotice({identityId,conversationId,noticeOutboxId,noticeText,noticeVariant,sequence}))
      throw repositoryConflict("An accepted current consent notice is required.");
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
  // Resolve exact grant ownership from persisted source memberships, not a
  // model/caller-supplied epoch. A mixed or stale turn is never revived.
  async function loadTurnGrant({ conversationId, normalizedTurnId, forUpdate = false } = {}) {
    const result = await executor.query(
      `SELECT conversation.id, consent.last_command_sequence::text AS epoch, conversation.automation_generation::text AS automation_generation
       FROM normalized_turns turn
       JOIN conversations conversation ON conversation.id = turn.conversation_id
       JOIN channel_identities identity ON identity.id = conversation.channel_identity_id AND identity.channel = 'telegram'
       JOIN telegram_customer_consents consent ON consent.identity_id = identity.id
       WHERE turn.id = $1 AND turn.conversation_id = $2
         AND turn.status IN ('ready','processing','completed')
         AND conversation.status = 'active' AND consent.status = 'granted' AND consent.notice_version = $3
         AND EXISTS (SELECT 1 FROM normalized_turn_memberships member WHERE member.normalized_turn_id = turn.id)
         AND NOT EXISTS (
           SELECT 1 FROM normalized_turn_memberships member
           JOIN messages message ON message.id = member.message_id
           WHERE member.normalized_turn_id = turn.id AND (
             message.channel <> 'telegram' OR message.direction <> 'inbound'
             OR message.sender_channel_identity_id IS DISTINCT FROM identity.id
             OR message.metadata_json->>'consentEpoch' IS DISTINCT FROM consent.last_command_sequence::text
             OR COALESCE(message.metadata_json->>'automationGeneration','0') IS DISTINCT FROM conversation.automation_generation::text
           )
         )
       ${forUpdate ? "FOR NO KEY UPDATE OF consent, conversation" : ""}`,
      [requiredUuid(normalizedTurnId, "normalizedTurnId"), requiredUuid(conversationId, "conversationId"), NOTICE_VERSION],
    );
    const row = result.rows[0];
    return row ? Object.freeze({ conversationId: row.id, consentEpoch: row.epoch, automationGeneration: row.automation_generation }) : null;
  }
  return Object.freeze({ find, matchesNotice, record, loadEligibility, loadTurnGrant });
}

export { NOTICE_VERSION as TELEGRAM_CONSENT_NOTICE_VERSION };
