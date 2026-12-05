import { randomUUID } from "node:crypto";
import { normalizedTurnSchema, normalizedTurnPartSchema } from "../../shared/contracts/multimodal.js";
import { enqueueTurnFinalization, parseTurnAssemblyJobData } from "../queues/turnAssemblyJobs.js";
import { createTurnAssemblyWorker } from "../workers/turnAssemblyWorker.js";

const MEDIA_TYPES = new Set(["voice", "image", "document", "audio", "video", "sticker"]);
const GENERATED_TYPES = new Set(["voice_transcript", "image_description"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIME_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i;

function nowDate(clock) {
  const value = typeof clock === "function" ? clock() : new Date();
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("The turn assembly clock must return a valid time.");
  return date;
}

function uuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

function boundedFailure(error) {
  const code = String(error?.code || "turn_projection_failed").trim().toLowerCase();
  return /^[a-z][a-z0-9_.-]{0,199}$/.test(code) ? code : "turn_projection_failed";
}

function channelFor(value) {
  if (value === "website" || value === "web") return "web";
  if (value === "whatsapp" || value === "telegram") return value;
  return "whatsapp";
}

function safeMime(asset, message) {
  const value = asset?.detectedMimeType || asset?.declaredMimeType || message?.metadata?.mediaMimeType;
  return typeof value === "string" && MIME_PATTERN.test(value) ? value.toLowerCase() : "application/octet-stream";
}

function safeSize(asset) {
  return Number.isSafeInteger(asset?.sizeBytes) && asset.sizeBytes >= 0 ? asset.sizeBytes : 0;
}

function safeDuration(asset) {
  if (!Number.isSafeInteger(asset?.durationMs) || asset.durationMs < 0) return null;
  return asset.durationMs / 1_000;
}

function safeReply(message) {
  const messageId = uuid(message?.replyToMessageId);
  return messageId ? { messageId } : null;
}

function safeFilename(message) {
  const filename = message?.metadata?.filename;
  return typeof filename === "string" && filename.trim() && !/[\\/]/.test(filename) && filename.length <= 255
    ? filename.trim()
    : "attachment";
}

function originalPart({ message, asset, sequence, arrivalOrder }) {
  const type = message.contentType;
  const replyReference = safeReply(message);
  const base = {
    id: message.id,
    sequence,
    arrivalOrder,
    arrivedAt: message.createdAt,
    replyReference,
    metadata: {},
  };
  if (type === "text") return { ...base, type: "text", text: message.body };
  if (type === "system") return { ...base, type: "system", code: "message.received" };
  if (!MEDIA_TYPES.has(type) || !uuid(asset?.id) || asset?.processingStatus === "deleted") {
    return { ...base, type: "unknown", mediaReference: null, mimeType: null, size: null };
  }
  const mediaReference = uuid(asset.id);
  const mimeType = safeMime(asset, message);
  const size = safeSize(asset);
  const duration = safeDuration(asset);
  if (type === "voice" || type === "audio") return { ...base, type, mediaReference, mimeType, size, duration };
  if (type === "image") return {
    ...base,
    type,
    mediaReference,
    mimeType,
    size,
    width: Number.isSafeInteger(asset.width) && asset.width > 0 ? asset.width : null,
    height: Number.isSafeInteger(asset.height) && asset.height > 0 ? asset.height : null,
    caption: message.body || null,
  };
  if (type === "document") return { ...base, type, mediaReference, mimeType, size, filename: safeFilename(message), caption: message.body || null };
  if (type === "video") return { ...base, type, mediaReference, mimeType, size, duration, caption: message.body || null };
  return { ...base, type: "sticker", mediaReference, mimeType, size, emoji: message.body || null };
}

function generatedPart({ result, resultType, sourcePart, sequence, arrivalOrder, randomUuid }) {
  if (resultType === "transcription" && typeof result?.text === "string" && result.text.trim()) {
    return {
      id: randomUuid(),
      type: "voice_transcript",
      sequence,
      arrivalOrder,
      arrivedAt: sourcePart.arrivedAt,
      replyReference: null,
      metadata: {},
      sourcePartId: sourcePart.id,
      processingVersion: String(result.processingVersion || "media-v1"),
      text: result.text,
      language: typeof result.language === "string" && /^[a-z]{2,3}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/.test(result.language) ? result.language : null,
      confidence: Number.isFinite(result.confidence) ? result.confidence : null,
    };
  }
  if (resultType === "image_description") {
    const summary = typeof result?.summary === "string" ? result.summary : "";
    const categories = Array.isArray(result?.visibleDamageCategories)
      ? result.visibleDamageCategories.filter((value) => /^[a-z][a-z0-9_.-]{0,48}$/.test(String(value))).slice(0, 4)
      : [];
    const deviceCategory = ["phone", "tablet", "laptop", "other", "unknown"].includes(result?.deviceCategory) ? result.deviceCategory : null;
    return {
      id: randomUuid(),
      type: "image_description",
      sequence,
      arrivalOrder,
      arrivedAt: sourcePart.arrivedAt,
      replyReference: null,
      metadata: {},
      sourcePartId: sourcePart.id,
      processingVersion: String(result.processingVersion || "media-v1"),
      summary,
      visibleDamageCategories: categories,
      deviceCategory,
      requiresClarification: Boolean(result?.requiresClarification),
    };
  }
  return null;
}

export function createUnavailableTurnAssemblyService() {
  return Object.freeze({
    enabled: false,
    start: async () => false,
    close: async () => undefined,
    enqueueMessage: async () => ({ outcome: "disabled" }),
    recordPresence: async () => ({ outcome: "disabled" }),
    processJob: async () => ({ outcome: "disabled" }),
    reconcile: async () => ({ outcome: "disabled" }),
    health: async () => ({ status: "disabled", enabled: false, worker: { running: false }, metrics: {} }),
  });
}

export function createTurnAssemblyService({ pool, repositories, queueRuntime, config, logger, clock = () => new Date(), randomUuid = randomUUID } = {}) {
  if (!config?.enabled) return createUnavailableTurnAssemblyService();
  if (!pool || typeof pool.connect !== "function") throw new TypeError("Turn assembly requires a PostgreSQL pool.");
  if (!repositories?.normalizedTurnRepository) throw new TypeError("A normalized turn repository is required.");
  if (!queueRuntime || typeof queueRuntime.assertReady !== "function") throw new TypeError("A queue runtime is required.");

  const repository = repositories.normalizedTurnRepository;
  let workerController;
  let timer;
  let started = false;
  let closed = false;
  let lastFailureCategory = null;
  const metrics = { attached: 0, finalized: 0, rescheduled: 0, presenceRecorded: 0, stalePresence: 0, failures: 0, reconciled: 0 };

  function log(level, event, details = {}) {
    const method = logger?.[level];
    if (typeof method === "function") method.call(logger, event, details);
  }

  async function schedule(turn, now = nowDate(clock)) {
    const wakeAt = Math.min(new Date(turn.quietWindowUntil).getTime(), new Date(turn.maximumWaitUntil).getTime());
    const delay = Math.max(0, wakeAt - now.getTime());
    await enqueueTurnFinalization({ queueRuntime, normalizedTurnId: turn.id, delay });
    return { turnId: turn.id, delay };
  }

  async function projectParts(context) {
    const parts = [];
    let sequence = 0;
    let arrivalOrder = 0;
    let turnReplyReference = null;
    for (const item of context.messages) {
      const source = originalPart({ message: item.message, asset: item.asset, sequence, arrivalOrder });
      normalizedTurnPartSchema.parse(source);
      parts.push({
        id: source.id,
        messageId: item.message.id,
        sourceMessageId: item.message.id,
        sequenceNumber: sequence,
        type: source.type,
        mediaAssetId: uuid(item.asset?.id),
        generatedResultId: null,
        replyToMessageId: source.replyReference?.messageId || null,
        contract: source,
      });
      turnReplyReference ||= source.replyReference;
      sequence += 1;
      arrivalOrder += 1;
      const generated = item.result && !["quarantined", "deleted"].includes(item.asset?.processingStatus)
        ? generatedPart({ result: item.result.result, resultType: item.result.resultType, sourcePart: source, sequence, arrivalOrder, randomUuid })
        : null;
      if (generated && GENERATED_TYPES.has(generated.type)) {
        normalizedTurnPartSchema.parse(generated);
        parts.push({
          id: generated.id,
          messageId: null,
          sourceMessageId: item.message.id,
          sequenceNumber: sequence,
          type: generated.type,
          mediaAssetId: uuid(item.asset?.id),
          generatedResultId: item.result.id,
          replyToMessageId: null,
          contract: generated,
        });
        sequence += 1;
        arrivalOrder += 1;
      }
    }
    const contract = normalizedTurnSchema.parse({
      id: context.turn.id,
      conversationId: context.turn.conversationId,
      processingBatchId: context.turn.processingBatchId,
      parts: parts.map((part) => part.contract),
      createdAt: context.turn.createdAt,
      replyReference: turnReplyReference,
      languageHint: null,
      channel: channelFor(context.messages[0]?.message.channel),
      metadata: {},
    });
    return parts.map((part, index) => ({ ...part, contract: contract.parts[index] }));
  }

  async function finalizeTurn(turnId) {
    const result = await repository.finalizeIfEligible(turnId, {
      now: nowDate(clock),
      mediaProcessingGraceMs: config.mediaProcessingGraceMs,
      projectParts,
    });
    if (result.outcome === "rescheduled" || result.outcome === "media_pending") {
      metrics.rescheduled += 1;
      await schedule(result.turn, nowDate(clock));
    } else if (result.outcome === "finalized") {
      metrics.finalized += 1;
    } else if (result.outcome === "failed") {
      metrics.failures += 1;
      lastFailureCategory = result.failureCode;
      log("error", "turn_assembly_finalization_failed", { failureCategory: result.failureCode });
    }
    return result;
  }

  async function enqueueMessage({ messageId, conversationId, processingBatchId } = {}) {
    if (!uuid(messageId) || !uuid(conversationId)) throw new TypeError("Turn assembly message and conversation IDs must be UUIDs.");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await repository.findCollectingByConversation(conversationId);
      if (current) {
        const now = nowDate(clock);
        const expired = now.getTime() >= new Date(current.maximumWaitUntil).getTime();
        const count = await repository.loadContext(current.id).then((value) => value?.messages.length || 0);
        const incoming = await repositories.messageRepository?.findMessageById?.(messageId);
        const replyToCurrent = Boolean(incoming?.replyToMessageId)
          && await repository.turnContainsMessage(current.id, incoming.replyToMessageId);
        const quietElapsed = now.getTime() >= new Date(current.quietWindowUntil).getTime();
        if (expired || count >= config.maxMessages || (quietElapsed && !replyToCurrent)) {
          await finalizeTurn(current.id);
          continue;
        }
      }
      const attached = await repository.attachMessage({
        messageId,
        conversationId,
        processingBatchId,
        textQuietWindowMs: config.textQuietWindowMs,
        mediaQuietWindowMs: config.mediaQuietWindowMs,
        maximumWaitMs: config.maximumWaitMs,
        maxMessages: config.maxMessages,
        now: nowDate(clock),
      });
      if (["expired", "message_limit"].includes(attached.outcome)) {
        await finalizeTurn(attached.turn.id);
        continue;
      }
      if (attached.outcome === "attached") metrics.attached += 1;
      if (attached.turn) await schedule(attached.turn, nowDate(clock));
      return attached;
    }
    throw Object.assign(new Error("Turn assembly could not attach the message after bounded retries."), { code: "turn_attachment_conflict" });
  }

  async function recordPresence({ conversationId, kind, receivedAt } = {}) {
    if (!config.presenceEnabled) return { outcome: "ignored", reason: "feature_disabled" };
    const result = await repository.recordPresence({
      conversationId,
      kind,
      // Provider occurrence time is metadata only; freshness is measured from trusted server receipt time.
      receivedAt: receivedAt || nowDate(clock),
      freshnessMs: config.presenceFreshnessMs,
      extensionMs: config.presenceExtensionMs,
      now: nowDate(clock),
    });
    if (result.outcome === "recorded") {
      metrics.presenceRecorded += 1;
      await schedule(result.turn, nowDate(clock));
    } else if (result.reason === "stale" || result.reason === "out_of_order" || result.reason === "before_latest_message") {
      metrics.stalePresence += 1;
    }
    return result;
  }

  async function reconcile() {
    if (closed) return { due: 0, unassigned: 0 };
    const now = nowDate(clock);
    const due = await repository.listDue({ now, limit: config.reconciliationBatchSize });
    for (const turnId of due) {
      await enqueueTurnFinalization({ queueRuntime, normalizedTurnId: turnId });
      metrics.reconciled += 1;
    }
    const unassigned = await repository.listUnassignedInbound({ limit: config.reconciliationBatchSize });
    for (const message of unassigned) {
      await enqueueMessage(message);
    }
    return { due: due.length, unassigned: unassigned.length };
  }

  async function processJob(job) {
    const normalizedTurnId = parseTurnAssemblyJobData(job?.data);
    if (!normalizedTurnId) return { outcome: "ignored" };
    return finalizeTurn(normalizedTurnId);
  }

  async function start() {
    if (started) return true;
    if (closed) throw new Error("The turn assembly service is closed.");
    await queueRuntime.assertReady();
    workerController = await createTurnAssemblyWorker({ queueRuntime, service: { processJob }, config, logger });
    await workerController.worker?.waitUntilReady?.();
    started = true;
    await reconcile();
    timer = setInterval(() => {
      void reconcile().catch((error) => {
        lastFailureCategory = boundedFailure(error);
        log("error", "turn_assembly_reconciliation_failed", { failureCategory: lastFailureCategory });
      });
    }, config.reconciliationIntervalMs);
    timer.unref?.();
    return true;
  }

  async function close() {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    await workerController?.close?.();
    started = false;
  }

  return Object.freeze({
    enabled: true,
    start,
    close,
    enqueueMessage,
    recordPresence,
    processJob,
    reconcile,
    projectParts,
    health: async () => ({
      status: started && !lastFailureCategory ? "healthy" : started ? "degraded" : "stopped",
      enabled: true,
      worker: workerController?.health?.() || { running: false },
      metrics: { ...metrics },
      lastFailureCategory,
    }),
  });
}
