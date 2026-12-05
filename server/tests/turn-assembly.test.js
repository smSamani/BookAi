import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveTurnAssemblyConfig, TurnAssemblyConfigurationError } from "../config/turnAssembly.js";
import { enqueueTurnFinalization, parseTurnAssemblyJobData, turnAssemblyJobId } from "../queues/turnAssemblyJobs.js";
import { createTurnAssemblyService } from "../services/turnAssembly.js";

const ids = {
  turn: "11111111-1111-4111-8111-111111111111",
  conversation: "22222222-2222-4222-8222-222222222222",
  batch: "33333333-3333-4333-8333-333333333333",
  text: "44444444-4444-4444-8444-444444444444",
  voice: "55555555-5555-4555-8555-555555555555",
  image: "66666666-6666-4666-8666-666666666666",
  voiceAsset: "77777777-7777-4777-8777-777777777777",
  imageAsset: "88888888-8888-4888-8888-888888888888",
  transcript: "99999999-9999-4999-8999-999999999999",
  description: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  generatedA: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  generatedB: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};
const at = "2026-08-06T10:00:00.000Z";

function turn(overrides = {}) {
  return {
    id: ids.turn,
    conversationId: ids.conversation,
    processingBatchId: ids.batch,
    status: "collecting",
    firstMessageAt: at,
    lastMessageAt: at,
    quietWindowUntil: "2026-08-06T10:00:03.000Z",
    maximumWaitUntil: "2026-08-06T10:00:18.000Z",
    presenceExtensionUntil: null,
    latestPresenceKind: null,
    latestPresenceAt: null,
    mediaWaitUntil: null,
    finalizationReason: null,
    version: 0,
    failureCode: null,
    createdAt: at,
    updatedAt: at,
    readyAt: null,
    processingStartedAt: null,
    completedAt: null,
    ...overrides,
  };
}

function message(id, contentType, body, createdAt = at, overrides = {}) {
  return {
    id,
    conversationId: ids.conversation,
    channel: "whatsapp",
    direction: "inbound",
    contentType,
    senderType: "customer",
    body,
    metadata: {},
    replyToMessageId: null,
    createdAt,
    status: "received",
    ...overrides,
  };
}

function fakeQueueRuntime() {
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

function fakeRepository({ current = null, attachResult, finalizeResult, context = { turn: turn(), messages: [] } } = {}) {
  const repository = {
    async findCollectingByConversation() { return current; },
    async loadContext() { return context; },
    async turnContainsMessage() { return false; },
    async attachMessage() { return attachResult || { outcome: "attached", turn: turn() }; },
    async recordPresence() { return { outcome: "recorded", turn: turn({ quietWindowUntil: "2026-08-06T10:00:06.000Z" }) }; },
    async finalizeIfEligible(_id, options) {
      assert.equal(typeof options.projectParts, "function");
      return finalizeResult || { outcome: "finalized", turn: turn({ status: "ready" }), parts: [] };
    },
    async listDue() { return []; },
    async listUnassignedInbound() { return []; },
  };
  repository.__context = context;
  return repository;
}

function serviceFixture(repository, queueRuntime = fakeQueueRuntime()) {
  const config = resolveTurnAssemblyConfig({
    env: {
      NODE_ENV: "test",
      TURN_ASSEMBLY_ENABLED: "true",
      TURN_PRESENCE_ENABLED: "true",
      TEST_REDIS_URL: "redis://fixture:fixture@127.0.0.1:6379/15",
      QUEUE_ENABLED: "true",
      QUEUE_NAMESPACE: "ifixnow-test-turns",
    },
    driver: "postgres",
    queue: { enabled: true },
  });
  let generatedIndex = 0;
  return createTurnAssemblyService({
    pool: { connect() {} },
    repositories: {
      normalizedTurnRepository: repository,
      messageRepository: { async findMessageById() { return message(ids.text, "text", "hello"); } },
    },
    queueRuntime,
    config,
    clock: () => new Date(at),
    randomUuid: () => [ids.generatedA, ids.generatedB][generatedIndex++] || ids.generatedB,
  });
}

describe("P5-T01D turn assembly configuration and queue boundary", () => {
  it("is disabled by default and validates bounded successor settings", () => {
    const disabled = resolveTurnAssemblyConfig({ env: { NODE_ENV: "development" }, driver: "json", queue: { enabled: false } });
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.presenceEnabled, false);
    assert.throws(() => resolveTurnAssemblyConfig({
      env: { TURN_ASSEMBLY_ENABLED: "true", TURN_MAXIMUM_WAIT_MS: "1000", TURN_MEDIA_QUIET_WINDOW_MS: "2000" },
      driver: "postgres",
      queue: { enabled: true },
    }), TurnAssemblyConfigurationError);
  });

  it("uses trusted server receipt time for presence freshness", async () => {
    let repositoryInput;
    const repository = fakeRepository();
    repository.recordPresence = async (input) => {
      repositoryInput = input;
      return { outcome: "ignored", reason: "stale" };
    };
    const service = serviceFixture(repository);
    await service.recordPresence({
      conversationId: ids.conversation,
      kind: "typing",
      providerOccurredAt: "2020-01-01T00:00:00.000Z",
      receivedAt: new Date(at),
    });
    assert.equal(repositoryInput.receivedAt.toISOString(), at);
  });

  it("uses only an opaque turn ID in a stable delayed job", async () => {
    const queue = fakeQueueRuntime();
    await enqueueTurnFinalization({ queueRuntime: queue, normalizedTurnId: ids.turn, delay: 250 });
    assert.equal(queue.jobs[0].name, "turn-assembly");
    assert.equal(queue.jobs[0].jobName, "finalize-turn");
    assert.deepEqual(queue.jobs[0].data, { normalizedTurnId: ids.turn });
    assert.equal(queue.jobs[0].options.jobId, turnAssemblyJobId(ids.turn));
    assert.equal(parseTurnAssemblyJobData({ normalizedTurnId: ids.turn, text: "forbidden" }), undefined);
  });
});

