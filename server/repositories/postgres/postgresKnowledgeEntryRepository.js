import { randomUUID } from "node:crypto";
import { repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY_PATTERN = /^[a-z][a-z0-9._-]{0,119}$/;
const LOCALE_PATTERN = /^[a-z]{2}(?:-[A-Z][a-z]{2})?$/;
const CATEGORIES = new Set(["structured_policy", "approved_guidance", "faq"]);
const CONTENT_TYPES = new Set(["structured_policy", "approved_guidance", "faq"]);
const ENTRY_COLUMNS = [
  "id", "knowledge_key", "category", "content_type", "locale", "owner_staff_user_id",
  "lifecycle_status", "created_at", "updated_at", "archived_at", "archived_by_staff_user_id",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function assertUuid(value, field) {
  if (!UUID_PATTERN.test(String(value || ""))) throw repositoryValidationError(`${field} must be a UUID.`);
}

function normalizeKey(value) {
  const key = String(value || "").trim();
  if (!KEY_PATTERN.test(key) || ["__proto__", "constructor", "prototype"].includes(key)) {
    throw repositoryValidationError("Knowledge key is invalid.");
  }
  return key;
}

function normalizeLocale(value) {
  const locale = String(value || "").trim();
  if (!LOCALE_PATTERN.test(locale)) throw repositoryValidationError("Knowledge locale is invalid.");
  return locale;
}

function normalizeCategory(value, field) {
  const normalized = String(value || "").trim();
  if (!(field === "category" ? CATEGORIES : CONTENT_TYPES).has(normalized)) {
    throw repositoryValidationError(`Knowledge ${field} is invalid.`);
  }
  return normalized;
}

function isoOrNull(value) {
  return value ? new Date(value).toISOString() : null;
}

function mapEntry(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    knowledgeKey: row.knowledge_key,
    category: row.category,
    contentType: row.content_type,
    locale: row.locale,
    ownerStaffUserId: row.owner_staff_user_id,
    lifecycleStatus: row.lifecycle_status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    archivedAt: isoOrNull(row.archived_at),
  };
}

export function createPostgresKnowledgeEntryRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  return Object.freeze({
    async create({
      id = randomUUID(), knowledgeKey, category, contentType, locale, ownerStaffUserId,
    } = {}) {
      assertUuid(id, "knowledge entry id");
      assertUuid(ownerStaffUserId, "knowledge entry owner");
      const key = normalizeKey(knowledgeKey);
      const normalizedCategory = normalizeCategory(category, "category");
      const normalizedContentType = normalizeCategory(contentType, "content type");
      if (normalizedCategory !== normalizedContentType) throw repositoryValidationError("Knowledge category and content type must match.");
      const normalizedLocale = normalizeLocale(locale);
      return run("knowledge entry creation", async () => {
        const now = new Date().toISOString();
        const result = await executor.query(
          `INSERT INTO knowledge_entries
             (id, knowledge_key, category, content_type, locale, owner_staff_user_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
           RETURNING ${ENTRY_COLUMNS}`,
          [id, key, normalizedCategory, normalizedContentType, normalizedLocale, ownerStaffUserId, now],
        );
        return mapEntry(result.rows[0]);
      });
    },

    async findById(id, { forUpdate = false } = {}) {
      assertUuid(id, "knowledge entry id");
      return run("knowledge entry lookup", async () => {
        const result = await executor.query(
          `SELECT ${ENTRY_COLUMNS} FROM knowledge_entries WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
          [id],
        );
        return mapEntry(result.rows[0]);
      });
    },

    async findByKeyLocale(knowledgeKey, locale, { forUpdate = false } = {}) {
      const key = normalizeKey(knowledgeKey);
      const normalizedLocale = normalizeLocale(locale);
      return run("knowledge entry key lookup", async () => {
        const result = await executor.query(
          `SELECT ${ENTRY_COLUMNS}
           FROM knowledge_entries
           WHERE knowledge_key = $1 AND locale = $2${forUpdate ? " FOR UPDATE" : ""}`,
          [key, normalizedLocale],
        );
        return mapEntry(result.rows[0]);
      });
    },

    async findAnyByKey(knowledgeKey) {
      const key = normalizeKey(knowledgeKey);
      return run("knowledge entry key listing", async () => {
        const result = await executor.query(
          `SELECT ${ENTRY_COLUMNS}
           FROM knowledge_entries
           WHERE knowledge_key = $1
           ORDER BY locale ASC
           LIMIT 1`,
          [key],
        );
        return mapEntry(result.rows[0]);
      });
    },

    async list({ limit = 100, offset = 0, category, locale, includeArchived = false } = {}) {
      const boundedLimit = Number.isInteger(Number(limit)) ? Math.min(500, Math.max(1, Number(limit))) : 100;
      const boundedOffset = Number.isInteger(Number(offset)) ? Math.max(0, Number(offset)) : 0;
      const values = [];
      const predicates = [];
      if (!includeArchived) predicates.push("lifecycle_status = 'active'");
      if (category !== undefined) {
        values.push(normalizeCategory(category, "category"));
        predicates.push(`category = $${values.length}`);
      }
      if (locale !== undefined) {
        values.push(normalizeLocale(locale));
        predicates.push(`locale = $${values.length}`);
      }
      const where = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
      values.push(boundedLimit, boundedOffset);
      return run("knowledge entry listing", async () => {
        const result = await executor.query(
          `SELECT ${ENTRY_COLUMNS}, COUNT(*) OVER() AS total_count
           FROM knowledge_entries ${where}
           ORDER BY knowledge_key ASC, locale ASC
           LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values,
        );
        return {
          total: Number(result.rows[0]?.total_count || 0),
          items: result.rows.map(mapEntry),
        };
      });
    },

    async updateLifecycle(id, { status, archivedByStaffUserId, now = new Date() } = {}) {
      assertUuid(id, "knowledge entry id");
      if (!["active", "archived"].includes(status)) throw repositoryValidationError("Knowledge entry lifecycle status is invalid.");
      if (status === "archived") assertUuid(archivedByStaffUserId, "knowledge entry archive actor");
      return run("knowledge entry lifecycle update", async () => {
        const at = new Date(now).toISOString();
        const result = await executor.query(
          `UPDATE knowledge_entries
           SET lifecycle_status = $2::text,
               updated_at = $3::timestamptz,
               archived_at = CASE WHEN $2::text = 'archived' THEN $3::timestamptz ELSE NULL::timestamptz END,
               archived_by_staff_user_id = CASE WHEN $2::text = 'archived' THEN $4::uuid ELSE NULL::uuid END
           WHERE id = $1
           RETURNING ${ENTRY_COLUMNS}`,
          [id, status, at, archivedByStaffUserId || null],
        );
        return mapEntry(result.rows[0]);
      });
    },
  });
}
