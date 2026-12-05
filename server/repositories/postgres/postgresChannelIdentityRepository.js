import { randomUUID } from "node:crypto";
import { repositoryConflict, repositoryNotFound, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { channelIdentityRowToDomain } from "./mappers/messagingMapper.js";
import {
  CHANNELS,
  hashExternalUserId,
  jsonObject,
  nullableString,
  requiredChoice,
  requiredString,
  requiredUuid,
  timestamp,
} from "./messagingValidation.js";

const RECIPIENT_TARGET_ALGORITHM = "aes-256-gcm";
const RECIPIENT_TARGET_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

const COLUMNS = [
  "id",
  "customer_id",
  "channel",
  "external_user_id_hash",
  "external_user_id_protected",
  "recipient_target_ciphertext",
  "recipient_target_key_version",
  "recipient_target_algorithm",
  "recipient_target_updated_at",
  "channel_metadata_json",
  "verified_at",
  "created_at",
  "last_seen_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function inputValues(input = {}) {
  const channel = requiredChoice(input.channel, CHANNELS, "channel");
  const externalUserIdHash = hashExternalUserId(channel, input.externalUserId);
  const customerId = input.customerId === undefined || input.customerId === null || input.customerId === ""
    ? null
    : requiredUuid(input.customerId, "customerId");
  const id = requiredUuid(input.id || randomUUID(), "channel identity id");
  const createdAt = timestamp(input.createdAt, "createdAt");
  const lastSeenAt = timestamp(input.lastSeenAt, "lastSeenAt", new Date(createdAt));
  if (new Date(lastSeenAt) < new Date(createdAt)) throw repositoryValidationError("lastSeenAt cannot precede createdAt.");
  return {
    id,
    customerId,
    channel,
    externalUserIdHash,
    externalUserIdProtected: nullableString(input.externalUserIdProtected, "externalUserIdProtected", 4096),
    channelMetadata: jsonObject(input.channelMetadata, "channelMetadata", 16_384),
    verifiedAt: input.verifiedAt ? timestamp(input.verifiedAt, "verifiedAt") : null,
    createdAt,
    lastSeenAt,
  };
}

function protectedRecipientTargetValues(input = {}) {
  const ciphertext = requiredString(input.ciphertext, "recipientTarget.ciphertext", 8192);
  const keyVersion = requiredString(input.keyVersion, "recipientTarget.keyVersion", 32);
  if (!RECIPIENT_TARGET_VERSION_PATTERN.test(keyVersion)) {
    throw repositoryValidationError("recipientTarget.keyVersion has an invalid format.");
  }
  if (input.algorithm !== RECIPIENT_TARGET_ALGORITHM) {
    throw repositoryValidationError("recipientTarget.algorithm is unsupported.");
  }
  return {
    ciphertext,
    keyVersion,
    algorithm: RECIPIENT_TARGET_ALGORITHM,
    updatedAt: timestamp(input.updatedAt, "recipientTarget.updatedAt"),
  };
}

export function createPostgresChannelIdentityRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  async function selectByHash(channel, hash) {
    const result = await executor.query(
      `SELECT ${COLUMNS} FROM channel_identities WHERE channel = $1 AND external_user_id_hash = $2`,
      [channel, hash],
    );
    return result.rows[0] ? channelIdentityRowToDomain(result.rows[0]) : undefined;
  }

  return Object.freeze({
    async createOrResolveChannelIdentity(input) {
      const values = inputValues(input);
      return run("channel identity creation", async () => {
        const inserted = await executor.query(
          `INSERT INTO channel_identities (
             id, customer_id, channel, external_user_id_hash, external_user_id_protected,
             channel_metadata_json, verified_at, created_at, last_seen_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (channel, external_user_id_hash) DO NOTHING
           RETURNING ${COLUMNS}`,
          [values.id, values.customerId, values.channel, values.externalUserIdHash, values.externalUserIdProtected,
            values.channelMetadata, values.verifiedAt, values.createdAt, values.lastSeenAt],
        );
        if (inserted.rows[0]) return { created: true, identity: channelIdentityRowToDomain(inserted.rows[0]) };

        const existing = await executor.query(
          `SELECT ${COLUMNS} FROM channel_identities WHERE channel = $1 AND external_user_id_hash = $2 FOR UPDATE`,
          [values.channel, values.externalUserIdHash],
        );
        if (!existing.rows[0]) throw repositoryConflict("The channel identity could not be resolved after a concurrent insert.");
        if (existing.rows[0].customer_id !== values.customerId) {
          throw repositoryConflict("The channel identity is associated with another customer.");
        }
        const touched = await executor.query(
          `UPDATE channel_identities
           SET last_seen_at = GREATEST(last_seen_at, $2)
           WHERE id = $1
           RETURNING ${COLUMNS}`,
          [existing.rows[0].id, values.lastSeenAt],
        );
        return { created: false, identity: channelIdentityRowToDomain(touched.rows[0]) };
      });
    },

    async findChannelIdentityByExternalId(channel, externalUserId) {
      const normalizedChannel = requiredChoice(channel, CHANNELS, "channel");
      const hash = hashExternalUserId(normalizedChannel, externalUserId);
      return run("channel identity lookup", async () => selectByHash(normalizedChannel, hash));
    },

    async findChannelIdentityById(id) {
      const identityId = requiredUuid(id, "channel identity id");
      return run("channel identity lookup", async () => {
        const result = await executor.query(`SELECT ${COLUMNS} FROM channel_identities WHERE id = $1`, [identityId]);
        return result.rows[0] ? channelIdentityRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateChannelIdentityLastSeen(id, lastSeenAt = new Date()) {
      const identityId = requiredUuid(id, "channel identity id");
      const seenAt = timestamp(lastSeenAt, "lastSeenAt");
      return run("channel identity last-seen update", async () => {
        const result = await executor.query(
          `UPDATE channel_identities SET last_seen_at = GREATEST(last_seen_at, $2)
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [identityId, seenAt],
        );
        return result.rows[0] ? channelIdentityRowToDomain(result.rows[0]) : undefined;
      });
    },

    async updateProtectedRecipientTarget(id, envelope, updatedAt) {
      const identityId = requiredUuid(id, "channel identity id");
      const values = protectedRecipientTargetValues({
        ...envelope,
        updatedAt: updatedAt || envelope?.updatedAt,
      });
      return run("protected recipient target update", async () => {
        const result = await executor.query(
          `UPDATE channel_identities
           SET recipient_target_ciphertext = $2,
               recipient_target_key_version = $3,
               recipient_target_algorithm = $4,
               recipient_target_updated_at = $5
           WHERE id = $1 AND channel IN ('whatsapp', 'telegram')
           RETURNING ${COLUMNS}`,
          [identityId, values.ciphertext, values.keyVersion, values.algorithm, values.updatedAt],
        );
        if (result.rows[0]) return channelIdentityRowToDomain(result.rows[0]);
        const existing = await executor.query("SELECT channel FROM channel_identities WHERE id = $1", [identityId]);
        if (!existing.rows[0]) throw repositoryNotFound("Channel identity");
        throw repositoryConflict("Protected recipient targets are supported only for approved customer channels.");
      });
    },

    async getProtectedRecipientTarget(id) {
      const identityId = requiredUuid(id, "channel identity id");
      return run("protected recipient target lookup", async () => {
        const result = await executor.query(
          `SELECT id, channel, recipient_target_ciphertext, recipient_target_key_version,
                  recipient_target_algorithm, recipient_target_updated_at
           FROM channel_identities
           WHERE id = $1`,
          [identityId],
        );
        const row = result.rows[0];
        if (!row || !row.recipient_target_ciphertext || !row.recipient_target_key_version || !row.recipient_target_algorithm) {
          return undefined;
        }
        return {
          identityId: row.id,
          channel: row.channel,
          ciphertext: row.recipient_target_ciphertext,
          keyVersion: row.recipient_target_key_version,
          algorithm: row.recipient_target_algorithm,
          updatedAt: timestamp(row.recipient_target_updated_at, "recipientTarget.updatedAt"),
        };
      });
    },

    async associateChannelIdentityCustomer(id, customerId) {
      const identityId = requiredUuid(id, "channel identity id");
      const targetCustomerId = requiredUuid(customerId, "customerId");
      return run("channel identity customer association", async () => {
        const result = await executor.query(
          `UPDATE channel_identities SET customer_id = $2
           WHERE id = $1 AND (customer_id IS NULL OR customer_id = $2)
           RETURNING ${COLUMNS}`,
          [identityId, targetCustomerId],
        );
        if (result.rows[0]) return channelIdentityRowToDomain(result.rows[0]);
        const existing = await executor.query("SELECT customer_id FROM channel_identities WHERE id = $1", [identityId]);
        if (!existing.rows[0]) throw repositoryNotFound("Channel identity");
        throw repositoryConflict("The channel identity is associated with another customer.");
      });
    },
  });
}
