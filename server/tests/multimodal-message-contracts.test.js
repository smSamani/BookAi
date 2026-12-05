import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_METADATA_BYTES,
  NORMALIZED_PART_TYPES,
  normalizeInboundMessage,
  normalizeInboundMessages,
  normalizedMetadataSchema,
  normalizedTurnPartSchema,
  normalizedTurnSchema,
} from "../../shared/contracts/index.js";
import { normalizePersistedInboundMessage } from "../services/multimodalMessageNormalizer.js";

const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
  "55555555-5555-4555-8555-555555555555",
  "66666666-6666-4666-8666-666666666666",
  "77777777-7777-4777-8777-777777777777",
  "88888888-8888-4888-8888-888888888888",
  "99999999-9999-4999-8999-999999999999",
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
];

const [turnId, conversationId, batchId, partId, replyMessageId, replyPartId, mediaId] = ids;
const timestamp = "2026-08-05T12:00:00+01:00";

function textInput(overrides = {}) {
  return {
    turnId,
    conversationId,
    processingBatchId: batchId,
    channel: "whatsapp",
    createdAt: timestamp,
    metadata: { zeta: "last", alpha: "first" },
    part: {
      id: partId,
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: timestamp,
      text: "Please check my screen.",
      metadata: { zeta: "last", alpha: "first" },
    },
    ...overrides,
  };
}

function baseTurn(parts) {
  return {
    id: turnId,
    conversationId,
    processingBatchId: batchId,
    parts,
    createdAt: "2026-08-05T11:00:00.000Z",
    replyReference: null,
    languageHint: null,
    channel: "whatsapp",
    metadata: {},
  };
}

function part(type, id, sequence, arrivalOrder, fields = {}) {
  return {
    id,
    type,
    sequence,
    arrivalOrder,
    arrivedAt: new Date(Date.parse("2026-08-05T12:00:00.000Z") + sequence * 1_000).toISOString(),
    metadata: {},
    ...fields,
  };
}

