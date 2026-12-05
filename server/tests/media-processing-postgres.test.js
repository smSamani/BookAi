import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import { probeTestDatabase, createIsolatedTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { resolveMediaProcessingConfig } from "../config/mediaProcessing.js";
import { createProtectedFileStorage } from "../media/storage/protectedFileStorage.js";
import { createFakeImageDescriptionProvider } from "../media/providers/imageDescriptionProvider.js";
import { createFakeTranscriptionProvider } from "../media/providers/transcriptionProvider.js";
import { MediaProcessingError } from "../media/errors.js";
import { createMediaProcessingService } from "../services/mediaProcessingService.js";
import { createMediaDeletionService } from "../services/mediaDeletionService.js";
import { createMediaRetentionService } from "../services/mediaRetentionService.js";

const availability = await probeTestDatabase();

function mediaEnvironment(root, overrides = {}) {
  return {
    NODE_ENV: "test",
    MEDIA_PROCESSING_ENABLED: "true",
    MEDIA_STORAGE_DRIVER: "local",
    MEDIA_STORAGE_LOCAL_ROOT: root,
    MEDIA_TRANSCRIPTION_PROVIDER: "fake",
    MEDIA_IMAGE_DESCRIPTION_PROVIDER: "fake",
    MEDIA_MAX_ATTEMPTS: "2",
    ...overrides,
  };
}

async function insertVoiceMessage(database, suffix = "voice") {
  const customerId = randomUUID();
  const identityId = randomUUID();
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const externalId = `false_15551234567@c.us_${suffix}_${messageId.slice(0, 8)}`;
  await database.pool.query(`INSERT INTO customers (id, name, phone) VALUES ($1, $2, $3)`, [customerId, "Media Fixture", "+15550000001"]);
  await database.pool.query(`INSERT INTO channel_identities (id, customer_id, channel, external_user_id_hash, external_user_id_protected) VALUES ($1, $2, 'whatsapp', $3, $4)`, [identityId, customerId, createHash("sha256").update(externalId).digest("hex"), "opaque-fixture-identity"]);
  await database.pool.query(`INSERT INTO conversations (id, customer_id, channel_identity_id) VALUES ($1, $2, $3)`, [conversationId, customerId, identityId]);
  await database.pool.query(`INSERT INTO messages (id, conversation_id, channel, direction, message_type, content_type, sender_role, sender_type, sender_channel_identity_id, body, status, external_message_id, metadata_json) VALUES ($1, $2, 'whatsapp', 'inbound', 'media', 'voice', 'customer', 'customer', $3, '', 'received', $4, $5::jsonb)`, [messageId, conversationId, identityId, externalId, JSON.stringify({ mediaMimeType: "audio/ogg" })]);
  return { messageId, conversationId };
}

function fakeOgg() {
  return Buffer.concat([Buffer.from("OggS"), Buffer.alloc(64, 1)]);
}

describe("media processing PostgreSQL integration", { skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let root;
  let repositories;
  let storage;
  let config;

  before(async () => {
    database = await createIsolatedTestDatabase();
    root = await mkdtemp(join(tmpdir(), "ifixnow-media-pg-"));
    repositories = createPostgresRepositories({ pool: database.pool });
    config = resolveMediaProcessingConfig({ env: mediaEnvironment(root) });
    storage = createProtectedFileStorage({ root });
  });

  after(async () => {
    await database?.cleanup();
    await rm(root, { recursive: true, force: true });
  });

  it("persists one asset and job, processes one voice, and is idempotent", async () => {
    const fixture = await insertVoiceMessage(database, "success");
    let sourceCalls = 0;
    const service = createMediaProcessingService({
      pool: database.pool,
      repositories,
      config,
      storage,
      source: { open: async () => { sourceCalls += 1; return { stream: Readable.from([fakeOgg()]), declaredMimeType: "audio/ogg", filename: "voice.ogg", durationMs: 1_000 }; } },
      transcriptionProvider: createFakeTranscriptionProvider({ processingVersion: config.processingVersion }),
      imageDescriptionProvider: createFakeImageDescriptionProvider({ processingVersion: config.processingVersion }),
    });
    const prepared = await service.prepareInboundMessage({ message: { id: fixture.messageId, contentType: "voice" }, declaredMimeType: "audio/ogg" });
    const duplicate = await service.prepareInboundMessage({ message: { id: fixture.messageId, contentType: "voice" }, declaredMimeType: "audio/ogg" });
    assert.equal(prepared.created, true);
    assert.equal(duplicate.created, false);
    const first = await service.processJob(prepared.job.id);
    const second = await service.processJob(prepared.job.id);
    assert.equal(first.outcome, "completed");
    assert.equal(second.outcome, "already_claimed_or_final");
    assert.equal(sourceCalls, 1);
    const rows = await database.pool.query(`SELECT a.processing_status, j.status, j.attempt_count, r.result_type, r.provider_name FROM media_assets a JOIN media_processing_jobs j ON j.media_asset_id = a.id JOIN media_processing_results r ON r.media_asset_id = a.id WHERE a.message_id = $1`, [fixture.messageId]);
    assert.deepEqual(rows.rows[0], { processing_status: "completed", status: "completed", attempt_count: 1, result_type: "transcription", provider_name: "fake" });
    const outbox = await database.pool.query(`SELECT COUNT(*)::integer AS count FROM outbox_messages`);
    assert.equal(outbox.rows[0].count, 0);
  });

  it("serializes concurrent claims so only one provider source is opened", async () => {
    const fixture = await insertVoiceMessage(database, "concurrent");
    let sourceCalls = 0;
    const service = createMediaProcessingService({
      pool: database.pool,
      repositories,
      config,
      storage,
      source: { open: async () => { sourceCalls += 1; await new Promise((resolve) => setTimeout(resolve, 10)); return { stream: Readable.from([fakeOgg()]), declaredMimeType: "audio/ogg", filename: "voice.ogg", durationMs: 1_000 }; } },
      transcriptionProvider: createFakeTranscriptionProvider(),
      imageDescriptionProvider: createFakeImageDescriptionProvider(),
    });
    const prepared = await service.prepareInboundMessage({ message: { id: fixture.messageId, contentType: "voice" }, declaredMimeType: "audio/ogg" });
    const outcomes = await Promise.all([service.processJob(prepared.job.id), service.processJob(prepared.job.id)]);
    assert.equal(outcomes.filter((item) => item.outcome === "completed").length, 1);
    assert.equal(sourceCalls, 1);
  });

  it("fails closed when final locked media authorization is revoked after provider output",async()=>{
    const fixture=await insertVoiceMessage(database,"final-grant");
    let lockedChecks=0;
    const service=createMediaProcessingService({pool:database.pool,repositories,config,storage,
      source:{async open(){return {stream:Readable.from([fakeOgg()]),declaredMimeType:"audio/ogg",filename:"voice.ogg",durationMs:1000,
        async assertCurrent(options){
          if(options?.forUpdate){
            lockedChecks++;
            assert.ok(options.executor?.query);
            const result=await options.executor.query("SELECT current_schema() AS schema");
            assert.match(result.rows[0].schema,/^ifixnow_test_/);
            throw new MediaProcessingError("media_provider_unavailable","Synthetic revoked grant.",{retryable:false});
          }
        }}}},
      transcriptionProvider:createFakeTranscriptionProvider(),imageDescriptionProvider:createFakeImageDescriptionProvider(),
    });
    const prepared=await service.prepareInboundMessage({message:{id:fixture.messageId,contentType:"voice"},declaredMimeType:"audio/ogg"});
    assert.equal((await service.processJob(prepared.job.id)).outcome,"quarantined");
    assert.equal(lockedChecks,1);
    assert.equal(Number((await database.pool.query("SELECT count(*) FROM media_processing_results WHERE media_asset_id=$1",[prepared.asset.id])).rows[0].count),0);
  });

  it("owns retry and exhaustion in PostgreSQL instead of BullMQ", async () => {
    const fixture = await insertVoiceMessage(database, "retry");
    const service = createMediaProcessingService({
      pool: database.pool,
      repositories,
      config,
      storage,
      source: { open: async () => { throw Object.assign(new Error("temporary provider outage"), { code: "media_provider_unavailable", retryable: true }); } },
      transcriptionProvider: createFakeTranscriptionProvider(),
      imageDescriptionProvider: createFakeImageDescriptionProvider(),
    });
    const prepared = await service.prepareInboundMessage({ message: { id: fixture.messageId, contentType: "voice" }, declaredMimeType: "audio/ogg" });
    assert.equal((await service.processJob(prepared.job.id)).outcome, "retry_scheduled");
    await database.pool.query(`UPDATE media_processing_jobs SET available_at = TIMESTAMPTZ '2000-01-01 00:00:00+00' WHERE id = $1`, [prepared.job.id]);
    assert.equal((await service.processJob(prepared.job.id)).outcome, "dead_letter");
    const result = await database.pool.query(`SELECT status, attempt_count FROM media_processing_jobs WHERE id = $1`, [prepared.job.id]);
    assert.deepEqual(result.rows[0], { status: "dead_letter", attempt_count: 2 });
  });

  it("quarantines invalid signatures and deletes expired bytes without deleting messages", async () => {
    const fixture = await insertVoiceMessage(database, "quarantine");
    const service = createMediaProcessingService({
      pool: database.pool,
      repositories,
      config,
      storage,
      source: { open: async () => ({ stream: Readable.from([Buffer.from("MZ-not-media")]), declaredMimeType: "audio/ogg", filename: "voice.ogg", durationMs: 1_000 }) },
      transcriptionProvider: createFakeTranscriptionProvider(),
      imageDescriptionProvider: createFakeImageDescriptionProvider(),
    });
    const prepared = await service.prepareInboundMessage({ message: { id: fixture.messageId, contentType: "voice" }, declaredMimeType: "audio/ogg" });
    assert.equal((await service.processJob(prepared.job.id)).outcome, "quarantined");
    const status = await database.pool.query(`SELECT processing_status FROM media_assets WHERE id = $1`, [prepared.asset.id]);
    assert.equal(status.rows[0].processing_status, "quarantined");

    await database.pool.query(`UPDATE media_assets SET created_at = now() - interval '2 minutes', expires_at = now() - interval '1 minute' WHERE id = $1`, [prepared.asset.id]);
    const deletion = createMediaDeletionService({ repositories, storage });
    const retention = createMediaRetentionService({ repositories, deletionService: deletion });
    const outcome = await retention.expire({ limit: 10 });
    assert.equal(outcome.inspected, 1);
    const final = await database.pool.query(`SELECT processing_status, deleted_at FROM media_assets WHERE id = $1`, [prepared.asset.id]);
    assert.equal(final.rows[0].processing_status, "deleted");
    const message = await database.pool.query(`SELECT COUNT(*)::integer AS count FROM messages WHERE id = $1`, [fixture.messageId]);
    assert.equal(message.rows[0].count, 1);
  });
});
