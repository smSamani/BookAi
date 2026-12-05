import { randomUUID } from "node:crypto";
import { withRepositoryErrors, repositoryNotFound, repositoryValidationError } from "../repositoryErrors.js";
import { withTransaction } from "../../db/transaction.js";
import { mediaProcessingJobRowToDomain } from "./mappers/mediaMapper.js";

const COLUMNS = "id, media_asset_id, job_type, status, idempotency_key, attempt_count, max_attempts, available_at, processing_version, provider_name, provider_model, result_summary_json, error_code, created_at, updated_at, started_at, completed_at";

function uuid(value, field) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

function timestamp(value, field, fallback = new Date()) {
  const date = value === undefined ? fallback : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`${field} is invalid.`);
  return date.toISOString();
}

export function createPostgresMediaProcessingJobRepository({ executor, pool, client } = {}) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL executor is required.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor);
  async function selectById(id, queryExecutor = executor, { forUpdate = false } = {}) {
    const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM media_processing_jobs WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`, [id]);
    return result.rows[0] ? mediaProcessingJobRowToDomain(result.rows[0]) : undefined;
  }
  return Object.freeze({
    async createOrGet(input = {}) {
      const assetId = uuid(input.mediaAssetId, "mediaAssetId");
      const id = uuid(input.id || randomUUID(), "jobId");
      const jobType = String(input.jobType || "process_media");
      const key = String(input.idempotencyKey || `media:${assetId}:${jobType}`);
      if (!/^media:[0-9a-f-]{36}:[a-z][a-z0-9_.-]{0,63}$/.test(key)) throw repositoryValidationError("Media job idempotency key is invalid.");
      const now = timestamp(input.createdAt, "createdAt");
      return run("media processing job creation", async () => {
        const result = await executor.query(
          `INSERT INTO media_processing_jobs (id, media_asset_id, job_type, status, idempotency_key, max_attempts, available_at, processing_version, created_at, updated_at)
           VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $6, $6)
           ON CONFLICT (idempotency_key) DO NOTHING RETURNING ${COLUMNS}`,
          [id, assetId, jobType, key, Math.max(1, Math.min(100, Number(input.maxAttempts || 3))), timestamp(input.availableAt, "availableAt", new Date(now)), String(input.processingVersion || "media-v1")],
        );
        if (result.rows[0]) return { created: true, job: mediaProcessingJobRowToDomain(result.rows[0]) };
        const existing = await executor.query(`SELECT ${COLUMNS} FROM media_processing_jobs WHERE idempotency_key = $1`, [key]);
        if (!existing.rows[0]) throw repositoryNotFound("Media processing job");
        return { created: false, job: mediaProcessingJobRowToDomain(existing.rows[0]) };
      });
    },
    async getById(id, options = {}) {
      return run("media processing job lookup", () => selectById(uuid(id, "jobId"), executor, options));
    },
    async claim(id, { now = new Date() } = {}) {
      const jobId = uuid(id, "jobId");
      return atomic("media processing job claim", async (queryExecutor) => {
        const result = await queryExecutor.query(
          `UPDATE media_processing_jobs SET status = 'processing', attempt_count = attempt_count + 1, started_at = $2, updated_at = $2
           WHERE id = $1 AND status IN ('pending', 'retry_scheduled') AND available_at <= $2 AND attempt_count < max_attempts
           RETURNING ${COLUMNS}`,
          [jobId, timestamp(now, "now")],
        );
        return result.rows[0] ? mediaProcessingJobRowToDomain(result.rows[0]) : undefined;
      });
    },
    async complete(id, input = {}, queryExecutor = executor) {
      const jobId = uuid(id, "jobId");
      const now = timestamp(input.completedAt, "completedAt");
      return run("media processing job completion", async () => {
        const result = await queryExecutor.query(`UPDATE media_processing_jobs SET status = 'completed', result_summary_json = $2, provider_name = $3, provider_model = $4, error_code = NULL, completed_at = $5, updated_at = $5 WHERE id = $1 AND status = 'processing' RETURNING ${COLUMNS}`, [jobId, input.resultSummary || {}, input.providerName || null, input.providerModel || null, now]);
        if (!result.rows[0]) throw repositoryNotFound("Claimed media processing job");
        return mediaProcessingJobRowToDomain(result.rows[0]);
      });
    },
    async scheduleRetry(id, { availableAt, errorCode, now = new Date() } = {}, queryExecutor = executor) {
      const jobId = uuid(id, "jobId");
      return run("media processing retry scheduling", async () => {
        const result = await queryExecutor.query(`UPDATE media_processing_jobs SET status = CASE WHEN attempt_count >= max_attempts THEN 'dead_letter' ELSE 'retry_scheduled' END, available_at = $2, error_code = $3, updated_at = $4 WHERE id = $1 AND status = 'processing' RETURNING ${COLUMNS}`, [jobId, timestamp(availableAt, "availableAt"), String(errorCode || "media_processing_failed").slice(0, 100), timestamp(now, "now")]);
        if (!result.rows[0]) throw repositoryNotFound("Claimed media processing job");
        return mediaProcessingJobRowToDomain(result.rows[0]);
      });
    },
    async fail(id, { errorCode, deadLetter = false, now = new Date() } = {}, queryExecutor = executor) {
      const jobId = uuid(id, "jobId");
      return run("media processing job failure", async () => {
        const result = await queryExecutor.query(`UPDATE media_processing_jobs SET status = $2, error_code = $3, updated_at = $4 WHERE id = $1 AND status = 'processing' RETURNING ${COLUMNS}`, [jobId, deadLetter ? "dead_letter" : "failed", String(errorCode || "media_processing_failed").slice(0, 100), timestamp(now, "now")]);
        if (!result.rows[0]) throw repositoryNotFound("Claimed media processing job");
        return mediaProcessingJobRowToDomain(result.rows[0]);
      });
    },
    async listReady({ now = new Date(), limit = 100 } = {}) {
      const bounded = Number(limit);
      if (!Number.isInteger(bounded) || bounded < 1 || bounded > 500) throw repositoryValidationError("Media job limit is invalid.");
      return run("ready media processing job listing", async () => {
        const result = await executor.query(`SELECT ${COLUMNS} FROM media_processing_jobs WHERE status IN ('pending', 'retry_scheduled') AND available_at <= $1 ORDER BY available_at ASC, created_at ASC, id ASC LIMIT $2`, [timestamp(now, "now"), bounded]);
        return result.rows.map(mediaProcessingJobRowToDomain);
      });
    },
    async listByAssetId(assetId) {
      const normalized = uuid(assetId, "mediaAssetId");
      return run("media processing jobs by asset listing", async () => {
        const result = await executor.query(`SELECT ${COLUMNS} FROM media_processing_jobs WHERE media_asset_id = $1 ORDER BY created_at ASC, id ASC`, [normalized]);
        return result.rows.map(mediaProcessingJobRowToDomain);
      });
    },
    atomic,
  });
}