describe("P5-T01D normalized projection", () => {
  it("keeps original voice and image parts and adds separately linked safe results", async () => {
    const repository = fakeRepository({
      context: {
        turn: turn(),
        messages: [
          { message: message(ids.voice, "voice", "", at), position: 0, asset: { id: ids.voiceAsset, contentType: "voice", detectedMimeType: "audio/ogg", sizeBytes: 100, durationMs: 2_000, processingStatus: "completed" }, job: { status: "completed" }, result: { id: ids.transcript, resultType: "transcription", result: { text: "hello", language: "en", confidence: 1, processingVersion: "media-v1" } } },
          { message: message(ids.image, "image", "screen caption", "2026-08-06T10:00:01.000Z"), position: 1, asset: { id: ids.imageAsset, contentType: "image", detectedMimeType: "image/jpeg", sizeBytes: 200, width: 800, height: 600, processingStatus: "completed" }, job: { status: "completed" }, result: { id: ids.description, resultType: "image_description", result: { summary: "visible screen", visibleDamageCategories: ["crack"], deviceCategory: "phone", requiresClarification: true, processingVersion: "media-v1" } } },
        ],
      },
    });
    const service = serviceFixture(repository);
    const parts = await service.projectParts(repositoryContext(repository));
    assert.deepEqual(parts.map((part) => part.type), ["voice", "voice_transcript", "image", "image_description"]);
    assert.equal(parts[1].contract.sourcePartId, ids.voice);
    assert.equal(parts[3].contract.sourcePartId, ids.image);
    assert.equal(parts[2].contract.caption, "screen caption");
    assert.doesNotMatch(JSON.stringify(parts), /externalMessageId|providerPayload|token|secret/);
  });

  it("preserves message order instead of media completion order", async () => {
    const repository = fakeRepository({
      context: {
        turn: turn(),
        messages: [
          { message: message(ids.image, "image", "first", "2026-08-06T10:00:00.000Z"), position: 0, asset: { id: ids.imageAsset, contentType: "image", detectedMimeType: "image/jpeg", sizeBytes: 1, processingStatus: "completed" }, job: { status: "completed" }, result: { id: ids.description, resultType: "image_description", result: { summary: "", visibleDamageCategories: [], deviceCategory: null, requiresClarification: false, processingVersion: "media-v1" } } },
          { message: message(ids.voice, "voice", "", "2026-08-06T10:00:01.000Z"), position: 1, asset: { id: ids.voiceAsset, contentType: "voice", detectedMimeType: "audio/ogg", sizeBytes: 1, durationMs: 1, processingStatus: "completed" }, job: { status: "completed" }, result: { id: ids.transcript, resultType: "transcription", result: { text: "second", language: "en", confidence: 1, processingVersion: "media-v1" } } },
        ],
      },
    });
    const parts = await serviceFixture(repository).projectParts(repositoryContext(repository));
    assert.deepEqual(parts.map((part) => part.contract.arrivedAt), [at, at, "2026-08-06T10:00:01.000Z", "2026-08-06T10:00:01.000Z"]);
  });
});

function repositoryContext(repository) {
  return repository.__context || undefined;
}
