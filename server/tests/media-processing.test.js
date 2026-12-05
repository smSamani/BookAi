import assert from "node:assert/strict";
import { mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import { resolveMediaProcessingConfig, MediaProcessingConfigurationError } from "../config/mediaProcessing.js";
import { assertSafeFilename, detectSignature, imageDimensions, validateDownloadedMedia } from "../media/validation/mediaPolicy.js";
import { createProtectedFileStorage } from "../media/storage/protectedFileStorage.js";
import { createFakeImageDescriptionProvider, validateImageDescriptionResult } from "../media/providers/imageDescriptionProvider.js";
import { createFakeTranscriptionProvider, validateTranscriptionResult } from "../media/providers/transcriptionProvider.js";
import { enqueueMediaProcessingJob, parseMediaProcessingJobData } from "../queues/mediaProcessingJobs.js";
import { createInboundMediaSource } from "../media/source/inboundMediaSource.js";

describe("media processing configuration", () => {
  it("is disabled and does not require storage or provider credentials by default", () => {
    const config = resolveMediaProcessingConfig({ env: { NODE_ENV: "development" } });
    assert.equal(config.enabled, false);
    assert.equal(config.storageDriver, "none");
    assert.equal(config.transcriptionProvider, "none");
    assert.equal(config.imageDescriptionProvider, "none");
  });

  it("requires an explicit local root and rejects local storage in production-like environments", () => {
    assert.throws(() => resolveMediaProcessingConfig({ env: { NODE_ENV: "test", MEDIA_PROCESSING_ENABLED: "true", MEDIA_STORAGE_DRIVER: "local" } }), MediaProcessingConfigurationError);
    assert.throws(() => resolveMediaProcessingConfig({ env: { NODE_ENV: "production", MEDIA_PROCESSING_ENABLED: "true", MEDIA_STORAGE_DRIVER: "local", MEDIA_STORAGE_LOCAL_ROOT: "/var/lib/ifixnow/media" }, productionLike: true }), /production-like/);
  });

  it("bounds provider timeouts and rejects invalid limit values", () => {
    const config = resolveMediaProcessingConfig({ env: { NODE_ENV: "test", MEDIA_PROVIDER_TIMEOUT_MS: "1234" } });
    assert.equal(config.providerTimeoutMs, 1234);
    assert.throws(() => resolveMediaProcessingConfig({ env: { NODE_ENV: "test", MEDIA_PROVIDER_TIMEOUT_MS: "1" } }), /between/);
  });
});

describe("media validation", () => {
  it("detects signatures without loading the complete media object", () => {
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.writeUInt32BE(640, 16);
    png.writeUInt32BE(480, 20);
    const signature = detectSignature(png);
    assert.deepEqual(signature, { format: "png", mimeType: "image/png" });
    assert.deepEqual(imageDimensions(png, signature), { width: 640, height: 480 });
  });

  it("rejects executable and MIME/signature mismatches", () => {
    const blocked = Buffer.from("MZ-this-is-not-media");
    assert.equal(detectSignature(blocked).format, "blocked");
    assert.throws(() => validateDownloadedMedia({
      contentType: "image",
      declaredMimeType: "image/png",
      filename: "photo.png",
      bytes: blocked.length,
      signature: detectSignature(blocked),
      config: resolveMediaProcessingConfig({ env: { NODE_ENV: "test" } }),
    }), (error) => error.code === "media_signature_invalid");
  });

  it("enforces byte and duration bounds", () => {
    const config = resolveMediaProcessingConfig({ env: { NODE_ENV: "test" } });
    assert.throws(() => validateDownloadedMedia({
      contentType: "voice",
      declaredMimeType: "audio/ogg",
      filename: "voice.ogg",
      bytes: config.maxVoiceBytes + 1,
      signature: { format: "ogg", mimeType: "audio/ogg" },
      durationMs: 1,
      config,
    }), (error) => error.code === "media_download_too_large");
    assert.throws(() => validateDownloadedMedia({
      contentType: "voice",
      declaredMimeType: "audio/ogg",
      filename: "voice.ogg",
      bytes: 10,
      signature: { format: "ogg", mimeType: "audio/ogg" },
      durationMs: config.maxVoiceDurationMs + 1,
      config,
    }), (error) => error.code === "media_duration_exceeded");
  });

  it("requires a known signature for processable media and rejects unsafe filenames", () => {
    const config = resolveMediaProcessingConfig({ env: { NODE_ENV: "test" } });
    assert.throws(() => validateDownloadedMedia({
      contentType: "image",
      declaredMimeType: "image/png",
      filename: "photo.png",
      bytes: 100,
      signature: { format: "unknown" },
      config,
    }), (error) => error.code === "media_signature_invalid");
    assert.throws(() => assertSafeFilename("../photo.png"), (error) => error.code === "media_extension_mismatch");
    assert.throws(() => assertSafeFilename("photo\u0000.png"), (error) => error.code === "media_extension_mismatch");
    assert.throws(() => validateDownloadedMedia({
      contentType: "image",
      declaredMimeType: "image/png",
      filename: "photo.png",
      bytes: 24,
      signature: { format: "png", mimeType: "image/png" },
      dimensions: null,
      config,
    }), (error) => error.code === "media_dimensions_exceeded");
  });
});

describe("protected media storage", () => {
  let root;
  let storage;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "ifixnow-media-test-"));
    storage = createProtectedFileStorage({ root });
  });

  after(async () => {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  });

  it("streams to an opaque UUID key, hashes through the caller, and uses private permissions", async () => {
    const assetId = randomUUID();
    let bytes = 0;
    const stored = await storage.put({
      assetId,
      stream: Readable.from([Buffer.from("private-media")]),
      onChunk: async (chunk) => { bytes += chunk.length; },
    });
    assert.equal(bytes, 13);
    assert.equal(stored.storageReference, `media/${assetId}.bin`);
    assert.equal((await stat(stored.path)).mode & 0o777, 0o600);
    assert.equal((await storage.exists({ assetId })), true);
    assert.equal((await readdir(root)).filter((name) => name.startsWith(".tmp-")).length, 0);
    await storage.delete({ assetId });
    assert.equal(await storage.exists({ assetId }), false);
  });

  it("aborts a bounded stream and removes its temporary file", async () => {
    const assetId = randomUUID();
    const controller = new AbortController();
    const stream = Readable.from((async function* () {
      yield Buffer.from("OggS");
      await new Promise((resolve) => setTimeout(resolve, 50));
      yield Buffer.alloc(32);
    })());
    const pending = storage.put({ assetId, stream, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, (error) => error.code === "media_download_timeout");
    assert.equal((await readdir(root)).filter((name) => name.startsWith(".tmp-")).length, 0);
  });
});

