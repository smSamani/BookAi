import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { resolveTurnAssemblyConfig } from "../config/turnAssembly.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createTurnAssemblyService } from "../services/turnAssembly.js";

const availability = await probeTestDatabase();
const BASE_TIME = new Date("2026-08-06T10:00:00.000Z");

function queueFixture() {
  const jobs = [];
  return {
    jobs,
    async assertReady() { return { ready: true }; },
    getQueue() { return { async getJob() { return undefined; } }; },
    async addJob(name, jobName, data, options) {
      jobs.push({ name, jobName, data, options });
      return jobs.at(-1);
    },
  };
}

function assemblyConfig() {
  return resolveTurnAssemblyConfig({
    env: {
      NODE_ENV: "test",
      TURN_ASSEMBLY_ENABLED: "true",
      TURN_PRESENCE_ENABLED: "true",
      TEST_REDIS_URL: "redis://127.0.0.1:6379/15",
      QUEUE_ENABLED: "true",
      QUEUE_NAMESPACE: "ifixnow-p5t01d-fixture",
    },
    driver: "postgres",
    queue: { enabled: true },
  });
}

async function seedConversation(repositories, label) {
  const identityResult = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p5t01d-${label}-${randomUUID()}`,
    channelMetadata: { fixture: true, task: "p5-t01d" },
    createdAt: BASE_TIME,
    lastSeenAt: BASE_TIME,
  });
  const conversationResult = await repositories.conversationRepository.findOrCreateActiveConversation({
    customerId: null,
    channelIdentityId: identityResult.identity.id,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  });
  return { identity: identityResult.identity, conversation: conversationResult.conversation };
}

async function addInbound(repositories, fixture, { contentType = "text", body = "hello", createdAt = BASE_TIME, replyToMessageId = null, metadata = {} } = {}) {
  const result = await repositories.messageRepository.createInboundMessageIdempotent({
    id: randomUUID(),
    conversationId: fixture.conversation.id,
    channel: "whatsapp",
    direction: "inbound",
    contentType,
    senderType: "customer",
    senderRole: "customer",
    senderChannelIdentityId: fixture.identity.id,
    body: contentType === "text" ? body : body || "",
    sanitizedText: body || undefined,
    metadata,
    externalMessageId: `p5t01d-${randomUUID()}`,
    replyToMessageId,
    status: "received",
    createdAt,
    updatedAt: createdAt,
  });
  return result.message;
}

function createAssembly(database, repositories, queueRuntime = queueFixture()) {
  return {
    service: createTurnAssemblyService({
      pool: database.pool,
      repositories,
      queueRuntime,
      config: assemblyConfig(),
      clock: () => BASE_TIME,
    }),
    queueRuntime,
  };
}

async function attach(repository, message, now = message.createdAt, overrides = {}) {
  return repository.attachMessage({
    messageId: message.id,
    conversationId: message.conversationId,
    textQuietWindowMs: 2_500,
    mediaQuietWindowMs: 6_500,
    maximumWaitMs: 18_000,
    maxMessages: 32,
    now,
    ...overrides,
  });
}

describe("P5-T01D PostgreSQL normalized turn assembly", { skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}` }, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  it("keeps membership in arrival order, bounds presence, and finalizes exactly once", async () => {
    const fixture = await seedConversation(repositories, "ordering");
    const first = await addInbound(repositories, fixture, { body: "first" });
    const second = await addInbound(repositories, fixture, {
      body: "second",
      createdAt: new Date(BASE_TIME.getTime() + 1_000),
      replyToMessageId: first.id,
    });
    const repository = repositories.normalizedTurnRepository;
    const firstAttach = await attach(repository, first);
    const secondAttach = await attach(repository, second, new Date(BASE_TIME.getTime() + 1_000));
    assert.equal(firstAttach.outcome, "attached");
    assert.equal(secondAttach.outcome, "attached");
    assert.equal(secondAttach.turn.id, firstAttach.turn.id);

    const context = await repository.loadContext(firstAttach.turn.id);
    assert.deepEqual(context.messages.map(({ message, position }) => [message.id, position]), [[first.id, 0], [second.id, 1]]);
    assert.equal(context.messages[1].message.replyToMessageId, first.id);

    const presence = await repository.recordPresence({
      conversationId: fixture.conversation.id,
      kind: "typing",
      receivedAt: new Date(BASE_TIME.getTime() + 2_000),
      freshnessMs: 3_000,
      extensionMs: 2_500,
      now: new Date(BASE_TIME.getTime() + 2_000),
    });
    assert.equal(presence.outcome, "recorded");
    assert.equal(new Date(presence.turn.quietWindowUntil).getTime(), BASE_TIME.getTime() + 4_500);

    const stale = await repository.recordPresence({
      conversationId: fixture.conversation.id,
      kind: "recording",
      receivedAt: new Date(BASE_TIME.getTime() - 10_000),
      freshnessMs: 3_000,
      extensionMs: 2_500,
      now: new Date(BASE_TIME.getTime() + 2_000),
    });
    assert.deepEqual(stale, { outcome: "ignored", reason: "stale" });

    const capped = await repository.recordPresence({
      conversationId: fixture.conversation.id,
      kind: "recording",
      receivedAt: new Date(BASE_TIME.getTime() + 17_000),
      freshnessMs: 3_000,
      extensionMs: 2_500,
      now: new Date(BASE_TIME.getTime() + 17_000),
    });
    assert.equal(new Date(capped.turn.quietWindowUntil).getTime(), BASE_TIME.getTime() + 18_000);
    assert.ok(new Date(capped.turn.quietWindowUntil) <= new Date(capped.turn.maximumWaitUntil));

    const { service } = createAssembly(database, repositories);
    const finalized = await repository.finalizeIfEligible(firstAttach.turn.id, {
      now: new Date(BASE_TIME.getTime() + 18_001),
      mediaProcessingGraceMs: 5_000,
      projectParts: (value) => service.projectParts(value),
    });
    assert.equal(finalized.outcome, "finalized");
    assert.equal(finalized.turn.status, "ready");
    assert.equal((await repository.listParts(firstAttach.turn.id)).length, 2);
    assert.equal((await repository.finalizeIfEligible(firstAttach.turn.id, {
      now: new Date(BASE_TIME.getTime() + 18_002),
      mediaProcessingGraceMs: 5_000,
      projectParts: (value) => service.projectParts(value),
    })).outcome, "already_finalized");

    const late = await addInbound(repositories, fixture, { body: "late", createdAt: new Date(BASE_TIME.getTime() + 20_000) });
    const lateAttach = await attach(repository, late, new Date(BASE_TIME.getTime() + 20_000));
    assert.equal(lateAttach.outcome, "attached");
    assert.notEqual(lateAttach.turn.id, firstAttach.turn.id);
    assert.equal((await repository.listParts(firstAttach.turn.id)).length, 2);
  });

  it("serializes concurrent attachment and keeps media readiness bounded", async () => {
    const fixture = await seedConversation(repositories, "concurrency");
    const first = await addInbound(repositories, fixture, { body: "concurrent" });
    const repository = repositories.normalizedTurnRepository;
    const outcomes = await Promise.all([attach(repository, first), attach(repository, first)]);
    assert.deepEqual(outcomes.map((value) => value.outcome).sort(), ["already_attached", "attached"]);
    const turnId = outcomes.find((value) => value.turn)?.turn.id;
    assert.equal((await repository.loadContext(turnId)).messages.length, 1);

    const mediaFixture = await seedConversation(repositories, "media");
    const media = await addInbound(repositories, mediaFixture, {
      contentType: "voice",
      body: "",
      createdAt: new Date(BASE_TIME.getTime() + 30_000),
      metadata: { mediaMimeType: "audio/ogg", filename: "voice.ogg" },
    });
    const mediaAttach = await attach(repository, media, new Date(BASE_TIME.getTime() + 30_000));
    const assetId = randomUUID();
    const jobId = randomUUID();
    await database.pool.query(
      `INSERT INTO media_assets (id, message_id, content_type, declared_mime_type, storage_provider, storage_reference, processing_status, policy_version, created_at, updated_at, expires_at)
       VALUES ($1, $2, 'voice', 'audio/ogg', 'local', $3, 'processing', 'media-v1', $4, $4, $5)`,
      [assetId, media.id, `media/${assetId}.bin`, new Date(BASE_TIME.getTime() + 30_000), new Date(BASE_TIME.getTime() + 90_000)],
    );
    await database.pool.query(
      `INSERT INTO media_processing_jobs (id, media_asset_id, job_type, status, idempotency_key, attempt_count, max_attempts, available_at, processing_version, created_at, updated_at)
       VALUES ($1, $2, 'process_media', 'processing', $3, 1, 3, $4, 'media-v1', $4, $4)`,
      [jobId, assetId, `media:${assetId}:process_media`, new Date(BASE_TIME.getTime() + 30_000)],
    );
    const { service } = createAssembly(database, repositories);
    const pending = await repository.finalizeIfEligible(mediaAttach.turn.id, {
      now: new Date(BASE_TIME.getTime() + 37_000),
      mediaProcessingGraceMs: 5_000,
      projectParts: (value) => service.projectParts(value),
    });
    assert.equal(pending.outcome, "media_pending");
    assert.ok(new Date(pending.wakeAt) <= new Date(mediaAttach.turn.maximumWaitUntil));

    const resultId = randomUUID();
    await database.pool.query(
      "UPDATE media_assets SET processing_status = 'completed', updated_at = $2 WHERE id = $1",
      [assetId, new Date(BASE_TIME.getTime() + 37_001)],
    );
    await database.pool.query(
      "UPDATE media_processing_jobs SET status = 'completed', completed_at = $2, updated_at = $2 WHERE id = $1",
      [jobId, new Date(BASE_TIME.getTime() + 37_001)],
    );
    await database.pool.query(
      `INSERT INTO media_processing_results (id, media_asset_id, job_id, result_type, result_json, provider_name, processing_version, language, confidence)
       VALUES ($1, $2, $3, 'transcription', $4::jsonb, 'fake', 'media-v1', 'en', 1.0)`,
      [resultId, assetId, jobId, JSON.stringify({ text: "voice text", processingVersion: "media-v1" })],
    );
    const completed = await repository.finalizeIfEligible(mediaAttach.turn.id, {
      now: new Date(BASE_TIME.getTime() + 43_000),
      mediaProcessingGraceMs: 5_000,
      projectParts: (value) => service.projectParts(value),
    });
    assert.equal(completed.outcome, "finalized");
    assert.deepEqual((await repository.listParts(mediaAttach.turn.id)).map((part) => part.type), ["voice", "voice_transcript"]);

    const failedFixture = await seedConversation(repositories, "failed-media");
    const failedMedia = await addInbound(repositories, failedFixture, {
      contentType: "voice",
      body: "",
      createdAt: new Date(BASE_TIME.getTime() + 50_000),
      metadata: { mediaMimeType: "audio/ogg" },
    });
    const failedAttach = await attach(repository, failedMedia, new Date(BASE_TIME.getTime() + 50_000));
    const failedAssetId = randomUUID();
    const failedJobId = randomUUID();
    await database.pool.query(
      `INSERT INTO media_assets (id, message_id, content_type, declared_mime_type, processing_status, quarantine_code, policy_version, created_at, updated_at, expires_at)
       VALUES ($1, $2, 'voice', 'audio/ogg', 'quarantined', 'provider_failed', 'media-v1', $3, $3, $4)`,
      [failedAssetId, failedMedia.id, new Date(BASE_TIME.getTime() + 50_000), new Date(BASE_TIME.getTime() + 90_000)],
    );
    await database.pool.query(
      `INSERT INTO media_processing_jobs (id, media_asset_id, job_type, status, idempotency_key, attempt_count, max_attempts, available_at, processing_version, error_code, created_at, updated_at)
       VALUES ($1, $2, 'process_media', 'dead_letter', $3, 3, 3, $4, 'media-v1', 'provider_failed', $4, $4)`,
      [failedJobId, failedAssetId, `media:${failedAssetId}:process_media`, new Date(BASE_TIME.getTime() + 50_000)],
    );
    const failedFinal = await repository.finalizeIfEligible(failedAttach.turn.id, {
      now: new Date(BASE_TIME.getTime() + 57_000),
      mediaProcessingGraceMs: 5_000,
      projectParts: (value) => service.projectParts(value),
    });
    assert.equal(failedFinal.outcome, "finalized");
    assert.deepEqual((await repository.listParts(failedAttach.turn.id)).map((part) => part.type), ["voice"]);
  });
});
