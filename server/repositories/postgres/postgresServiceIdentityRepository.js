import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { SERVICE_SCOPE_IDS } from "../../../shared/contracts/serviceIdentities.js";
import {
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVICE_SCOPE_SET = new Set(SERVICE_SCOPE_IDS);
const IDENTITY_COLUMNS = [
  "id", "name", "description", "is_active", "created_at", "updated_at",
  "created_by_staff_user_id", "updated_by_staff_user_id", "disabled_at", "disabled_by_staff_user_id",
].join(", ");
const CREDENTIAL_COLUMNS = [
  "id", "service_identity_id", "token_hash", "token_prefix", "status", "created_at",
  "expires_at", "last_used_at", "revoked_at", "revoked_by_staff_user_id",
  "revocation_reason", "expired_at", "rotated_from_credential_id", "created_by_staff_user_id",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function assertUuid(value, field) {
  if (!UUID_PATTERN.test(String(value || ""))) throw repositoryValidationError(`${field} must be a UUID.`);
}

function optionalUuid(value, field) {
  if (value === undefined || value === null || value === "") return null;
  assertUuid(value, field);
  return value;
}

function isoOrNull(value) {
  return value ? new Date(value).toISOString() : null;
}

function normalizeName(value) {
  const name = String(value || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(name)) {
    throw repositoryValidationError("Service identity name must use lowercase letters, numbers, dots, underscores, or hyphens.");
  }
  return name;
}

function normalizeDescription(value) {
  if (value === undefined || value === null) return value === null ? null : undefined;
  const description = String(value).trim();
  if (description.length > 500) throw repositoryValidationError("Service identity description is too long.");
  return description || null;
}

function normalizeScopes(scopes = []) {
  if (!Array.isArray(scopes)) throw repositoryValidationError("Service identity scopes must be an array.");
  const unique = [...new Set(scopes.map((scope) => String(scope).trim()))];
  if (unique.some((scope) => !SERVICE_SCOPE_SET.has(scope))) throw repositoryValidationError("One or more service scopes are unknown.");
  return unique.sort();
}

function mapIdentity(row, scopes = []) {
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    description: row.description || null,
    isActive: Boolean(row.is_active),
    scopes: [...new Set(scopes)].sort(),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    createdByStaffUserId: row.created_by_staff_user_id || null,
    updatedByStaffUserId: row.updated_by_staff_user_id || null,
    disabledAt: isoOrNull(row.disabled_at),
    disabledByStaffUserId: row.disabled_by_staff_user_id || null,
  };
}

function mapCredential(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    serviceIdentityId: row.service_identity_id,
    tokenHash: row.token_hash,
    tokenPrefix: row.token_prefix,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: isoOrNull(row.expires_at),
    lastUsedAt: isoOrNull(row.last_used_at),
    revokedAt: isoOrNull(row.revoked_at),
    revokedByStaffUserId: row.revoked_by_staff_user_id || null,
    revocationReason: row.revocation_reason || null,
    expiredAt: isoOrNull(row.expired_at),
    rotatedFromCredentialId: row.rotated_from_credential_id || null,
    createdByStaffUserId: row.created_by_staff_user_id || null,
  };
}

async function scopesFor(executor, identityId) {
  const result = await executor.query(
    `SELECT scope_id
     FROM service_identity_scopes
     WHERE service_identity_id = $1
     ORDER BY scope_id`,
    [identityId],
  );
  return result.rows.map((row) => row.scope_id);
}

async function identityById(executor, id) {
  const result = await executor.query(`SELECT ${IDENTITY_COLUMNS} FROM service_identities WHERE id = $1`, [id]);
  return result.rows[0] ? mapIdentity(result.rows[0], await scopesFor(executor, id)) : undefined;
}

async function credentialById(executor, id) {
  const result = await executor.query(`SELECT ${CREDENTIAL_COLUMNS} FROM service_credentials WHERE id = $1`, [id]);
  return mapCredential(result.rows[0]);
}

