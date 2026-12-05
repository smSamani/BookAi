import { randomUUID } from "node:crypto";
import { repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
const STATUS_SET = new Set(["draft", "in_review", "approved", "published", "rejected", "archived"]);
const VERSION_COLUMNS = [
  "id", "knowledge_entry_id", "version_number", "content_json", "content_hash", "status",
  "created_by_staff_user_id", "reviewed_by_staff_user_id", "approved_by_staff_user_id",
  "published_by_staff_user_id", "archived_by_staff_user_id", "rejection_reason", "internal_review_note",
  "effective_at", "expires_at", "supersedes_version_id", "created_at", "updated_at",
  "submitted_for_review_at", "reviewed_at", "approved_at", "published_at", "archived_at",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function assertUuid(value, field, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (!UUID_PATTERN.test(String(value || ""))) throw repositoryValidationError(`${field} must be a UUID.`);
  return value;
}

function iso(value, field) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw repositoryValidationError(`${field} must be a valid timestamp.`);
  return date.toISOString();
}

function nullableIso(value, field) {
  return value === undefined || value === null || value === "" ? null : iso(value, field);
}

function status(value) {
  const normalized = String(value || "").trim();
  if (!STATUS_SET.has(normalized)) throw repositoryValidationError("Knowledge version status is invalid.");
  return normalized;
}

function mapVersion(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    entryId: row.knowledge_entry_id,
    versionNumber: Number(row.version_number),
    content: row.content_json,
    contentHash: row.content_hash,
    status: row.status,
    createdByStaffUserId: row.created_by_staff_user_id,
    reviewedByStaffUserId: row.reviewed_by_staff_user_id || null,
    approvedByStaffUserId: row.approved_by_staff_user_id || null,
    publishedByStaffUserId: row.published_by_staff_user_id || null,
    archivedByStaffUserId: row.archived_by_staff_user_id || null,
    rejectionReason: row.rejection_reason || null,
    internalReviewNote: row.internal_review_note || null,
    effectiveAt: new Date(row.effective_at).toISOString(),
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    supersedesVersionId: row.supersedes_version_id || null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    submittedForReviewAt: row.submitted_for_review_at ? new Date(row.submitted_for_review_at).toISOString() : null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
  };
}

export function createPostgresKnowledgeVersionRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  return Object.freeze({
    async create({
      id = randomUUID(), entryId, versionNumber, content, contentHash, createdByStaffUserId,
      effectiveAt = new Date(), expiresAt = null, supersedesVersionId = null, internalReviewNote = null,
    } = {}) {
      assertUuid(id, "knowledge version id");
      assertUuid(entryId, "knowledge entry id");
      assertUuid(createdByStaffUserId, "knowledge version creator");
      assertUuid(supersedesVersionId, "superseded knowledge version id", { optional: true });
      if (!Number.isInteger(Number(versionNumber)) || Number(versionNumber) < 1) throw repositoryValidationError("Knowledge version number is invalid.");
      if (!content || typeof content !== "object" || Array.isArray(content)) throw repositoryValidationError("Knowledge version content must be an object.");
      if (!HASH_PATTERN.test(String(contentHash || ""))) throw repositoryValidationError("Knowledge content hash is invalid.");
      const effective = iso(effectiveAt, "knowledge effective_at");
      const expires = nullableIso(expiresAt, "knowledge expires_at");
      if (expires && new Date(expires) <= new Date(effective)) throw repositoryValidationError("Knowledge expiry must be after its effective time.");
      if (internalReviewNote !== null && internalReviewNote !== undefined && String(internalReviewNote).length > 2_000) {
        throw repositoryValidationError("Knowledge review note is too long.");
      }
      return run("knowledge version creation", async () => {
        const now = new Date().toISOString();
        const result = await executor.query(
          `INSERT INTO knowledge_versions
             (id, knowledge_entry_id, version_number, content_json, content_hash, status,
              created_by_staff_user_id, internal_review_note, effective_at, expires_at,
              supersedes_version_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, $5, 'draft', $6, $7, $8, $9, $10, $11, $11)
           RETURNING ${VERSION_COLUMNS}`,
          [id, entryId, Number(versionNumber), JSON.stringify(content), contentHash, createdByStaffUserId,
            internalReviewNote || null, effective, expires, supersedesVersionId || null, now],
        );
        return mapVersion(result.rows[0]);
      });
    },

    async findById(id, { forUpdate = false } = {}) {
      assertUuid(id, "knowledge version id");
      return run("knowledge version lookup", async () => {
        const result = await executor.query(
          `SELECT ${VERSION_COLUMNS} FROM knowledge_versions WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
          [id],
        );
        return mapVersion(result.rows[0]);
      });
    },

    async listForEntry(entryId) {
      assertUuid(entryId, "knowledge entry id");
      return run("knowledge version history listing", async () => {
        const result = await executor.query(
          `SELECT ${VERSION_COLUMNS}
           FROM knowledge_versions
           WHERE knowledge_entry_id = $1
           ORDER BY version_number DESC`,
          [entryId],
        );
        return result.rows.map(mapVersion);
      });
    },

    async updateDraft(id, {
      content, contentHash, effectiveAt, expiresAt, internalReviewNote,
      now = new Date(),
    } = {}) {
      assertUuid(id, "knowledge version id");
      if (!content || typeof content !== "object" || Array.isArray(content)) throw repositoryValidationError("Knowledge version content must be an object.");
      if (!HASH_PATTERN.test(String(contentHash || ""))) throw repositoryValidationError("Knowledge content hash is invalid.");
      const effective = iso(effectiveAt, "knowledge effective_at");
      const expires = nullableIso(expiresAt, "knowledge expires_at");
      if (expires && new Date(expires) <= new Date(effective)) throw repositoryValidationError("Knowledge expiry must be after its effective time.");
      if (internalReviewNote !== null && internalReviewNote !== undefined && String(internalReviewNote).length > 2_000) {
        throw repositoryValidationError("Knowledge review note is too long.");
      }
      return run("knowledge draft update", async () => {
        const result = await executor.query(
          `UPDATE knowledge_versions
           SET content_json = $2::jsonb,
               content_hash = $3,
               effective_at = $4,
               expires_at = $5,
               internal_review_note = $6,
               updated_at = $7
           WHERE id = $1 AND status = 'draft'
           RETURNING ${VERSION_COLUMNS}`,
          [id, JSON.stringify(content), contentHash, effective, expires, internalReviewNote || null, iso(now, "knowledge update time")],
        );
        return mapVersion(result.rows[0]);
      });
    },

    async transition(id, {
      nextStatus, actorId, now = new Date(), rejectionReason = null, internalReviewNote,
    } = {}) {
      assertUuid(id, "knowledge version id");
      assertUuid(actorId, "knowledge transition actor");
      const next = status(nextStatus);
      const at = iso(now, "knowledge transition time");
      if (next === "rejected" && !String(rejectionReason || "").trim()) throw repositoryValidationError("A rejection reason is required.");
      if (rejectionReason !== null && rejectionReason !== undefined && String(rejectionReason).length > 2_000) throw repositoryValidationError("Knowledge rejection reason is too long.");
      if (internalReviewNote !== undefined && internalReviewNote !== null && String(internalReviewNote).length > 2_000) throw repositoryValidationError("Knowledge review note is too long.");
      return run("knowledge version lifecycle transition", async () => {
        const result = await executor.query(
          `UPDATE knowledge_versions
           SET status = $2,
               reviewed_by_staff_user_id = CASE WHEN $2 IN ('approved', 'rejected') THEN $3::uuid ELSE reviewed_by_staff_user_id END,
               approved_by_staff_user_id = CASE WHEN $2 = 'approved' THEN $3::uuid ELSE approved_by_staff_user_id END,
               published_by_staff_user_id = CASE WHEN $2 = 'published' THEN $3::uuid ELSE published_by_staff_user_id END,
               archived_by_staff_user_id = CASE WHEN $2 = 'archived' THEN $3::uuid ELSE archived_by_staff_user_id END,
               rejection_reason = CASE WHEN $2 = 'rejected' THEN $4 ELSE NULL END,
               internal_review_note = COALESCE($5, internal_review_note),
               submitted_for_review_at = CASE WHEN $2 = 'in_review' THEN $6 ELSE submitted_for_review_at END,
               reviewed_at = CASE WHEN $2 IN ('approved', 'rejected') THEN $6 ELSE reviewed_at END,
               approved_at = CASE WHEN $2 = 'approved' THEN $6 ELSE approved_at END,
               published_at = CASE WHEN $2 = 'published' THEN $6 ELSE published_at END,
               archived_at = CASE WHEN $2 = 'archived' THEN $6 ELSE archived_at END,
               updated_at = $6
           WHERE id = $1
           RETURNING ${VERSION_COLUMNS}`,
          [id, next, actorId, rejectionReason || null, internalReviewNote === undefined ? null : internalReviewNote, at],
        );
        return mapVersion(result.rows[0]);
      });
    },

    async findEligiblePublished(entryId, { now = new Date() } = {}) {
      assertUuid(entryId, "knowledge entry id");
      const at = iso(now, "knowledge lookup time");
      return run("approved knowledge lookup", async () => {
        const result = await executor.query(
          `SELECT ${VERSION_COLUMNS}
           FROM knowledge_versions
           WHERE knowledge_entry_id = $1
             AND status = 'published'
             AND effective_at <= $2::timestamptz
             AND (expires_at IS NULL OR expires_at > $2::timestamptz)
           ORDER BY effective_at DESC, version_number DESC
           LIMIT 1`,
          [entryId, at],
        );
        return mapVersion(result.rows[0]);
      });
    },
  });
}
