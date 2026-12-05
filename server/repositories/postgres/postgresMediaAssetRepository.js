import { randomUUID } from "node:crypto";
import { withRepositoryErrors, repositoryNotFound, repositoryValidationError } from "../repositoryErrors.js";
import { withTransaction } from "../../db/transaction.js";
import { mediaAssetRowToDomain } from "./mappers/mediaMapper.js";

const COLUMNS = "id, message_id, content_type, declared_mime_type, detected_mime_type, size_bytes, duration_ms, width, height, pixel_count, content_hash, storage_provider, storage_reference, processing_status, quarantine_code, retention_class, policy_version, created_at, updated_at, expires_at, stored_at, deleted_at";

function uuid(value, field) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

function text(value, field, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw repositoryValidationError(`${field} is invalid.`);
  return value.trim();
}

function at(value, field, fallback = new Date()) {
  const date = value === undefined ? fallback : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`${field} is invalid.`);
  return date.toISOString();
}

export function createPostgresMediaAssetRepository({ executor, pool, client } = {}) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL executor is required.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor);
  async function selectById(id, queryExecutor = executor, { forUpdate = false } = {}) {
    const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM media_assets WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`, [id]);
    return result.rows[0] ? mediaAssetRowToDomain(result.rows[0]) : undefined;
  }
  return Object.freeze({
    async createOrGetForMessage(input = {}) {
      const messageId = uuid(input.messageId, "messageId");
      const id = uuid(input.id || randomUUID(), "assetId");
      const contentType = text(input.contentType, "contentType", 32);
      const policyVersion = text(input.policyVersion || "media-policy-v1", "policyVersion", 64);
      const createdAt = at(input.createdAt, "createdAt");
      const expiresAt = at(input.expiresAt, "expiresAt", new Date(new Date(createdAt).getTime() + 30 * 24 * 60 * 60 * 1_000));
      return run("media asset creation", async () => {
        const result = await executor.query(
          `INSERT INTO media_assets (id, message_id, content_type, declared_mime_type, storage_provider, processing_status, retention_class, policy_version, created_at, updated_at, expires_at)
           VALUES ($1, $2, $3, $4, 'none', 'pending', $5, $6, $7, $7, $8)
           ON CONFLICT (message_id) DO NOTHING RETURNING ${COLUMNS}`,
          [id, messageId, contentType, input.declaredMimeType || null, input.retentionClass || "customer_media", policyVersion, createdAt, expiresAt],
        );
        if (result.rows[0]) return { created: true, asset: mediaAssetRowToDomain(result.rows[0]) };
        const existing = await executor.query(`SELECT ${COLUMNS} FROM media_assets WHERE message_id = $1`, [messageId]);
        if (!existing.rows[0]) throw repositoryNotFound("Media asset");
        return { created: false, asset: mediaAssetRowToDomain(existing.rows[0]) };
      });
    },
    async getById(id, options = {}) {
      const normalized = uuid(id, "assetId");
      return run("media asset lookup", () => selectById(normalized, executor, options));
    },
    async getByMessageId(messageId) {
      const normalized = uuid(messageId, "messageId");
      return run("media asset message lookup", async () => {
        const result = await executor.query(`SELECT ${COLUMNS} FROM media_assets WHERE message_id = $1`, [normalized]);
        return result.rows[0] ? mediaAssetRowToDomain(result.rows[0]) : undefined;
      });
    },
    async updateValidation(id, input = {}, queryExecutor = executor) {
      const normalized = uuid(id, "assetId");
      const now = at(input.updatedAt, "updatedAt");
      const status = text(input.processingStatus, "processingStatus", 32);
      return run("media asset validation update", async () => {
        const result = await queryExecutor.query(
          `UPDATE media_assets SET declared_mime_type = COALESCE($2, declared_mime_type), detected_mime_type = COALESCE($3, detected_mime_type),
             size_bytes = COALESCE($4, size_bytes), duration_ms = COALESCE($5, duration_ms), width = COALESCE($6, width), height = COALESCE($7, height), pixel_count = COALESCE($8, pixel_count), content_hash = COALESCE($9, content_hash),
             storage_provider = COALESCE($10, storage_provider), storage_reference = CASE WHEN $17 THEN NULL ELSE COALESCE($11, storage_reference) END, processing_status = $12, quarantine_code = COALESCE($13, quarantine_code),
             retention_class = COALESCE($14, retention_class), expires_at = COALESCE($15, expires_at),
             stored_at = CASE WHEN $12 IN ('stored', 'processing', 'completed') THEN COALESCE(stored_at, $16) ELSE stored_at END,
             updated_at = $16 WHERE id = $1 RETURNING ${COLUMNS}`,
          [normalized, input.declaredMimeType || null, input.detectedMimeType || null, input.sizeBytes ?? null, input.durationMs ?? null, input.width ?? null, input.height ?? null, input.pixelCount ?? null, input.contentHash || null, input.storageProvider ?? null, input.storageReference || null, status, input.quarantineCode || null, input.retentionClass || null, input.expiresAt ? at(input.expiresAt, "expiresAt") : null, now, Boolean(input.clearStorageReference)],
        );
        if (!result.rows[0]) throw repositoryNotFound("Media asset");
        return mediaAssetRowToDomain(result.rows[0]);
      });
    },
    async markProcessing(id, queryExecutor = executor) {
      return this.updateValidation(id, { processingStatus: "processing" }, queryExecutor);
    },
    async markCompleted(id, queryExecutor = executor) {
      return this.updateValidation(id, { processingStatus: "completed" }, queryExecutor);
    },
    async quarantine(id, code, options = {}) {
      const queryExecutor = options.queryExecutor || executor;
      return this.updateValidation(id, {
        processingStatus: "quarantined",
        quarantineCode: text(code, "quarantineCode", 100),
        retentionClass: options.retentionClass || "quarantine",
        expiresAt: options.expiresAt,
        updatedAt: options.updatedAt,
        clearStorageReference: options.clearStorageReference,
      }, queryExecutor);
    },
    async listExpired({ now = new Date(), limit = 100 } = {}) {
      const bounded = Number(limit);
      if (!Number.isInteger(bounded) || bounded < 1 || bounded > 500) throw repositoryValidationError("Media expiry limit is invalid.");
      return run("expired media listing", async () => {
        const result = await executor.query(`SELECT ${COLUMNS} FROM media_assets WHERE deleted_at IS NULL AND expires_at <= $1 AND processing_status NOT IN ('processing', 'downloading', 'validating') ORDER BY expires_at ASC LIMIT $2`, [at(now, "now"), bounded]);
        return result.rows.map(mediaAssetRowToDomain);
      });
    },
    async markDeleted(id, deletedAt = new Date(), queryExecutor = executor) {
      const normalized = uuid(id, "assetId");
      return run("media asset deletion", async () => {
        const result = await queryExecutor.query(`UPDATE media_assets SET processing_status = 'deleted', storage_reference = NULL, deleted_at = $2, updated_at = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING ${COLUMNS}`, [normalized, at(deletedAt, "deletedAt")]);
        return result.rows[0] ? mediaAssetRowToDomain(result.rows[0]) : undefined;
      });
    },
    atomic,
  });
}
