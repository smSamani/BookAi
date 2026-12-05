import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { ConversationLanguageError, createConversationLanguageService } from "../services/conversationLanguageService.js";

const timestamp = "2026-08-09T10:00:00.000Z";

function turn(text, conversationId) {
  return normalizeInboundMessage({
    turnId: randomUUID(),
    conversationId,
    processingBatchId: randomUUID(),
    channel: "whatsapp",
    createdAt: timestamp,
    part: {
      id: randomUUID(),
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: timestamp,
      replyReference: null,
      metadata: {},
      text,
    },
  });
}

function fixtureRepository(conversations) {
  const values = new Map(conversations.map((conversation) => [conversation.id, structuredClone(conversation)]));
  return {
    async findConversationById(id) {
      return values.has(id) ? structuredClone(values.get(id)) : undefined;
    },
    async updateConversationLanguage(id, { locale, expectedUpdatedAt, updatedAt }) {
      const current = values.get(id);
      if (!current) return undefined;
      if (current.updatedAt !== expectedUpdatedAt) throw Object.assign(new Error("conflict"), { code: "repository_conflict" });
      const next = { ...current, language: locale, updatedAt };
      values.set(id, next);
      return structuredClone(next);
    },
    read(id) {
      return structuredClone(values.get(id));
    },
  };
}

function conversation(id, language = null) {
  return {
    id,
    customerId: null,
    channelIdentityId: randomUUID(),
    status: "active",
    language,
    activeIntent: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    closedAt: null,
  };
}

describe("P6-T07 conversation language persistence", () => {
  test("persists language at conversation scope without booking draft changes", async () => {
    const id = randomUUID();
    const repository = fixtureRepository([conversation(id)]);
    const service = createConversationLanguageService({ repository, clock: () => new Date("2026-08-09T10:00:01.000Z") });
    const first = await service.resolveForTurn({ conversationId: id, normalizedTurn: turn("Türkçe lütfen", id) });
    assert.equal(first.policy.locale, "tr");
    assert.equal(first.persisted, true);
    assert.equal(repository.read(id).language, "tr");
    assert.equal(Object.hasOwn(first, "draftVersion"), false);

    const neutral = await service.resolveForTurn({ conversationId: id, normalizedTurn: turn("iPhone 15", id), now: "2026-08-09T10:00:02.000Z" });
    assert.equal(neutral.policy.locale, "tr");
    assert.equal(neutral.persisted, false);
    assert.equal(repository.read(id).language, "tr");

    const switched = await service.resolveForTurn({ conversationId: id, normalizedTurn: turn("English please", id), now: "2026-08-09T10:00:03.000Z" });
    assert.equal(switched.policy.locale, "en");
    assert.equal(switched.changed, true);
    assert.equal(repository.read(id).language, "en");
  });

  test("isolates conversations and rejects stale concurrent language updates", async () => {
    const firstId = randomUUID();
    const secondId = randomUUID();
    const raceId = randomUUID();
    const repository = fixtureRepository([conversation(firstId), conversation(secondId), conversation(raceId)]);
    const service = createConversationLanguageService({ repository });
    await Promise.all([
      service.resolveForTurn({ conversationId: firstId, normalizedTurn: turn("Türkçe lütfen", firstId) }),
      service.resolveForTurn({ conversationId: secondId, normalizedTurn: turn("English please", secondId) }),
    ]);
    assert.equal(repository.read(firstId).language, "tr");
    assert.equal(repository.read(secondId).language, "en");

    const initial = repository.read(raceId);
    const race = await Promise.allSettled([
      service.resolveForTurn({ conversationId: raceId, normalizedTurn: turn("English please", raceId), now: "2026-08-09T10:00:04.000Z" }),
      service.resolveForTurn({ conversationId: raceId, normalizedTurn: turn("Türkçe lütfen", raceId), now: "2026-08-09T10:00:04.000Z" }),
    ]);
    assert.equal(race.filter((item) => item.status === "fulfilled").length, 1);
    const rejected = race.find((item) => item.status === "rejected");
    assert.ok(rejected?.reason instanceof ConversationLanguageError);
    assert.equal(rejected.reason.code, "LANGUAGE_POLICY_CONTEXT_CONFLICT");
    assert.equal(rejected.reason.retryable, true);
    assert.equal(repository.read(raceId).updatedAt !== initial.updatedAt, true);
  });
});
