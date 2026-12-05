import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  repositoryConflict,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_IDS = new Set(["admin", "technician", "support", "ai_operations_viewer", "ai_operations_operator"]);
const ADMIN_MUTATION_LOCK = 9_184_736_451;
const USER_COLUMNS = [
  "id", "login_identity", "email", "display_name", "password_hash", "is_active",
  "failed_login_count", "locked_until", "password_changed_at", "created_at", "updated_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function assertUuid(value, field) {
  if (!UUID_PATTERN.test(String(value || ""))) throw repositoryValidationError(`${field} must be a UUID.`);
}

function mapUser(row, roles = []) {
  if (!row) return undefined;
  return {
    id: row.id,
    loginIdentity: row.login_identity,
    email: row.email || row.login_identity,
    displayName: row.display_name,
    passwordHash: row.password_hash || null,
    isActive: row.is_active,
    failedLoginCount: Number(row.failed_login_count || 0),
    lockedUntil: row.locked_until ? new Date(row.locked_until).toISOString() : null,
    passwordChangedAt: row.password_changed_at ? new Date(row.password_changed_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    roles: [...roles].sort(),
  };
}

async function rolesFor(executor, userId) {
  const result = await executor.query(
    `SELECT r.name
     FROM staff_user_roles sur
     JOIN roles r ON r.id = sur.role_id
     WHERE sur.staff_user_id = $1 AND r.is_active = TRUE
     ORDER BY r.name`,
    [userId],
  );
  return result.rows.map((row) => row.name);
}

async function userById(executor, id) {
  const result = await executor.query(`SELECT ${USER_COLUMNS} FROM staff_users WHERE id = $1`, [id]);
  return result.rows[0] ? mapUser(result.rows[0], await rolesFor(executor, id)) : undefined;
}

async function validateRoles(executor, roles = []) {
  if (!Array.isArray(roles) || roles.length === 0) throw repositoryValidationError("At least one staff role is required.");
  const unique = [...new Set(roles.map((role) => String(role)))];
  if (unique.some((role) => !ROLE_IDS.has(role))) throw repositoryValidationError("One or more staff roles are unknown.");
  const result = await executor.query("SELECT name FROM roles WHERE name = ANY($1::text[]) AND is_active = TRUE", [unique]);
  if (result.rows.length !== unique.length) throw repositoryValidationError("One or more staff roles are unavailable.");
  return unique;
}

export function canonicalStaffEmail(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized || normalized.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw repositoryValidationError("A valid staff email is required.");
  }
  return normalized;
}

