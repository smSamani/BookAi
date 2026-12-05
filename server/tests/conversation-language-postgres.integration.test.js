import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createConversationLanguageService } from "../services/conversationLanguageService.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";

const availability = await probeTestDatabase();
const START = new Date("2026-08-09T10:00:00.000Z");

function at(offset = 0) {
  return new Date(START.getTime() + offset).toISOString();
}

function turn(conversationId, text) {
  return normalizeInboundMessage({
    turnId: randomUUID(),
    conversationId,
    processingBatchId: randomUUID(),
    channel: "whatsapp",
    createdAt: at(),
    part: {
      id: randomUUID(),
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: at(),
      replyReference: null,
      metadata: {},
      text,
    },
  });
}

async function createConversation(repositories, label) {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    channel: "whatsapp",
    externalUserId: `p6-t07-${label}-${randomUUID()}`,
    customerId: null,
    channelMetadata: { fixture: true, task: "p6-t07" },
  });
  const result = await repositories.conversationRepository.findOrCreateActiveConversation({
    channelIdentityId: identity.identity.id,
    customerId: null,
    createdAt: at(),
    updatedAt: at(),
  });
  return result.conversation.id;
}

describe("P6-T07 PostgreSQL conversation language persistence", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe TEST_DATABASE_URL unavailable"}`,
}, () => {
  let database;
  let repositories;

  before(async () => {
    database = await createIsolatedTestDatabase();
    repositories = createPostgresRepositories({ pool: database.pool });
  });

  after(async () => {
    await database?.cleanup();
  });

  test("survives service restart, preserves neutral turns, and is idempotent", async () => {
    const conversationId = await createConversation(repositories, "restart");
    const firstService = createConversationLanguageService({ repository: repositories.conversationRepository, clock: () => new Date(at(1)) });
    const first = await firstService.resolveForTurn({ conversationId, normalizedTurn: turn(conversationId, "Türkçe lütfen"), now: at(1) });
    assert.equal(first.policy.locale, "tr");
    assert.equal((await repositories.conversationRepository.findConversationById(conversationId)).language, "tr");

    const restarted = createConversationLanguageService({ repository: repositories.conversationRepository, clock: () => new Date(at(2)) });
    const neutral = await restarted.resolveForTurn({ conversationId, normalizedTurn: turn(conversationId, "iPhone 15"), now: at(2) });
    assert.equal(neutral.policy.locale, "tr");
    assert.equal(neutral.persisted, false);
    const duplicate = await restarted.resolveForTurn({ conversationId, normalizedTurn: turn(conversationId, "Türkçe lütfen"), now: at(3) });
    assert.equal(duplicate.changed, false);
    assert.equal(duplicate.persisted, false);
    assert.equal((await repositories.conversationRepository.findConversationById(conversationId)).language, "tr");
  });

  test("keeps two customer conversations isolated and enforces compare-and-set", { timeout: 15_000 }, async () => {
    const firstId = await createConversation(repositories, "tr");
    const secondId = await createConversation(repositories, "en");
    const service = createConversationLanguageService({ repository: repositories.conversationRepository });
    await Promise.all([
      service.resolveForTurn({ conversationId: firstId, normalizedTurn: turn(firstId, "merhaba") }),
      service.resolveForTurn({ conversationId: secondId, normalizedTurn: turn(secondId, "hello") }),
    ]);
    assert.equal((await repositories.conversationRepository.findConversationById(firstId)).language, "tr");
    assert.equal((await repositories.conversationRepository.findConversationById(secondId)).language, "en");

    const raceId = await createConversation(repositories, "race");
    // Both writes must be based on the same persisted snapshot; scheduling
    // Promise.all alone does not guarantee this overlap under CI load.
    const repository = repositories.conversationRepository;
    const barrier = Promise.withResolvers();
    let arrivals = 0;
    const racingService = createConversationLanguageService({ repository: {
      findConversationById: (...args) => repository.findConversationById(...args),
      async updateConversationLanguage(...args) {
        if (++arrivals === 2) barrier.resolve();
        await barrier.promise;
        return repository.updateConversationLanguage(...args);
      },
    } });
    const race = await Promise.allSettled([
      racingService.resolveForTurn({ conversationId: raceId, normalizedTurn: turn(raceId, "English please"), now: at(10) }),
      racingService.resolveForTurn({ conversationId: raceId, normalizedTurn: turn(raceId, "Türkçe lütfen"), now: at(10) }),
    ]);
    assert.equal(race.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(race.filter((item) => item.status === "rejected").length, 1);
    assert.equal(race.find((item) => item.status === "rejected").reason.code, "LANGUAGE_POLICY_CONTEXT_CONFLICT");
  });
});
