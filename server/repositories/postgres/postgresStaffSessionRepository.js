import { createHash, randomBytes, randomUUID } from "node:crypto";
import { withRepositoryErrors } from "../repositoryErrors.js";

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

export function hashSessionToken(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

export function createSessionToken() {
  return randomBytes(32).toString("base64url");
}

function mapSession(row) {
  return row ? {
    id: row.id,
    staffUserId: row.staff_user_id,
    createdAt: new Date(row.created_at).toISOString(),
    lastSeenAt: new Date(row.last_seen_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
  } : undefined;
}

export function createPostgresStaffSessionRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  return Object.freeze({
    async create({ staffUserId, tokenHash, expiresAt, userAgentHash = null, ipPrefixHash = null }) {
      return run("staff session creation", async () => {
        const now = new Date().toISOString();
        const result = await executor.query(
          `INSERT INTO staff_sessions
             (id, staff_user_id, token_hash, created_at, last_seen_at, expires_at, user_agent_hash, ip_prefix_hash)
           VALUES ($1, $2, $3, $4, $4, $5, $6, $7)
           RETURNING id, staff_user_id, created_at, last_seen_at, expires_at, revoked_at`,
          [randomUUID(), staffUserId, tokenHash, now, expiresAt, userAgentHash, ipPrefixHash],
        );
        return mapSession(result.rows[0]);
      });
    },

    async findActiveByTokenHash(tokenHash, now = new Date()) {
      return run("staff session lookup", async () => {
        const result = await executor.query(
          `SELECT id, staff_user_id, created_at, last_seen_at, expires_at, revoked_at
           FROM staff_sessions
           WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2`,
          [tokenHash, now.toISOString()],
        );
        return mapSession(result.rows[0]);
      });
    },

    async touch(id, now = new Date()) {
      return run("staff session touch", async () => {
        await executor.query("UPDATE staff_sessions SET last_seen_at = $2 WHERE id = $1 AND revoked_at IS NULL AND expires_at > $2", [id, now.toISOString()]);
      });
    },

    async revokeByTokenHash(tokenHash, reason = "logout") {
      return run("staff session revocation", async () => {
        const result = await executor.query(
          `UPDATE staff_sessions SET revoked_at = COALESCE(revoked_at, $2), revocation_reason = COALESCE(revocation_reason, $3)
           WHERE token_hash = $1 AND revoked_at IS NULL RETURNING id`,
          [tokenHash, new Date().toISOString(), reason],
        );
        return result.rowCount > 0;
      });
    },

    async revokeAllForUser(staffUserId, { exceptSessionId, reason = "admin_revocation" } = {}) {
      return run("staff session bulk revocation", async () => {
        const result = await executor.query(
          `UPDATE staff_sessions
           SET revoked_at = COALESCE(revoked_at, $2), revocation_reason = COALESCE(revocation_reason, $3)
           WHERE staff_user_id = $1 AND revoked_at IS NULL ${exceptSessionId ? "AND id <> $4" : ""}`,
          exceptSessionId
            ? [staffUserId, new Date().toISOString(), reason, exceptSessionId]
            : [staffUserId, new Date().toISOString(), reason],
        );
        return result.rowCount;
      });
    },

    async cleanup({ now = new Date() } = {}) {
      return run("expired staff session cleanup", async () => {
        const result = await executor.query(
          "DELETE FROM staff_sessions WHERE expires_at <= $1 OR revoked_at <= $1",
          [now.toISOString()],
        );
        return result.rowCount;
      });
    },
  });
}
