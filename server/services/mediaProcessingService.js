import { createHash } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { MediaProcessingError, safeMediaError, sanitizeMediaError } from "../media/errors.js";
import { detectSignature, imageDimensions, validateDownloadedMedia } from "../media/validation/mediaPolicy.js";
import { validateTranscriptionResult } from "../media/providers/transcriptionProvider.js";
import { validateImageDescriptionResult } from "../media/providers/imageDescriptionProvider.js";

const MEDIA_TYPES = new Set(["voice", "image", "document", "unknown", "unsupported"]);
const DAY_MS = 24 * 60 * 60 * 1_000;

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("Media processing clock must return a valid time.");
  return date;
}

function retryDelay(config, attemptCount) {
  return Math.min(config.retryMaxDelayMs, config.retryBaseDelayMs * (2 ** Math.max(0, attemptCount - 1)));
}

async function withDeadline(operation, { timeoutMs, code, message } = {}) {
  const controller = new AbortController();
  let timer;
  let timedOut = false;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new MediaProcessingError(code, message, { retryable: true }));
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => operation(controller.signal)), timeout]);
  } finally {
    clearTimeout(timer);
    if (timedOut) controller.abort();
  }
}

function streamFromSource(source) {
  if (source && typeof source[Symbol.asyncIterator] === "function") return { stream: source };
  if (source?.stream && typeof source.stream[Symbol.asyncIterator] === "function") return source;
  throw new MediaProcessingError("media_provider_unavailable", "The provider did not return a bounded media stream.", { retryable: false });
}

function safeSummary(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key]) => /^[a-z][a-zA-Z0-9_]{0,63}$/.test(key)).slice(0, 20));
}