export function createPostgresStaffUserRepository({ executor, pool, client } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for staff writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(client) : withTransaction(pool, callback)));

  return Object.freeze({
    async listRoles() {
      return run("staff role listing", async () => {
        const result = await queryExecutor.query(
          "SELECT id, name, description, is_active, created_at, updated_at FROM roles WHERE is_active = TRUE ORDER BY name",
        );
        return result.rows.map((row) => ({
          id: row.id,
          name: row.name,
          description: row.description || "",
          isActive: row.is_active,
          createdAt: new Date(row.created_at).toISOString(),
          updatedAt: new Date(row.updated_at).toISOString(),
        }));
      });
    },

    async findById(id) {
      assertUuid(id, "staff user id");
      return run("staff user lookup", () => userById(queryExecutor, id));
    },

    async findByLoginIdentity(loginIdentity) {
      const identity = canonicalStaffEmail(loginIdentity);
      return run("staff identity lookup", async () => {
        const result = await queryExecutor.query(`SELECT ${USER_COLUMNS} FROM staff_users WHERE lower(btrim(login_identity)) = $1`, [identity]);
        return result.rows[0] ? mapUser(result.rows[0], await rolesFor(queryExecutor, result.rows[0].id)) : undefined;
      });
    },

    async list({ limit = 200, offset = 0 } = {}) {
      const boundedLimit = Number.isInteger(Number(limit)) ? Math.min(500, Math.max(1, Number(limit))) : 200;
      const boundedOffset = Number.isInteger(Number(offset)) ? Math.max(0, Number(offset)) : 0;
      return run("staff user listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${USER_COLUMNS} FROM staff_users ORDER BY login_identity LIMIT $1 OFFSET $2`,
          [boundedLimit, boundedOffset],
        );
        return Promise.all(result.rows.map(async (row) => mapUser(row, await rolesFor(queryExecutor, row.id))));
      });
    },

    async create({ id = randomUUID(), email, displayName, passwordHash, roleIds }) {
      const identity = canonicalStaffEmail(email);
      if (typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 200) {
        throw repositoryValidationError("Display name must be between 1 and 200 characters.");
      }
      if (typeof passwordHash !== "string" || !passwordHash) throw repositoryValidationError("A password hash is required.");
      assertUuid(id, "staff user id");
      return atomic("staff user creation", async (database) => {
        const roles = await validateRoles(database, roleIds);
        const now = new Date().toISOString();
        const created = await database.query(
          `INSERT INTO staff_users
             (id, login_identity, email, display_name, password_hash, is_active, password_changed_at, created_at, updated_at)
           VALUES ($1, $2, $2, $3, $4, TRUE, $5, $5, $5)
           RETURNING ${USER_COLUMNS}`,
          [id, identity, displayName.trim(), passwordHash, now],
        );
        for (const role of roles) {
          await database.query(
            `INSERT INTO staff_user_roles (staff_user_id, role_id)
             SELECT $1, id FROM roles WHERE name = $2 AND is_active = TRUE
             ON CONFLICT (staff_user_id, role_id) DO NOTHING`,
            [id, role],
          );
        }
        return mapUser(created.rows[0], roles);
      });
    },

    async updateProfile(id, { email, displayName } = {}) {
      assertUuid(id, "staff user id");
      const identity = email === undefined ? undefined : canonicalStaffEmail(email);
      if (displayName !== undefined && (typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 200)) {
        throw repositoryValidationError("Display name must be between 1 and 200 characters.");
      }
      return run("staff user update", async () => {
        const result = await queryExecutor.query(
          `UPDATE staff_users
           SET login_identity = COALESCE($2, login_identity),
               email = COALESCE($2, email),
               display_name = COALESCE($3, display_name),
               updated_at = $4
           WHERE id = $1
           RETURNING ${USER_COLUMNS}`,
          [id, identity || null, displayName === undefined ? null : displayName.trim(), new Date().toISOString()],
        );
        if (!result.rows[0]) return undefined;
        return mapUser(result.rows[0], await rolesFor(queryExecutor, id));
      });
    },

    async setActive(id, isActive) {
      assertUuid(id, "staff user id");
      return atomic("staff account status update", async (database) => {
        await database.query("SELECT pg_advisory_xact_lock($1::bigint)", [ADMIN_MUTATION_LOCK]);
        const locked = await database.query(`SELECT id, is_active FROM staff_users WHERE id = $1 FOR UPDATE`, [id]);
        if (!locked.rows[0]) return undefined;
        if (!isActive && locked.rows[0].is_active) {
          const admin = await database.query(
            `SELECT EXISTS (
               SELECT 1 FROM staff_user_roles sur
               JOIN roles r ON r.id = sur.role_id
               WHERE sur.staff_user_id = $1 AND r.name = 'admin' AND r.is_active = TRUE
             ) AS is_admin`,
            [id],
          );
          if (admin.rows[0].is_admin) {
            const admins = await database.query(
              `SELECT su.id
               FROM staff_user_roles sur
               JOIN roles r ON r.id = sur.role_id
               JOIN staff_users su ON su.id = sur.staff_user_id
               WHERE su.is_active = TRUE AND r.name = 'admin' AND r.is_active = TRUE
               ORDER BY su.id
               FOR UPDATE`,
            );
            if (admins.rows.length <= 1) throw repositoryConflict("The final active admin cannot be disabled.", { details: { staffCode: "final_admin_protection" } });
          }
        }
        const updated = await database.query(
          `UPDATE staff_users SET is_active = $2, updated_at = $3 WHERE id = $1 RETURNING ${USER_COLUMNS}`,
          [id, Boolean(isActive), new Date().toISOString()],
        );
        if (!isActive) await database.query("UPDATE staff_sessions SET revoked_at = COALESCE(revoked_at, $2), revocation_reason = COALESCE(revocation_reason, $3) WHERE staff_user_id = $1", [id, new Date().toISOString(), "account_disabled"]);
        return mapUser(updated.rows[0], await rolesFor(database, id));
      });
    },

    async assignRole(id, roleId) {
      assertUuid(id, "staff user id");
      const role = String(roleId || "");
      if (!ROLE_IDS.has(role)) throw repositoryValidationError("Unknown staff role.");
      return atomic("staff role assignment", async (database) => {
        const locked = await database.query("SELECT id FROM staff_users WHERE id = $1 FOR UPDATE", [id]);
        if (!locked.rows[0]) return undefined;
        const roleRow = await database.query("SELECT id FROM roles WHERE name = $1 AND is_active = TRUE", [role]);
        if (!roleRow.rows[0]) throw repositoryValidationError("Unknown staff role.");
        await database.query("INSERT INTO staff_user_roles (staff_user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, roleRow.rows[0].id]);
        return userById(database, id);
      });
    },

    async removeRole(id, roleId) {
      assertUuid(id, "staff user id");
      const role = String(roleId || "");
      if (!ROLE_IDS.has(role)) throw repositoryValidationError("Unknown staff role.");
      return atomic("staff role removal", async (database) => {
        await database.query("SELECT pg_advisory_xact_lock($1::bigint)", [ADMIN_MUTATION_LOCK]);
        const locked = await database.query("SELECT id, is_active FROM staff_users WHERE id = $1 FOR UPDATE", [id]);
        if (!locked.rows[0]) return undefined;
        if (role === "admin" && locked.rows[0].is_active) {
          const admins = await database.query(
            `SELECT su.id
             FROM staff_user_roles sur
             JOIN roles r ON r.id = sur.role_id
             JOIN staff_users su ON su.id = sur.staff_user_id
             WHERE su.is_active = TRUE AND r.name = 'admin' AND r.is_active = TRUE
             ORDER BY su.id
             FOR UPDATE`,
          );
          const assigned = await database.query(
            `SELECT 1 FROM staff_user_roles sur JOIN roles r ON r.id = sur.role_id WHERE sur.staff_user_id = $1 AND r.name = 'admin'`,
            [id],
          );
          if (assigned.rows[0] && admins.rows.length <= 1) throw repositoryConflict("The final active admin cannot lose the admin role.", { details: { staffCode: "final_admin_protection" } });
        }
        const roleCount = await database.query("SELECT count(*)::integer AS count FROM staff_user_roles WHERE staff_user_id = $1", [id]);
        if (Number(roleCount.rows[0].count) <= 1) throw repositoryValidationError("A staff user must retain at least one role.");
        await database.query(
          `DELETE FROM staff_user_roles sur USING roles r WHERE sur.staff_user_id = $1 AND sur.role_id = r.id AND r.name = $2`,
          [id, role],
        );
        return userById(database, id);
      });
    },

    async recordLoginFailure(id, { now = new Date(), threshold = 5, lockoutMs = 15 * 60 * 1000 } = {}) {
      assertUuid(id, "staff user id");
      return atomic("staff login failure update", async (database) => {
        const locked = await database.query(`SELECT failed_login_count, locked_until FROM staff_users WHERE id = $1 FOR UPDATE`, [id]);
        if (!locked.rows[0]) return { locked: false, failedLoginCount: 0 };
        const currentLock = locked.rows[0].locked_until ? new Date(locked.rows[0].locked_until) : null;
        if (currentLock && currentLock > now) return { locked: true, failedLoginCount: Number(locked.rows[0].failed_login_count || 0), lockedUntil: currentLock.toISOString() };
        const failedLoginCount = Number(locked.rows[0].failed_login_count || 0) + 1;
        const lockUntil = failedLoginCount >= threshold ? new Date(now.getTime() + lockoutMs) : null;
        await database.query(
          `UPDATE staff_users SET failed_login_count = $2, locked_until = $3, updated_at = $4 WHERE id = $1`,
          [id, failedLoginCount, lockUntil?.toISOString() || null, now.toISOString()],
        );
        return { locked: Boolean(lockUntil), failedLoginCount, lockedUntil: lockUntil?.toISOString() || null };
      });
    },

    async clearLoginFailures(id) {
      assertUuid(id, "staff user id");
      return run("staff login failure reset", async () => {
        await queryExecutor.query("UPDATE staff_users SET failed_login_count = 0, locked_until = NULL, updated_at = $2 WHERE id = $1", [id, new Date().toISOString()]);
      });
    },

    async setPassword(id, passwordHash) {
      assertUuid(id, "staff user id");
      if (!passwordHash) throw repositoryValidationError("A password hash is required.");
      return atomic("staff password update", async (database) => {
        const result = await database.query(
          `UPDATE staff_users SET password_hash = $2, password_changed_at = $3, updated_at = $3 WHERE id = $1 RETURNING ${USER_COLUMNS}`,
          [id, passwordHash, new Date().toISOString()],
        );
        if (!result.rows[0]) return undefined;
        await database.query("UPDATE staff_sessions SET revoked_at = COALESCE(revoked_at, $2), revocation_reason = COALESCE(revocation_reason, $3) WHERE staff_user_id = $1", [id, new Date().toISOString(), "password_changed"]);
        return mapUser(result.rows[0], await rolesFor(database, id));
      });
    },
  });
}