describe("P5-T01B multimodal message contracts", () => {
  it("normalizes a text message into one canonical turn without business meaning", () => {
    const turn = normalizeInboundMessage({ ...textInput(), languageHint: "tr-TR" });
    assert.equal(turn.id, turnId);
    assert.equal(turn.conversationId, conversationId);
    assert.equal(turn.processingBatchId, batchId);
    assert.equal(turn.channel, "whatsapp");
    assert.equal(turn.parts.length, 1);
    assert.equal(turn.parts[0].type, "text");
    assert.equal(turn.parts[0].text, "Please check my screen.");
    assert.equal(turn.createdAt, "2026-08-05T11:00:00.000Z");
    assert.equal(turn.parts[0].arrivedAt, "2026-08-05T11:00:00.000Z");
    assert.equal(turn.languageHint, "tr-TR");
    assert.deepEqual(Object.keys(turn.metadata), ["alpha", "zeta"]);
    assert.equal("booking" in turn, false);
    assert.equal("intent" in turn, false);
  });

  it("keeps consecutive messages as independent turns and preserves caller order", () => {
    const messages = normalizeInboundMessages([
      textInput({ turnId: ids[8], part: { ...textInput().part, id: ids[9], text: "First." } }),
      textInput({ turnId: ids[10], part: { ...textInput().part, id: ids[11], text: "Second." } }),
    ]);
    assert.equal(messages.length, 2);
    assert.deepEqual(messages.map((message) => message.parts[0].text), ["First.", "Second."]);
    assert.notEqual(messages[0].id, messages[1].id);
  });

  it("represents every supported part type with only its appropriate fields", () => {
    const fixtures = [
      part("text", ids[0], 0, 0, { text: "text" }),
      part("voice", ids[1], 1, 1, { mediaReference: mediaId, mimeType: "audio/ogg", size: 120, duration: 2.5 }),
      part("voice_transcript", ids[12], 2, 2, { sourcePartId: ids[1], processingVersion: "media-v1", text: "transcript", language: "en", confidence: 1 }),
      part("image", ids[2], 3, 3, { mediaReference: mediaId, mimeType: "image/jpeg", size: 120, width: 800, height: 600, caption: "Screen" }),
      part("image_description", ids[13], 4, 4, { sourcePartId: ids[2], processingVersion: "media-v1", summary: "screen", visibleDamageCategories: [], deviceCategory: "phone", requiresClarification: true }),
      part("document", ids[3], 5, 5, { mediaReference: mediaId, mimeType: "application/pdf", size: 120, filename: "receipt.pdf", caption: "Document" }),
      part("audio", ids[4], 6, 6, { mediaReference: mediaId, mimeType: "audio/mpeg", size: 120, duration: 4 }),
      part("video", ids[5], 7, 7, { mediaReference: mediaId, mimeType: "video/mp4", size: 120, duration: 5, caption: "Device" }),
      part("location", ids[6], 8, 8, { latitude: 41.0082, longitude: 28.9784 }),
      part("contact", ids[7], 9, 9, { displayName: "Repair shop" }),
      part("sticker", ids[8], 10, 10, { mediaReference: mediaId, mimeType: "image/webp", size: 120, emoji: "🙂" }),
      part("reaction", ids[9], 11, 11, { emoji: "👍" }),
      part("system", ids[10], 12, 12, { code: "message.received" }),
      part("unknown", ids[11], 13, 13, { mediaReference: null, mimeType: null, size: null }),
    ];
    assert.deepEqual(NORMALIZED_PART_TYPES, fixtures.map((entry) => entry.type));
    const result = normalizedTurnSchema.safeParse(baseTurn(fixtures));
    assert.equal(result.success, true, result.success ? "" : result.error.message);
    assert.equal("phone" in result.data.parts.find((entry) => entry.type === "contact"), false);
  });

  it("keeps voice metadata without inventing a transcript and image metadata without OCR", () => {
    const voice = normalizedTurnPartSchema.safeParse(part("voice", partId, 0, 0, {
      mediaReference: mediaId,
      mimeType: "AUDIO/OGG",
      size: 1024,
      duration: 8,
    }));
    assert.equal(voice.success, true);
    assert.equal(voice.data.mimeType, "audio/ogg");
    assert.equal("transcript" in voice.data, false);
    assert.equal(normalizedTurnPartSchema.safeParse({ ...voice.data, transcript: "generated" }).success, false);

    const image = normalizedTurnPartSchema.parse(part("image", partId, 0, 0, {
      mediaReference: mediaId,
      mimeType: "image/jpeg",
      size: 1024,
      caption: "Cracked screen",
    }));
    assert.equal(image.caption, "Cracked screen");
    assert.equal("ocr" in image, false);
    assert.equal(normalizedTurnPartSchema.safeParse({ ...image, ocr: "generated" }).success, false);
  });

  it("preserves only opaque internal reply references", () => {
    const turn = normalizeInboundMessage(textInput({
      replyReference: { messageId: replyMessageId, partId: replyPartId },
      part: { ...textInput().part, replyReference: { messageId: replyMessageId, partId: replyPartId } },
    }));
    assert.deepEqual(turn.replyReference, { messageId: replyMessageId, partId: replyPartId });
    assert.deepEqual(turn.parts[0].replyReference, { messageId: replyMessageId, partId: replyPartId });
    assert.equal(normalizedTurnPartSchema.safeParse({ ...turn.parts[0], replyReference: { externalMessageId: "provider-id" } }).success, false);
  });

  it("rejects invalid inputs without silently dropping contract fields", () => {
    assert.throws(() => normalizeInboundMessage({ ...textInput(), part: { ...textInput().part, text: "   " } }));
    assert.equal(normalizedTurnPartSchema.safeParse({
      ...part("voice", partId, 0, 0, { mediaReference: mediaId, mimeType: "not-a-mime", size: 1, duration: 1 }),
    }).success, false);
    assert.equal(normalizedTurnPartSchema.safeParse({ ...textInput().part, id: "not-a-uuid" }).success, false);
    assert.equal(normalizedTurnPartSchema.safeParse({ ...textInput().part, secret: "should fail" }).success, false);
  });

  it("rejects duplicate part IDs and any backward sequence, arrival order, or timestamp", () => {
    const duplicate = [
      part("text", ids[0], 0, 0, { text: "one" }),
      part("text", ids[0], 1, 1, { text: "two" }),
    ];
    assert.equal(normalizedTurnSchema.safeParse(baseTurn(duplicate)).success, false);

    const backward = [
      part("text", ids[0], 0, 0, { text: "one" }),
      part("text", ids[1], 0, 2, { text: "two" }),
    ];
    assert.equal(normalizedTurnSchema.safeParse(baseTurn(backward)).success, false);

    const timestampBackward = [
      part("text", ids[0], 0, 0, { text: "one" }),
      { ...part("text", ids[1], 1, 1, { text: "two" }), arrivedAt: "2026-08-05T11:59:59.000Z" },
    ];
    assert.equal(normalizedTurnSchema.safeParse(baseTurn(timestampBackward)).success, false);
  });

  it("bounds metadata and rejects prototype pollution, provider identifiers, and secrets", () => {
    const oversized = { description: "x".repeat(MAX_METADATA_BYTES) };
    assert.equal(normalizedMetadataSchema.safeParse(oversized).success, false);
    assert.equal(normalizedMetadataSchema.safeParse(JSON.parse('{"__proto__":{"polluted":true}}')).success, false);
    assert.equal(normalizedMetadataSchema.safeParse({ externalMessageId: "provider-message" }).success, false);
    assert.equal(normalizedMetadataSchema.safeParse({ authorization: "Bearer secret" }).success, false);
    assert.equal(normalizedMetadataSchema.safeParse({ note: "+901234567890" }).success, false);
    assert.equal(normalizedMetadataSchema.safeParse({ databaseUrl: "postgres://user:pass@host/db" }).success, false);
  });

  it("rejects raw provider-shaped objects at the normalization boundary", () => {
    const rawProviderInput = {
      ...textInput(),
      externalMessageId: "provider-message",
      providerPayload: { id: "provider" },
      phone: "+901234567890",
    };
    assert.throws(() => normalizeInboundMessage(rawProviderInput));
  });

  it("maps persisted records through a repository-safe boundary without copying provider fields", () => {
    const result = normalizePersistedInboundMessage({
      message: {
        id: partId,
        conversationId,
        channel: "whatsapp",
        contentType: "image",
        body: "A caption",
        mediaId: "provider-media-id",
        externalMessageId: "provider-message-id",
        replyToMessageId: "provider-reply-id",
        createdAt: "2026-08-05T12:00:00.000Z",
      },
      turnId,
      processingBatchId: batchId,
    });
    assert.equal(result.parts[0].type, "unknown");
    assert.equal(result.parts[0].mediaReference, null);
    assert.equal(result.parts[0].replyReference, null);
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes("provider-message-id"), false);
    assert.equal(serialized.includes("provider-media-id"), false);
    assert.equal(serialized.includes("externalMessageId"), false);
    assert.equal(serialized.includes("phone"), false);

    assert.throws(() => normalizePersistedInboundMessage({
      message: {
        id: partId,
        conversationId,
        direction: "outbound",
        channel: "whatsapp",
        contentType: "text",
        body: "should not cross the inbound boundary",
        createdAt: "2026-08-05T12:00:00.000Z",
      },
      turnId,
      processingBatchId: batchId,
    }));

    const safeMedia = normalizePersistedInboundMessage({
      message: {
        id: partId,
        conversationId,
        channel: "whatsapp",
        contentType: "image",
        body: "A caption",
        mediaId,
        createdAt: "2026-08-05T12:00:00.000Z",
      },
      turnId,
      processingBatchId: batchId,
    });
    assert.equal(safeMedia.parts[0].type, "image");
    assert.equal(safeMedia.parts[0].mediaReference, mediaId);
    assert.equal(safeMedia.parts[0].caption, "A caption");
  });
});