export function createMediaProcessingService({
  pool,
  repositories,
  config,
  source,
  storage,
  transcriptionProvider,
  imageDescriptionProvider,
  logger,
  clock = () => new Date(),
} = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Media processing configuration is required.");
  if (!repositories?.mediaAssetRepository || !repositories?.mediaProcessingJobRepository || !repositories?.mediaProcessingResultRepository) throw new TypeError("Media processing repositories are required.");
  if (!source || typeof source.open !== "function") throw new TypeError("An inbound media source is required.");
  if (!storage || typeof storage.put !== "function") throw new TypeError("Protected media storage is required.");
  const assets = repositories.mediaAssetRepository;
  const jobs = repositories.mediaProcessingJobRepository;
  const results = repositories.mediaProcessingResultRepository;

  async function atomic(callback) {
    if (!pool) return callback(repositories);
    return withTransaction(pool, async (client) => callback(createPostgresRepositories({ client }),client));
  }

  async function prepareInboundMessage({ message, declaredMimeType, expiresAt, repositories: scopedRepositories } = {}) {
    if (!message || !MEDIA_TYPES.has(message.contentType)) return { created: false, ignored: true };
    const assetRepository = scopedRepositories?.mediaAssetRepository || assets;
    const jobRepository = scopedRepositories?.mediaProcessingJobRepository || jobs;
    const effectiveExpiresAt = expiresAt || new Date(nowDate(clock).getTime() + config.retentionDays * DAY_MS);
    const assetResult = await assetRepository.createOrGetForMessage({
      messageId: message.id,
      contentType: message.contentType,
      declaredMimeType,
      policyVersion: config.policyVersion,
      expiresAt: effectiveExpiresAt,
    });
    const jobResult = await jobRepository.createOrGet({
      mediaAssetId: assetResult.asset.id,
      maxAttempts: config.maxAttempts,
      processingVersion: config.processingVersion,
    });
    return { created: assetResult.created || jobResult.created, asset: assetResult.asset, job: jobResult.job };
  }

  async function withStoredStream(assetId,callback) {
    const stream=await storage.open({assetId});
    try{return await callback(stream);}
    finally{stream.destroy?.();}
  }

  async function finalizeSuccess({ job, asset, validation, result, resultType, providerName, providerModel, assertCurrent }) {
    const completedAt = nowDate(clock);
    await atomic(async (tx,client) => {
      // Final generated result and terminal handle revocation share the same
      // transaction as the locked current customer grant.
      await assertCurrent?.({executor:client,forUpdate:true});
      const txAsset = tx.mediaAssetRepository;
      const txJob = tx.mediaProcessingJobRepository;
      const txResult = tx.mediaProcessingResultRepository;
      await txResult.save({
        mediaAssetId: asset.id,
        jobId: job.id,
        resultType,
        result,
        providerName,
        providerModel,
        processingVersion: config.processingVersion,
        language: result.language,
        confidence: result.confidence,
        policyCodes: result.policyCodes,
      });
      await txAsset.updateValidation(asset.id, {
        detectedMimeType: validation.mimeType,
        sizeBytes: validation.sizeBytes,
        durationMs: validation.durationMs,
        width: validation.width,
        height: validation.height,
        pixelCount: validation.width && validation.height ? validation.width * validation.height : undefined,
        contentHash: validation.contentHash,
        storageProvider: storage.driver,
        storageReference: validation.storageReference,
        processingStatus: "completed",
        updatedAt: completedAt,
      });
      await txJob.complete(job.id, { resultSummary: safeSummary({ resultType, providerName }), providerName, providerModel, completedAt });
    });
    return { outcome: "completed", mediaAssetId: asset.id, jobId: job.id };
  }

  async function quarantine(job, asset, error) {
    await assets.quarantine(asset.id, sanitizeMediaError(error), {
      retentionClass: "quarantine",
      expiresAt: new Date(nowDate(clock).getTime() + config.quarantineRetentionDays * DAY_MS),
      clearStorageReference: true,
    });
    await jobs.fail(job.id, { errorCode: sanitizeMediaError(error), deadLetter: true, now: nowDate(clock) });
    await storage.delete({ assetId: asset.id }).catch(() => undefined);
    return { outcome: "quarantined", code: sanitizeMediaError(error) };
  }

  async function processJob(jobId) {
    if (!config.enabled) return { outcome: "disabled" };
    const job = await jobs.claim(jobId, { now: nowDate(clock) });
    if (!job) return { outcome: "already_claimed_or_final" };
    const asset = await assets.getById(job.mediaAssetId);
    if (!asset || asset.processingStatus === "deleted") {
      await jobs.fail(job.id, { errorCode: "media_asset_missing", deadLetter: true, now: nowDate(clock) });
      return { outcome: "dead_letter", code: "media_asset_missing" };
    }
    try {
      const existing = await results.getByAssetAndType(asset.id, asset.contentType === "voice" ? "transcription" : asset.contentType === "image" ? "image_description" : "safe_metadata", config.processingVersion);
      if (existing) {
        await assets.markCompleted(asset.id);
        await jobs.complete(job.id, { resultSummary: { resultType: existing.resultType }, providerName: existing.providerName, providerModel: existing.providerModel });
        await source.release?.({messageId:asset.messageId}).catch(()=>undefined);
        return { outcome: "already_completed", jobId: job.id };
      }
      if (!["voice", "image", "document"].includes(asset.contentType)) throw new MediaProcessingError("media_unsupported_type", "The media type is not supported for processing.", { quarantine: true });
      await assets.updateValidation(asset.id, { processingStatus: "downloading", updatedAt: nowDate(clock) });
      const opened = streamFromSource(await withDeadline(
        (signal) => source.open({ messageId: asset.messageId, assetId: asset.id, contentType: asset.contentType, signal }),
        { timeoutMs: config.downloadTimeoutMs, code: "media_download_timeout", message: "The provider media download timed out." },
      ));
      const hash = createHash("sha256");
      let bytes = 0;
      let header = Buffer.alloc(0);
      const maxBytes = asset.contentType === "voice" ? config.maxVoiceBytes : asset.contentType === "image" ? config.maxImageBytes : config.maxDocumentBytes;
      const maxAllowedBytes = Math.min(maxBytes, config.maxDownloadBytes);
      if (opened.declaredSizeBytes !== undefined && (!Number.isSafeInteger(opened.declaredSizeBytes) || opened.declaredSizeBytes < 0)) {
        throw new MediaProcessingError("media_processing_failed", "The provider media size metadata is invalid.", { quarantine: true });
      }
      if (opened.declaredSizeBytes > maxAllowedBytes) throw new MediaProcessingError("media_download_too_large", "The declared media size exceeds the configured limit.", { quarantine: true });
      const stored = await withDeadline(
        (signal) => storage.put({
          assetId: asset.id,
          stream: opened.stream,
          signal,
          onChunk: async (chunk) => {
            bytes += chunk.byteLength;
            if (bytes > maxAllowedBytes) throw new MediaProcessingError("media_download_too_large", "The media download exceeds its configured limit.", { quarantine: true });
            hash.update(chunk);
            if (header.length < 4_096) header = Buffer.concat([header, chunk]).subarray(0, 4_096);
          },
        }),
        { timeoutMs: config.downloadTimeoutMs, code: "media_download_timeout", message: "The media download timed out." },
      );
      await assets.updateValidation(asset.id, { processingStatus: "validating", updatedAt: nowDate(clock) });
      const signature = detectSignature(header);
      const dimensions = asset.contentType === "image" ? imageDimensions(header, signature) : null;
      if(opened.requiresImageDimensions&&asset.contentType==="image"&&!dimensions){
        throw new MediaProcessingError("media_dimensions_exceeded","Image dimensions could not be validated safely.",{quarantine:true});
      }
      const validation = validateDownloadedMedia({
        contentType: asset.contentType,
        declaredMimeType: opened.declaredMimeType || asset.declaredMimeType,
        filename: opened.filename,
        bytes,
        signature,
        durationMs: opened.durationMs,
        dimensions,
        config,
      });
      validation.contentHash = hash.digest("hex");
      validation.storageReference = stored.storageReference;
      await assets.updateValidation(asset.id, {
        detectedMimeType: validation.mimeType,
        sizeBytes: validation.sizeBytes,
        durationMs: validation.durationMs,
        width: validation.width,
        height: validation.height,
        pixelCount: validation.width && validation.height ? validation.width * validation.height : undefined,
        contentHash: validation.contentHash,
        storageProvider: storage.driver,
        storageReference: validation.storageReference,
        processingStatus: "stored",
        updatedAt: nowDate(clock),
      });
      await opened.assertCurrent?.();
      await assets.markProcessing(asset.id);
      let result;
      let resultType;
      let providerName = "internal";
      let providerModel = null;
      if (asset.contentType === "voice") {
        result = validateTranscriptionResult(await withDeadline(
          (signal) => withStoredStream(asset.id,stream=>transcriptionProvider.transcribe({ assetId: asset.id, stream, durationMs: validation.durationMs, sizeBytes: validation.sizeBytes, mimeType: validation.mimeType, processingVersion: config.processingVersion, signal })),
          { timeoutMs: config.providerTimeoutMs, code: "media_provider_timeout", message: "The transcription provider timed out." },
        ));
        resultType = "transcription";
        providerName = result.provider;
        providerModel = result.model;
      } else if (asset.contentType === "image") {
        result = validateImageDescriptionResult(await withDeadline(
          (signal) => withStoredStream(asset.id,stream=>imageDescriptionProvider.describe({ assetId: asset.id, stream, mimeType: validation.mimeType, sizeBytes: validation.sizeBytes, dimensions, processingVersion: config.processingVersion, signal })),
          { timeoutMs: config.providerTimeoutMs, code: "media_provider_timeout", message: "The image-description provider timed out." },
        ));
        resultType = "image_description";
        providerName = result.provider;
        providerModel = result.model;
      } else {
        result = { filename: opened.filename || null, mimeType: validation.mimeType, sizeBytes: bytes, processingVersion: config.processingVersion };
        resultType = "safe_metadata";
      }
      await opened.assertCurrent?.();
      const resultValue=await finalizeSuccess({ job, asset, validation, result, resultType, providerName, providerModel, assertCurrent:opened.assertCurrent });
      await source.release?.({messageId:asset.messageId}).catch(()=>undefined);
      return resultValue;
    } catch (error) {
      const safe = safeMediaError(error);
      await storage.delete({ assetId: asset.id }).catch(() => undefined);
      if (safe.quarantine || !safe.retryable) {
        const resultValue=await quarantine(job, asset, safe);
        await source.release?.({messageId:asset.messageId}).catch(()=>undefined);
        return resultValue;
      }
      await assets.updateValidation(asset.id, { processingStatus: "failed", storageProvider: "none", clearStorageReference: true, updatedAt: nowDate(clock) });
      const availableAt = new Date(nowDate(clock).getTime() + retryDelay(config, job.attemptCount));
      const next = await jobs.scheduleRetry(job.id, { availableAt, errorCode: sanitizeMediaError(safe), now: nowDate(clock) });
      if(next.status==="dead_letter")await source.release?.({messageId:asset.messageId}).catch(()=>undefined);
      logger?.warn?.("media_processing_retry_scheduled", { failureCategory: sanitizeMediaError(safe) });
      return { outcome: next.status === "dead_letter" ? "dead_letter" : "retry_scheduled", code: sanitizeMediaError(safe) };
    }
  }

  return Object.freeze({ enabled: Boolean(config.enabled), prepareInboundMessage, processJob });
}
