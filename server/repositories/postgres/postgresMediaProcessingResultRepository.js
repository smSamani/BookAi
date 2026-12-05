import { randomUUID } from "node:crypto";
import { withRepositoryErrors, repositoryValidationError } from "../repositoryErrors.js";
import { mediaProcessingResultRowToDomain } from "./mappers/mediaMapper.js";

const COLUMNS = "id, media_asset_id, job_id, result_type, result_json, provider_name, provider_model, processing_version, language, confidence, policy_codes, created_at";

function uuid(value, field) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw repositoryValidationError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

export function createPostgresMediaProcessingResultRepository({ executor } = {}) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL executor is required.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  return Object.freeze({
    async save(input = {}, queryExecutor = executor) {
      const assetId = uuid(input.mediaAssetId, "mediaAssetId");
      const jobId = uuid(input.jobId, "jobId");
      const id = uuid(input.id || randomUUID(), "resultId");
      if (!input.result || typeof input.result !== "object" || Array.isArray(input.result)) throw repositoryValidationError("Media result must be an object.");
      return run("media processing result save", async () => {
        const result = await queryExecutor.query(`INSERT INTO media_processing_results (id, media_asset_id, job_id, result_type, result_json, provider_name, provider_model, processing_version, language, confidence, policy_codes) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11::jsonb) ON CONFLICT (media_asset_id, result_type, processing_version) DO UPDATE SET result_json = EXCLUDED.result_json, provider_name = EXCLUDED.provider_name, provider_model = EXCLUDED.provider_model, language = EXCLUDED.language, confidence = EXCLUDED.confidence, policy_codes = EXCLUDED.policy_codes RETURNING ${COLUMNS}`, [id, assetId, jobId, String(input.resultType), JSON.stringify(input.result), String(input.providerName || "unknown"), input.providerModel || null, String(input.processingVersion || "media-v1"), input.language || null, input.confidence ?? null, JSON.stringify(Array.isArray(input.policyCodes) ? input.policyCodes : [])]);
        return mediaProcessingResultRowToDomain(result.rows[0]);
      });
    },
    async getByAssetAndType(assetId, resultType, processingVersion, queryExecutor = executor) {
      return run("media processing result lookup", async () => {
        const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM media_processing_results WHERE media_asset_id = $1 AND result_type = $2 AND processing_version = $3`, [uuid(assetId, "mediaAssetId"), String(resultType), String(processingVersion)]);
        return result.rows[0] ? mediaProcessingResultRowToDomain(result.rows[0]) : undefined;
      });
    },
  });
}
