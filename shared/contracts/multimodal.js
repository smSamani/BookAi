import { z } from "zod";
import { normalizedTurnCustomerLanguageSchema } from "./customerLanguage.js";

export const NORMALIZED_PART_TYPES = Object.freeze([
  "text",
  "voice",
  "voice_transcript",
  "image",
  "image_description",
  "document",
  "audio",
  "video",
  "location",
  "contact",
  "sticker",
  "reaction",
  "system",
  "unknown",
]);

export const NORMALIZED_CHANNELS = Object.freeze(["whatsapp", "telegram", "web"]);
export const MAX_NORMALIZED_PARTS = 64;
export const MAX_METADATA_KEYS = 32;
export const MAX_METADATA_BYTES = 8_192;
export const MAX_TEXT_LENGTH = 10_000;
export const MAX_FILENAME_LENGTH = 255;
export const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;
export const MAX_MEDIA_DURATION_SECONDS = 4 * 60 * 60;

const internalIdSchema = z.string().uuid();
const timestampSchema = z.iso.datetime({ offset: true });
const orderSchema = z.number().int().nonnegative().max(1_000_000);
const languageHintSchema = z.string().trim().min(2).max(35).regex(/^[a-z]{2,3}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/);
const nonBlankText = (max) => z.string().max(max).refine((value) => value.trim().length > 0, "Text must not be empty.");
const nullableText = (max) => nonBlankText(max).nullable().default(null);

const metadataKeyPattern = /^[a-z][a-z0-9._-]{0,63}$/;
const forbiddenMetadataKeyPattern = /(?:password|passwd|secret|token|api[-_]?key|authorization|cookie|credential|phone|external|provider|payload|raw|path|file|url|database|dsn|jid|chat|sender|recipient|whatsapp|telegram)/i;
const forbiddenMetadataValuePattern = /(?:https?|ftp|postgres(?:ql)?):\/\/|(?:api[-_]?key|access[-_]?token|authorization|password|private[-_]?key|client[-_]?secret)\s*[:=]|\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b|\b\d{10,15}\b|\+\d[\d\s().-]{7,}\d|\d+@(?:c\.us|g\.us|lid)\b|^(?:~|\/|[A-Za-z]:[\\/])/i;
function hasForbiddenControlCharacters(value) {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) return true;
  }
  return false;
}

const safeMetadataScalarSchema = z.union([
  z.string().max(512),
  z.boolean(),
  z.number().finite(),
  z.null(),
]);

const metadataRecordSchema = z.record(z.string(), safeMetadataScalarSchema);

export const normalizedMetadataSchema = z.unknown().superRefine((value, context) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    context.addIssue({ code: "custom", path: [], message: "Metadata must be a plain object." });
    return;
  }
  const keys = Object.keys(value);
  const parsed = metadataRecordSchema.safeParse(value);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
  if (keys.length > MAX_METADATA_KEYS) {
    context.addIssue({ code: "too_big", maximum: MAX_METADATA_KEYS, origin: "object", path: [], message: "Metadata has too many keys." });
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    context.addIssue({ code: "custom", path: [], message: "Metadata must be a plain object." });
  }
  for (const key of keys) {
    if (!metadataKeyPattern.test(key) || forbiddenMetadataKeyPattern.test(key)) {
      context.addIssue({ code: "custom", path: [key], message: "Metadata key is not allowed." });
    }
    const entry = value[key];
    if (typeof entry === "string" && (hasForbiddenControlCharacters(entry) || forbiddenMetadataValuePattern.test(entry))) {
      context.addIssue({ code: "custom", path: [key], message: "Metadata value contains a forbidden identifier or secret-like value." });
    }
    if (typeof entry === "number" && Number.isInteger(entry) && String(Math.abs(entry)).length >= 10) {
      context.addIssue({ code: "custom", path: [key], message: "Metadata must not contain identifier-sized numbers." });
    }
  }
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    context.addIssue({ code: "custom", path: [], message: "Metadata must be JSON serializable." });
    return;
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_METADATA_BYTES) {
    context.addIssue({ code: "too_big", maximum: MAX_METADATA_BYTES, origin: "string", path: [], message: "Metadata is too large." });
  }
}).transform((value) => Object.fromEntries(Object.entries(value)));

