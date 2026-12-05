import { randomUUID } from "node:crypto";
import { repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AUDIT_ACTOR_TYPES = new Set(["customer", "staff", "agent", "service", "system"]);
const SAFE_NAME = /^[a-z][a-z0-9_.-]{0,119}$/;
const EVENT_COLUMNS = [
  "id", "actor_type", "actor_id", "action", "resource_type", "resource_id",
  "before_summary_json", "after_summary_json", "request_id", "created_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function uuid(value, field, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (!UUID_PATTERN.test(String(value || ""))) throw repositoryValidationError(`${field} must be a UUID.`);
  return value;
}

function safeName(value, field) {
  const normalized = String(value || "").trim();
  if (!SAFE_NAME.test(normalized)) throw repositoryValidationError(`${field} is invalid.`);
  return normalized;
}

function summary(value, field) {
  const candidate = value === undefined || value === null ? {} : value;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw repositoryValidationError(`${field} must be an object.`);
  if (JSON.stringify(candidate).length > 10_000) throw repositoryValidationError(`${field} is too large.`);
  return candidate;
}

function mapEvent(row) {
  return {
    id: row.id,
    actorType: row.actor_type,
    actorId: row.actor_id || null,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    beforeSummary: row.before_summary_json,
    afterSummary: row.after_summary_json,
    requestId: row.request_id || null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function createPostgresAuditEventRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  return Object.freeze({
    async create({
      id = randomUUID(), actorType = "system", actorId = null, action, resourceType, resourceId,
      beforeSummary = {}, afterSummary = {}, requestId = null, createdAt = new Date(),
    } = {}) {
      uuid(id, "audit event id");
      if (!AUDIT_ACTOR_TYPES.has(actorType)) throw repositoryValidationError("Audit actor type is invalid.");
      uuid(actorId, "audit actor id", { optional: true });
      uuid(resourceId, "audit resource id");
      const normalizedAction = safeName(action, "audit action");
      const normalizedResourceType = safeName(resourceType, "audit resource type");
      const normalizedRequestId = requestId === null || requestId === undefined || requestId === "" ? null : String(requestId).trim();
      if (normalizedRequestId && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(normalizedRequestId)) throw repositoryValidationError("Audit request id is invalid.");
      return run("audit event creation", async () => {
        const result = await executor.query(
          `INSERT INTO audit_events
             (id, actor_type, actor_id, action, resource_type, resource_id,
              before_summary_json, after_summary_json, request_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
           RETURNING ${EVENT_COLUMNS}`,
          [id, actorType, actorId || null, normalizedAction, normalizedResourceType, resourceId,
            JSON.stringify(summary(beforeSummary, "before summary")), JSON.stringify(summary(afterSummary, "after summary")),
            normalizedRequestId, new Date(createdAt).toISOString()],
        );
        return mapEvent(result.rows[0]);
      });
    },

    async listForResource(resourceType, resourceId, { limit = 100 } = {}) {
      const normalizedResourceType = safeName(resourceType, "audit resource type");
      uuid(resourceId, "audit resource id");
      const boundedLimit = Number.isInteger(Number(limit)) ? Math.min(500, Math.max(1, Number(limit))) : 100;
      return run("audit event listing", async () => {
        const result = await executor.query(
          `SELECT ${EVENT_COLUMNS}
           FROM audit_events
           WHERE resource_type = $1 AND resource_id = $2
           ORDER BY created_at ASC, id ASC
           LIMIT $3`,
          [normalizedResourceType, resourceId, boundedLimit],
        );
        return result.rows.map(mapEvent);
      });
    },
  });
}