async function insertCredential(database, {
  id = randomUUID(),
  serviceIdentityId,
  tokenHash,
  tokenPrefix,
  expiresAt = null,
  createdByStaffUserId = null,
  rotatedFromCredentialId = null,
}) {
  assertUuid(id, "service credential id");
  assertUuid(serviceIdentityId, "service identity id");
  optionalUuid(createdByStaffUserId, "created by staff user id");
  optionalUuid(rotatedFromCredentialId, "rotated credential id");
  if (!/^[0-9a-f]{64}$/.test(String(tokenHash || ""))) throw repositoryValidationError("Service credential hash must be a SHA-256 hex digest.");
  if (!/^ifix_agent_[A-Za-z0-9_-]{8,32}$/.test(String(tokenPrefix || ""))) throw repositoryValidationError("Service credential prefix is invalid.");
  const now = new Date().toISOString();
  const result = await database.query(
    `INSERT INTO service_credentials
       (id, service_identity_id, token_hash, token_prefix, status, created_at, expires_at, created_by_staff_user_id, rotated_from_credential_id)
     VALUES ($1, $2, $3, $4, 'active', $5, $6, $7, $8)
     RETURNING ${CREDENTIAL_COLUMNS}`,
    [id, serviceIdentityId, tokenHash, tokenPrefix, now, expiresAt, createdByStaffUserId || null, rotatedFromCredentialId || null],
  );
  return mapCredential(result.rows[0]);
}

