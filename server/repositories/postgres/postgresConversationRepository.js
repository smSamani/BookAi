import { randomUUID } from "node:crypto";
import { repositoryConflict, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { conversationRowToDomain } from "./mappers/messagingMapper.js";
import { supportedCustomerLocaleSchema } from "../../../shared/contracts/customerLanguage.js";
import {
  CONVERSATION_STATUSES,
  requiredChoice,
  requiredUuid,
  nullableString,
  timestamp,
} from "./messagingValidation.js";

const COLUMNS = [
  "id",
  "customer_id",
  "channel_identity_id",
  "status",
  "language",
  "active_intent",
  "last_inbound_at",
  "last_outbound_at",
  "created_at",
  "updated_at",
  "closed_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function createValues(input = {}) {
  const status = requiredChoice(input.status || "active", CONVERSATION_STATUSES, "conversation status");
  const id = requiredUuid(input.id || randomUUID(), "conversation id");
  const customerId = input.customerId === undefined || input.customerId === null || input.customerId === ""
    ? null
    : requiredUuid(input.customerId, "customerId");
  const channelIdentityId = requiredUuid(input.channelIdentityId, "channelIdentityId");
  const createdAt = timestamp(input.createdAt, "createdAt");
  const updatedAt = timestamp(input.updatedAt, "updatedAt", new Date(createdAt));
  if (new Date(updatedAt) < new Date(createdAt)) throw repositoryValidationError("updatedAt cannot precede createdAt.");
  const closedAt = status === "closed" ? timestamp(input.closedAt, "closedAt", new Date(updatedAt)) : null;
  return {
    id,
    customerId,
    channelIdentityId,
    status,
    language: nullableString(input.language, "language", 16),
    activeIntent: nullableString(input.activeIntent, "activeIntent", 160),
    lastInboundAt: input.lastInboundAt ? timestamp(input.lastInboundAt, "lastInboundAt") : null,
    lastOutboundAt: input.lastOutboundAt ? timestamp(input.lastOutboundAt, "lastOutboundAt") : null,
    createdAt,
    updatedAt,
    closedAt,
  };
}

export function createPostgresConversationRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  async function findByIdQuery(id) {
    const result = await executor.query(`SELECT ${COLUMNS} FROM conversations WHERE id = $1`, [id]);
    return result.rows[0] ? conversationRowToDomain(result.rows[0]) : undefined;
  }

  return Object.freeze({
    async createConversation(input) {
      const values = createValues(input);
      return run("conversation creation", async () => {
        const result = await executor.query(
          `INSERT INTO conversations (
             id, customer_id, channel_identity_id, status, language, active_intent,
             last_inbound_at, last_outbound_at, created_at, updated_at, closed_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING ${COLUMNS}`,
          [values.id, values.customerId, values.channelIdentityId, values.status, values.language, values.activeIntent,
            values.lastInboundAt, values.lastOutboundAt, values.createdAt, values.updatedAt, values.closedAt],
        );
        return conversationRowToDomain(result.rows[0]);
      });
    },

    async findOrCreateActiveConversation(input) {
      const values = createValues({ ...input, status: "active" });
      return run("active conversation resolution", async () => {
        const inserted = await executor.query(
          `INSERT INTO conversations (
             id, customer_id, channel_identity_id, status, language, active_intent,
             created_at, updated_at
           ) VALUES ($1, $2, $3, 'active', $4, $5, $6, $7)
           ON CONFLICT DO NOTHING
           RETURNING ${COLUMNS}`,
          [values.id, values.customerId, values.channelIdentityId, values.language, values.activeIntent, values.createdAt, values.updatedAt],
        );
        if (inserted.rows[0]) return { created: true, conversation: conversationRowToDomain(inserted.rows[0]) };
        const existing = await executor.query(
          `SELECT ${COLUMNS} FROM conversations
           WHERE channel_identity_id = $1 AND status IN ('active', 'paused_for_human')
           ORDER BY updated_at DESC, id ASC LIMIT 1`,
          [values.channelIdentityId],
        );
        if (!existing.rows[0]) throw repositoryConflict("The active conversation could not be resolved after a concurrent insert.");
        if (existing.rows[0].customer_id !== values.customerId) throw repositoryConflict("The conversation customer does not match the channel identity.");
        return { created: false, conversation: conversationRowToDomain(existing.rows[0]) };
      });
    },

    async findActiveConversationByIdentity(channelIdentityId) {
      const identityId = requiredUuid(channelIdentityId, "channelIdentityId");
      return run("active conversation lookup", async () => {
        const result = await executor.query(
          `SELECT ${COLUMNS} FROM conversations
           WHERE channel_identity_id = $1 AND status IN ('active', 'paused_for_human')
           ORDER BY updated_at DESC, id ASC LIMIT 1`,
          [identityId],
        );
        return result.rows[0] ? conversationRowToDomain(result.rows[0]) : undefined;
      });
    },

    async findConversationById(id) {
      const conversationId = requiredUuid(id, "conversation id");
      return run("conversation lookup", async () => findByIdQuery(conversationId));
    },

    async updateConversationStatus(id, status, { closedAt, updatedAt = new Date() } = {}) {
      const conversationId = requiredUuid(id, "conversation id");
      const nextStatus = requiredChoice(status, CONVERSATION_STATUSES, "conversation status");
      const now = timestamp(updatedAt, "updatedAt");
      const nextClosedAt = nextStatus === "closed" ? timestamp(closedAt, "closedAt", new Date(now)) : null;
      return run("conversation status update", async () => {
        const result = await executor.query(
          `UPDATE conversations SET status = $2, closed_at = $3, updated_at = $4
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [conversationId, nextStatus, nextClosedAt, now],
        );
        return result.rows[0] ? conversationRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateConversationActivity(id, { inboundAt, outboundAt, activeIntent, language, updatedAt = new Date() } = {}) {
      const conversationId = requiredUuid(id, "conversation id");
      const now = timestamp(updatedAt, "updatedAt");
      const inbound = inboundAt ? timestamp(inboundAt, "inboundAt") : null;
      const outbound = outboundAt ? timestamp(outboundAt, "outboundAt") : null;
      const intent = activeIntent === undefined ? undefined : nullableString(activeIntent, "activeIntent", 160);
      const locale = language === undefined ? undefined : nullableString(language, "language", 16);
      return run("conversation activity update", async () => {
        const result = await executor.query(
          `UPDATE conversations
           SET last_inbound_at = COALESCE($2, last_inbound_at),
               last_outbound_at = COALESCE($3, last_outbound_at),
               active_intent = COALESCE($4, active_intent),
               language = COALESCE($5, language),
               updated_at = $6
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [conversationId, inbound, outbound, intent, locale, now],
        );
        return result.rows[0] ? conversationRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateConversationLanguage(id, { locale, language, expectedUpdatedAt, updatedAt = new Date() } = {}) {
      const conversationId = requiredUuid(id, "conversation id");
      let nextLocale;
      try {
        nextLocale = supportedCustomerLocaleSchema.parse(locale === undefined ? language : locale);
      } catch (error) {
        throw repositoryValidationError("conversation language must be en or tr.", { cause: error });
      }
      if (expectedUpdatedAt === undefined || expectedUpdatedAt === null) {
        throw repositoryValidationError("expectedUpdatedAt is required.");
      }
      const expected = timestamp(expectedUpdatedAt, "expectedUpdatedAt");
      const now = timestamp(updatedAt, "updatedAt");
      if (new Date(now) <= new Date(expected)) throw repositoryValidationError("updatedAt must be later than expectedUpdatedAt.");
      return run("conversation language update", async () => {
        const result = await executor.query(
          `UPDATE conversations SET language = $2, updated_at = $3
           WHERE id = $1 AND updated_at = $4
           RETURNING ${COLUMNS}`,
          [conversationId, nextLocale, now, expected],
        );
        if (result.rows[0]) return conversationRowToDomain(result.rows[0]);
        const existing = await findByIdQuery(conversationId);
        if (!existing) return undefined;
        throw repositoryConflict("The conversation language was changed by another turn.", {
          details: { reason: "language_version_conflict" },
        });
      });
    },

    async listConversationsForCustomer(customerId, { limit = 100 } = {}) {
      const id = requiredUuid(customerId, "customerId");
      const bounded = Number(limit);
      if (!Number.isInteger(bounded) || bounded < 1 || bounded > 500) throw repositoryValidationError("Conversation list limit must be between 1 and 500.");
      return run("customer conversation listing", async () => {
        const result = await executor.query(
          `SELECT ${COLUMNS} FROM conversations WHERE customer_id = $1 ORDER BY updated_at DESC, id ASC LIMIT $2`,
          [id, bounded],
        );
        return result.rows.map(conversationRowToDomain);
      });
    },
  });
}
