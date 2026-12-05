import { repositoryValidationError } from "../../repositoryErrors.js";

function dateValue(value, field) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`Stored media ${field} is not a valid timestamp.`);
  return date.toISOString();
}

function jsonValue(value, field) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw repositoryValidationError(`Stored media ${field} must be an object.`);
  return value;
}

export function mediaAssetRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored media asset row is invalid.");
  return {
    id: row.id,
    messageId: row.message_id,
    contentType: row.content_type,
    declaredMimeType: row.declared_mime_type,
    detectedMimeType: row.detected_mime_type,
    sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
    width: row.width === null ? null : Number(row.width),
    height: row.height === null ? null : Number(row.height),
    pixelCount: row.pixel_count === null ? null : Number(row.pixel_count),
    contentHash: row.content_hash,
    storageProvider: row.storage_provider,
    storageReference: row.storage_reference,
    processingStatus: row.processing_status,
    quarantineCode: row.quarantine_code,
    retentionClass: row.retention_class,
    policyVersion: row.policy_version,
    createdAt: dateValue(row.created_at, "asset.created_at"),
    updatedAt: dateValue(row.updated_at, "asset.updated_at"),
    expiresAt: dateValue(row.expires_at, "asset.expires_at"),
    storedAt: row.stored_at ? dateValue(row.stored_at, "asset.stored_at") : null,
    deletedAt: row.deleted_at ? dateValue(row.deleted_at, "asset.deleted_at") : null,
  };
}

export function mediaProcessingJobRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored media processing job row is invalid.");
  return {
    id: row.id,
    mediaAssetId: row.media_asset_id,
    jobType: row.job_type,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    attemptCount: Number(row.attempt_count),
    maxAttempts: Number(row.max_attempts),
    availableAt: dateValue(row.available_at, "job.available_at"),
    processingVersion: row.processing_version,
    providerName: row.provider_name,
    providerModel: row.provider_model,
    resultSummary: jsonValue(row.result_summary_json || {}, "job.result_summary"),
    errorCode: row.error_code,
    createdAt: dateValue(row.created_at, "job.created_at"),
    updatedAt: dateValue(row.updated_at, "job.updated_at"),
    startedAt: row.started_at ? dateValue(row.started_at, "job.started_at") : null,
    completedAt: row.completed_at ? dateValue(row.completed_at, "job.completed_at") : null,
  };
}

export function mediaProcessingResultRowToDomain(row) {
  if (!row?.id) throw repositoryValidationError("Stored media processing result row is invalid.");
  return {
    id: row.id,
    mediaAssetId: row.media_asset_id,
    jobId: row.job_id,
    resultType: row.result_type,
    result: jsonValue(row.result_json || {}, "result.result"),
    providerName: row.provider_name,
    providerModel: row.provider_model,
    processingVersion: row.processing_version,
    language: row.language,
    confidence: row.confidence === null ? null : Number(row.confidence),
    policyCodes: Array.isArray(row.policy_codes) ? row.policy_codes : [],
    createdAt: dateValue(row.created_at, "result.created_at"),
  };
}