export function createPostgresServiceIdentityRepository({ executor, pool, client } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for service identity writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(client) : withTransaction(pool, callback)));

  return Object.freeze({
    async list({ limit = 200, offset = 0, includeDisabled = true } = {}) {
      const boundedLimit = Number.isInteger(Number(limit)) ? Math.min(500, Math.max(1, Number(limit))) : 200;
      const boundedOffset = Number.isInteger(Number(offset)) ? Math.max(0, Number(offset)) : 0;
      return run("service identity listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${IDENTITY_COLUMNS}
           FROM service_identities
           ${includeDisabled ? "" : "WHERE is_active = TRUE"}
           ORDER BY name
           LIMIT $1 OFFSET $2`,
          [boundedLimit, boundedOffset],
        );
        return Promise.all(result.rows.map(async (row) => mapIdentity(row, await scopesFor(queryExecutor, row.id))));
      });
    },

    async findById(id) {
      assertUuid(id, "service identity id");
      return run("service identity lookup", () => identityById(queryExecutor, id));
    },

    async create({ id = randomUUID(), name, description, scopes = [], createdByStaffUserId = null } = {}) {
      assertUuid(id, "service identity id");
      const normalizedName = normalizeName(name);
      const normalizedDescription = normalizeDescription(description);
      const normalizedScopes = normalizeScopes(scopes);
      optionalUuid(createdByStaffUserId, "created by staff user id");
      return atomic("service identity creation", async (database) => {
        const now = new Date().toISOString();
        const created = await database.query(
          `INSERT INTO service_identities
             (id, name, description, is_active, created_at, updated_at, created_by_staff_user_id, updated_by_staff_user_id)
           VALUES ($1, $2, $3, TRUE, $4, $4, $5, $5)
           RETURNING ${IDENTITY_COLUMNS}`,
          [id, normalizedName, normalizedDescription === undefined ? null : normalizedDescription, now, createdByStaffUserId || null],
        );
        for (const scope of normalizedScopes) {
          await database.query(
            `INSERT INTO service_identity_scopes
               (service_identity_id, scope_id, created_at, assigned_by_staff_user_id)
             VALUES ($1, $2, $3, $4)`,
            [id, scope, now, createdByStaffUserId || null],
          );
        }
        return mapIdentity(created.rows[0], normalizedScopes);
      });
    },

    async update(id, { name, description, actorId = null } = {}) {
      assertUuid(id, "service identity id");
      const normalizedName = name === undefined ? null : normalizeName(name);
      const normalizedDescription = normalizeDescription(description);
      optionalUuid(actorId, "staff actor id");
      return run("service identity update", async () => {
        const result = await queryExecutor.query(
          `UPDATE service_identities
           SET name = COALESCE($2, name),
               description = CASE WHEN $3 = TRUE THEN $4 ELSE description END,
               updated_at = $5,
               updated_by_staff_user_id = COALESCE($6, updated_by_staff_user_id)
           WHERE id = $1
           RETURNING ${IDENTITY_COLUMNS}`,
          [id, normalizedName, description !== undefined, normalizedDescription === undefined ? null : normalizedDescription, new Date().toISOString(), actorId || null],
        );
        return result.rows[0] ? mapIdentity(result.rows[0], await scopesFor(queryExecutor, id)) : undefined;
      });
    },

    async setActive(id, isActive, { actorId = null, reason = "identity_disabled" } = {}) {
      assertUuid(id, "service identity id");
      optionalUuid(actorId, "staff actor id");
      return atomic("service identity status update", async (database) => {
        const locked = await database.query(`SELECT ${IDENTITY_COLUMNS} FROM service_identities WHERE id = $1 FOR UPDATE`, [id]);
        if (!locked.rows[0]) return undefined;
        const now = new Date().toISOString();
        const updated = await database.query(
          `UPDATE service_identities
           SET is_active = $2,
               updated_at = $3,
               updated_by_staff_user_id = COALESCE($5, updated_by_staff_user_id),
               disabled_at = CASE WHEN $2 = TRUE THEN NULL ELSE COALESCE(disabled_at, $3) END,
               disabled_by_staff_user_id = CASE WHEN $2 = TRUE THEN NULL ELSE COALESCE(disabled_by_staff_user_id, $4) END
           WHERE id = $1
           RETURNING ${IDENTITY_COLUMNS}`,
          [id, Boolean(isActive), now, actorId || null, actorId || null],
        );
        if (!isActive) {
          await database.query(
            `UPDATE service_credentials
             SET status = 'revoked', revoked_at = COALESCE(revoked_at, $2),
                 revoked_by_staff_user_id = COALESCE(revoked_by_staff_user_id, $3),
                 revocation_reason = COALESCE(revocation_reason, $4)
             WHERE service_identity_id = $1 AND status = 'active'`,
            [id, now, actorId || null, reason],
          );
        }
        return mapIdentity(updated.rows[0], await scopesFor(database, id));
      });
    },

    async addScope(id, scopeId, { actorId = null } = {}) {
      assertUuid(id, "service identity id");
      const scope = normalizeScopes([scopeId])[0];
      optionalUuid(actorId, "staff actor id");
      return atomic("service identity scope assignment", async (database) => {
        const identity = await database.query("SELECT id FROM service_identities WHERE id = $1 FOR UPDATE", [id]);
        if (!identity.rows[0]) return undefined;
        await database.query(
          `INSERT INTO service_identity_scopes (service_identity_id, scope_id, created_at, assigned_by_staff_user_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (service_identity_id, scope_id) DO NOTHING`,
          [id, scope, new Date().toISOString(), actorId || null],
        );
        await database.query(
          "UPDATE service_identities SET updated_at = $2, updated_by_staff_user_id = COALESCE($3, updated_by_staff_user_id) WHERE id = $1",
          [id, new Date().toISOString(), actorId || null],
        );
        return identityById(database, id);
      });
    },

    async removeScope(id, scopeId, { actorId = null } = {}) {
      assertUuid(id, "service identity id");
      const scope = normalizeScopes([scopeId])[0];
      optionalUuid(actorId, "staff actor id");
      return atomic("service identity scope removal", async (database) => {
        const identity = await database.query("SELECT id FROM service_identities WHERE id = $1 FOR UPDATE", [id]);
        if (!identity.rows[0]) return undefined;
        await database.query("DELETE FROM service_identity_scopes WHERE service_identity_id = $1 AND scope_id = $2", [id, scope]);
        await database.query(
          "UPDATE service_identities SET updated_at = $2, updated_by_staff_user_id = COALESCE($3, updated_by_staff_user_id) WHERE id = $1",
          [id, new Date().toISOString(), actorId || null],
        );
        return identityById(database, id);
      });
    },

    async createCredential({ serviceIdentityId, tokenHash, tokenPrefix, expiresAt = null, createdByStaffUserId = null, rotatedFromCredentialId = null } = {}) {
      assertUuid(serviceIdentityId, "service identity id");
      optionalUuid(createdByStaffUserId, "created by staff user id");
      optionalUuid(rotatedFromCredentialId, "rotated credential id");
      return atomic("service credential creation", async (database) => {
        const identity = await database.query("SELECT id, is_active FROM service_identities WHERE id = $1 FOR UPDATE", [serviceIdentityId]);
        if (!identity.rows[0]) return undefined;
        if (!identity.rows[0].is_active) throw repositoryValidationError("A disabled service identity cannot receive credentials.");
        return insertCredential(database, {
          serviceIdentityId,
          tokenHash,
          tokenPrefix,
          expiresAt,
          createdByStaffUserId,
          rotatedFromCredentialId,
        });
      });
    },

    async findActiveByTokenHash(tokenHash, now = new Date()) {
      return run("service credential authentication lookup", async () => {
        const result = await queryExecutor.query(
          `SELECT c.id AS credential_id,
                  c.service_identity_id AS credential_service_identity_id,
                  c.token_hash AS credential_token_hash,
                  c.token_prefix AS credential_token_prefix,
                  c.status AS credential_status,
                  c.created_at AS credential_created_at,
                  c.expires_at AS credential_expires_at,
                  c.last_used_at AS credential_last_used_at,
                  c.revoked_at AS credential_revoked_at,
                  c.revoked_by_staff_user_id AS credential_revoked_by_staff_user_id,
                  c.revocation_reason AS credential_revocation_reason,
                  c.expired_at AS credential_expired_at,
                  c.rotated_from_credential_id AS credential_rotated_from_credential_id,
                  c.created_by_staff_user_id AS credential_created_by_staff_user_id,
                  i.id AS identity_id,
                  i.name AS identity_name,
                  i.description AS identity_description,
                  i.is_active AS identity_is_active,
                  i.created_at AS identity_created_at,
                  i.updated_at AS identity_updated_at,
                  i.created_by_staff_user_id AS identity_created_by_staff_user_id,
                  i.updated_by_staff_user_id AS identity_updated_by_staff_user_id,
                  i.disabled_at AS identity_disabled_at,
                  i.disabled_by_staff_user_id AS identity_disabled_by_staff_user_id
           FROM service_credentials c
           JOIN service_identities i ON i.id = c.service_identity_id
           WHERE c.token_hash = $1
             AND c.status = 'active'
             AND i.is_active = TRUE
             AND (c.expires_at IS NULL OR c.expires_at > $2)`,
          [tokenHash, now.toISOString()],
        );
        const row = result.rows[0];
        if (!row) return undefined;
        const credential = mapCredential({
          id: row.credential_id,
          service_identity_id: row.credential_service_identity_id,
          token_hash: row.credential_token_hash,
          token_prefix: row.credential_token_prefix,
          status: row.credential_status,
          created_at: row.credential_created_at,
          expires_at: row.credential_expires_at,
          last_used_at: row.credential_last_used_at,
          revoked_at: row.credential_revoked_at,
          revoked_by_staff_user_id: row.credential_revoked_by_staff_user_id,
          revocation_reason: row.credential_revocation_reason,
          expired_at: row.credential_expired_at,
          rotated_from_credential_id: row.credential_rotated_from_credential_id,
          created_by_staff_user_id: row.credential_created_by_staff_user_id,
        });
        const identity = mapIdentity({
          id: row.identity_id,
          name: row.identity_name,
          description: row.identity_description,
          is_active: row.identity_is_active,
          created_at: row.identity_created_at,
          updated_at: row.identity_updated_at,
          created_by_staff_user_id: row.identity_created_by_staff_user_id,
          updated_by_staff_user_id: row.identity_updated_by_staff_user_id,
          disabled_at: row.identity_disabled_at,
          disabled_by_staff_user_id: row.identity_disabled_by_staff_user_id,
        }, await scopesFor(queryExecutor, row.credential_service_identity_id));
        return { credential, identity };
      });
    },

    async touchCredential(id, now = new Date()) {
      assertUuid(id, "service credential id");
      return run("service credential last-use update", async () => {
        await queryExecutor.query(
          "UPDATE service_credentials SET last_used_at = $2 WHERE id = $1 AND status = 'active'",
          [id, now.toISOString()],
        );
      });
    },

    async findCredentialById(id) {
      assertUuid(id, "service credential id");
      return run("service credential lookup", () => credentialById(queryExecutor, id));
    },

    async listCredentials(serviceIdentityId) {
      assertUuid(serviceIdentityId, "service identity id");
      return run("service credential listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${CREDENTIAL_COLUMNS}
           FROM service_credentials
           WHERE service_identity_id = $1
           ORDER BY created_at DESC`,
          [serviceIdentityId],
        );
        return result.rows.map(mapCredential);
      });
    },

    async revokeCredential(id, { actorId = null, reason = "administrative_revocation", serviceIdentityId = null } = {}) {
      assertUuid(id, "service credential id");
      optionalUuid(actorId, "staff actor id");
      optionalUuid(serviceIdentityId, "service identity id");
      const safeReason = String(reason || "administrative_revocation").trim().slice(0, 200) || "administrative_revocation";
      return atomic("service credential revocation", async (database) => {
        const locked = await database.query(
          `SELECT ${CREDENTIAL_COLUMNS}
           FROM service_credentials
           WHERE id = $1 AND ($2::uuid IS NULL OR service_identity_id = $2)
           FOR UPDATE`,
          [id, serviceIdentityId || null],
        );
        if (!locked.rows[0]) return undefined;
        if (locked.rows[0].status === "active") {
          const updated = await database.query(
            `UPDATE service_credentials
             SET status = 'revoked', revoked_at = $2, revoked_by_staff_user_id = $3, revocation_reason = $4
             WHERE id = $1
             RETURNING ${CREDENTIAL_COLUMNS}`,
            [id, new Date().toISOString(), actorId || null, safeReason],
          );
          return mapCredential(updated.rows[0]);
        }
        return mapCredential(locked.rows[0]);
      });
    },

    async rotateCredential(id, { tokenHash, tokenPrefix, expiresAt = null, actorId = null, serviceIdentityId = null } = {}) {
      assertUuid(id, "service credential id");
      optionalUuid(actorId, "staff actor id");
      optionalUuid(serviceIdentityId, "service identity id");
      return atomic("service credential rotation", async (database) => {
        const locked = await database.query(
          `SELECT ${CREDENTIAL_COLUMNS}
           FROM service_credentials
           WHERE id = $1 AND ($2::uuid IS NULL OR service_identity_id = $2)
           FOR UPDATE`,
          [id, serviceIdentityId || null],
        );
        if (!locked.rows[0]) return undefined;
        if (locked.rows[0].status !== "active") throw repositoryValidationError("Only an active service credential can be rotated.");
        const identity = await database.query("SELECT id, is_active FROM service_identities WHERE id = $1 FOR UPDATE", [locked.rows[0].service_identity_id]);
        if (!identity.rows[0]) throw repositoryNotFound("Service identity");
        if (!identity.rows[0].is_active) throw repositoryValidationError("A disabled service identity cannot be rotated.");
        const now = new Date().toISOString();
        const created = await insertCredential(database, {
          serviceIdentityId: locked.rows[0].service_identity_id,
          tokenHash,
          tokenPrefix,
          expiresAt,
          createdByStaffUserId: actorId,
          rotatedFromCredentialId: id,
        });
        const revoked = await database.query(
          `UPDATE service_credentials
           SET status = 'revoked', revoked_at = $2, revoked_by_staff_user_id = $3, revocation_reason = 'rotated'
           WHERE id = $1
           RETURNING ${CREDENTIAL_COLUMNS}`,
          [id, now, actorId || null],
        );
        return { credential: created, rotatedFrom: mapCredential(revoked.rows[0]) };
      });
    },

    async cleanupExpired({ now = new Date() } = {}) {
      return run("expired service credential cleanup", async () => {
        const result = await queryExecutor.query(
          `UPDATE service_credentials
           SET status = 'expired', expired_at = COALESCE(expired_at, $1)
           WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= $1`,
          [now.toISOString()],
        );
        return result.rowCount;
      });
    },
  });
}