export const normalizedReplyReferenceSchema = z.strictObject({
  messageId: internalIdSchema,
  turnId: internalIdSchema.optional(),
  partId: internalIdSchema.optional(),
});

export const normalizedMimeTypeSchema = z.string()
  .trim()
  .max(255)
  .regex(/^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i, "Invalid MIME type.")
  .transform((value) => value.toLowerCase());

const safeFilenameSchema = z.string()
  .trim()
  .min(1)
  .max(MAX_FILENAME_LENGTH)
  .refine((value) => !hasForbiddenControlCharacters(value), "Filename contains control characters.")
  .refine((value) => !/[\\/]/.test(value), "Filename must not contain a path.")
  .refine((value) => ![".", ".."].includes(value), "Filename must not be a path marker.")
  .refine((value) => !forbiddenMetadataValuePattern.test(value), "Filename contains a forbidden value.");

const mediaReference = { mediaReference: internalIdSchema };
const generatedResultFields = {
  sourcePartId: internalIdSchema,
  processingVersion: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/),
};
const mediaFields = {
  mimeType: normalizedMimeTypeSchema,
  size: z.number().int().nonnegative().max(MAX_MEDIA_SIZE_BYTES),
  duration: z.number().finite().nonnegative().max(MAX_MEDIA_DURATION_SECONDS).nullable().default(null),
};
const basePartFields = {
  id: internalIdSchema,
  sequence: orderSchema.default(0),
  arrivalOrder: orderSchema.default(0),
  arrivedAt: timestampSchema,
  replyReference: normalizedReplyReferenceSchema.nullable().default(null),
  metadata: normalizedMetadataSchema.default({}),
};

export const normalizedTurnPartSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...basePartFields, type: z.literal("text"), text: nonBlankText(MAX_TEXT_LENGTH) }),
  z.strictObject({ ...basePartFields, type: z.literal("voice"), ...mediaReference, ...mediaFields }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("voice_transcript"),
    ...generatedResultFields,
    text: nonBlankText(MAX_TEXT_LENGTH),
    language: languageHintSchema.nullable().default(null),
    confidence: z.number().finite().min(0).max(1).nullable().default(null),
  }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("image"),
    ...mediaReference,
    mimeType: normalizedMimeTypeSchema,
    size: z.number().int().nonnegative().max(MAX_MEDIA_SIZE_BYTES),
    width: z.number().int().positive().max(100_000).nullable().default(null),
    height: z.number().int().positive().max(100_000).nullable().default(null),
    caption: nullableText(MAX_TEXT_LENGTH),
  }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("image_description"),
    ...generatedResultFields,
    summary: z.string().max(1_000),
    visibleDamageCategories: z.array(z.string().regex(/^[a-z][a-z0-9_.-]{0,48}$/)).max(4),
    deviceCategory: z.enum(["phone", "tablet", "laptop", "other", "unknown"]).nullable().default(null),
    requiresClarification: z.boolean(),
  }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("document"),
    ...mediaReference,
    mimeType: normalizedMimeTypeSchema,
    size: z.number().int().nonnegative().max(MAX_MEDIA_SIZE_BYTES),
    filename: safeFilenameSchema,
    caption: nullableText(MAX_TEXT_LENGTH),
  }),
  z.strictObject({ ...basePartFields, type: z.literal("audio"), ...mediaReference, ...mediaFields }),
  z.strictObject({ ...basePartFields, type: z.literal("video"), ...mediaReference, ...mediaFields, caption: nullableText(MAX_TEXT_LENGTH) }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("location"),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }),
  z.strictObject({ ...basePartFields, type: z.literal("contact"), displayName: nonBlankText(200) }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("sticker"),
    ...mediaReference,
    mimeType: normalizedMimeTypeSchema,
    size: z.number().int().nonnegative().max(MAX_MEDIA_SIZE_BYTES),
    emoji: nullableText(32),
  }),
  z.strictObject({ ...basePartFields, type: z.literal("reaction"), emoji: nonBlankText(32) }),
  z.strictObject({ ...basePartFields, type: z.literal("system"), code: z.string().trim().min(1).max(64).regex(/^[a-z][a-z0-9._-]*$/) }),
  z.strictObject({
    ...basePartFields,
    type: z.literal("unknown"),
    mediaReference: internalIdSchema.nullable().default(null),
    mimeType: normalizedMimeTypeSchema.nullable().default(null),
    size: z.number().int().nonnegative().max(MAX_MEDIA_SIZE_BYTES).nullable().default(null),
  }),
]);