describe("bounded provider contracts", () => {
  it("keeps transcription deterministic and transcript-only", async () => {
    const provider = createFakeTranscriptionProvider();
    const result = await provider.transcribe({ durationMs: 1000 });
    assert.equal(result.provider, "fake");
    assert.equal(result.text, "[deterministic transcription fixture]");
    assert.equal("audio" in result, false);
    assert.doesNotThrow(() => validateTranscriptionResult(result));
  });

  it("rejects image descriptions that cross into business or safety claims", () => {
    assert.throws(() => validateImageDescriptionResult({ summary: "The repair will cost 100 USD", visibleDamageCategories: [], requiresClarification: true }), /prohibited/);
    assert.doesNotThrow(() => validateImageDescriptionResult(createFakeImageDescriptionProvider() && {
      summary: "A device image is visible.",
      visibleDamageCategories: ["cracked_glass"],
      deviceCategory: null,
      requiresClarification: true,
      policyCodes: [],
      provider: "fixture",
      processingVersion: "media-v1",
    }));
    assert.throws(() => validateImageDescriptionResult({
      summary: "A device is visible.",
      visibleDamageCategories: [],
      deviceCategory: "person",
      requiresClarification: true,
      policyCodes: [],
      provider: "fake",
      model: "fixture",
      processingVersion: "media-v1",
    }), /category is invalid/);
    assert.throws(() => validateTranscriptionResult({
      text: "bounded",
      language: "en",
      confidence: 1,
      provider: "https://provider.example",
      model: "fixture",
      processingVersion: "media-v1",
      durationMs: 1,
    }), /provenance is invalid/);
  });
});

describe("provider media source boundary", () => {
  it("resolves only an internal message reference and never accepts a caller URL", async () => {
    const messageId = randomUUID();
    let adapterInput;
    const source = createInboundMediaSource({
      pool: { query: async () => ({ rows: [{ id: messageId, channel: "whatsapp", direction: "inbound", content_type: "voice", external_message_id: "false_15551234567@c.us_1", metadata_json: { sessionName: "default" } }] }) },
      adapter: { openMediaStream: async (input) => { adapterInput = input; return { stream: Readable.from([Buffer.from("OggS")]), declaredMimeType: "audio/ogg" }; } },
    });
    const result = await source.open({ messageId, url: "http://127.0.0.1:1/secret" });
    assert.equal(adapterInput.externalMessageId, "false_15551234567@c.us_1");
    assert.equal("url" in adapterInput, false);
    assert.equal(result.declaredMimeType, "audio/ogg");
    await assert.rejects(source.open({ messageId: "not-a-uuid", url: "file:///etc/passwd" }), /UUID/);
  });
});

describe("media queue contract", () => {
  it("uses only the opaque database job ID and attempts one", async () => {
    const calls = [];
    const queueRuntime = { addJob: async (...args) => { calls.push(args); return { id: args[3].jobId }; } };
    const jobId = randomUUID();
    await enqueueMediaProcessingJob({ queueRuntime, jobId });
    assert.deepEqual(calls[0][2], { mediaProcessingJobId: jobId });
    assert.deepEqual(calls[0][3], { attempts: 1, jobId: `media-processing-${jobId}` });
    assert.equal(parseMediaProcessingJobData({ mediaProcessingJobId: jobId }), jobId);
    assert.equal(parseMediaProcessingJobData({ mediaProcessingJobId: jobId, text: "secret" }), undefined);
  });
});