function checkTurnOrdering(parts, context) {
  const ids = new Set();
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (ids.has(part.id)) context.addIssue({ code: "custom", path: ["parts", index, "id"], message: "Part IDs must be unique within a turn." });
    ids.add(part.id);
    if (index > 0) {
      const previous = parts[index - 1];
      if (part.sequence <= previous.sequence) {
        context.addIssue({ code: "custom", path: ["parts", index, "sequence"], message: "Part sequence must be strictly increasing." });
      }
      if (part.arrivalOrder <= previous.arrivalOrder) {
        context.addIssue({ code: "custom", path: ["parts", index, "arrivalOrder"], message: "Part arrival order must be strictly increasing." });
      }
      if (new Date(part.arrivedAt) < new Date(previous.arrivedAt)) {
        context.addIssue({ code: "custom", path: ["parts", index, "arrivedAt"], message: "Part arrival timestamps must not move backwards." });
      }
    }
  }
}

export const normalizedTurnSchema = z.strictObject({
  id: internalIdSchema,
  conversationId: internalIdSchema,
  processingBatchId: internalIdSchema,
  parts: z.array(normalizedTurnPartSchema).min(1).max(MAX_NORMALIZED_PARTS),
  createdAt: timestampSchema,
  replyReference: normalizedReplyReferenceSchema.nullable(),
  languageHint: languageHintSchema.nullable(),
  customerLanguage: normalizedTurnCustomerLanguageSchema.optional(),
  channel: z.enum(NORMALIZED_CHANNELS),
  metadata: normalizedMetadataSchema,
}).superRefine((value, context) => checkTurnOrdering(value.parts, context));

export const normalizedMessageInputSchema = z.strictObject({
  turnId: internalIdSchema,
  conversationId: internalIdSchema,
  processingBatchId: internalIdSchema,
  channel: z.enum(NORMALIZED_CHANNELS).default("whatsapp"),
  createdAt: timestampSchema.optional(),
  replyReference: normalizedReplyReferenceSchema.nullable().optional(),
  languageHint: languageHintSchema.nullable().optional(),
  metadata: normalizedMetadataSchema.default({}),
  part: normalizedTurnPartSchema,
});

function canonicalMetadata(metadata) {
  return Object.fromEntries(Object.keys(metadata).sort().map((key) => [key, metadata[key]]));
}

function canonicalPart(part) {
  return {
    ...part,
    arrivedAt: new Date(part.arrivedAt).toISOString(),
    metadata: canonicalMetadata(part.metadata),
  };
}

export function normalizeInboundMessage(input) {
  const parsed = normalizedMessageInputSchema.parse(input);
  const part = canonicalPart(parsed.part);
  return normalizedTurnSchema.parse({
    id: parsed.turnId,
    conversationId: parsed.conversationId,
    processingBatchId: parsed.processingBatchId,
    parts: [part],
    createdAt: new Date(parsed.createdAt || part.arrivedAt).toISOString(),
    replyReference: parsed.replyReference === undefined ? part.replyReference : parsed.replyReference,
    languageHint: parsed.languageHint === undefined ? null : parsed.languageHint,
    channel: parsed.channel,
    metadata: canonicalMetadata(parsed.metadata),
  });
}

export function normalizeInboundMessages(inputs) {
  const parsed = z.array(normalizedMessageInputSchema).min(1).max(MAX_NORMALIZED_PARTS).parse(inputs);
  const turnIds = new Set();
  const partIds = new Set();
  return parsed.map((input) => {
    if (turnIds.has(input.turnId)) throw new Error("Each inbound message must have a unique turn ID.");
    if (partIds.has(input.part.id)) throw new Error("Each inbound message must have a unique part ID.");
    turnIds.add(input.turnId);
    partIds.add(input.part.id);
    return normalizeInboundMessage(input);
  });
}
