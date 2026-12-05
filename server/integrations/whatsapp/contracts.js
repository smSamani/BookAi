import { z } from "zod";
import {
  MAX_WAHA_TEXT_LENGTH,
  whatsappChatIdPattern,
  whatsappExternalIdPattern,
  whatsappProviderVersionSchema,
  whatsappSessionNameSchema,
} from "../../config/whatsapp.js";

const boundedText = z.string().max(MAX_WAHA_TEXT_LENGTH);
const externalId = z.string().regex(whatsappExternalIdPattern);
const providerVersion = whatsappProviderVersionSchema.max(200);
const mediaMimeType = z.string().regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i).max(127);
const safeFilename = z.string().trim().min(1).max(255).refine((value) => !/[\\/\u0000-\u001f\u007f]/.test(value), "filename contains unsupported characters");

export const SUPPORTED_INBOUND_CONTENT_TYPES = Object.freeze(["text"]);
export const RECOGNIZED_INBOUND_CONTENT_TYPES = Object.freeze([
  "text",
  "voice",
  "image",
  "document",
  "video",
  "audio",
  "location",
  "contact",
  "sticker",
  "unknown",
]);
export const DELIVERY_STATUSES = Object.freeze(["accepted", "sent", "delivered", "read", "played", "failed", "unknown"]);

const metadataSchema = z.strictObject({
  source: z.enum(["api", "app"]).optional(),
  isGroup: z.boolean(),
  hasMedia: z.boolean(),
  participant: externalId.optional(),
  recognizedContentType: z.enum(RECOGNIZED_INBOUND_CONTENT_TYPES).optional(),
  mediaMimeType: mediaMimeType.optional(),
  filename: safeFilename.optional(),
});

export const normalizedInboundMessageSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  externalEventId: externalId.optional(),
  externalMessageId: externalId,
  externalUserId: externalId,
  externalChatId: externalId,
  sessionName: whatsappSessionNameSchema,
  direction: z.enum(["inbound", "outbound"]),
  isFromSelf: z.boolean(),
  contentType: z.enum(["text", "voice", "image", "document", "location", "system", "unsupported"]),
  text: boundedText.optional(),
  caption: boundedText.optional(),
  timestamp: z.string().datetime({ offset: true }),
  replyToExternalMessageId: externalId.optional(),
  rawEventType: z.literal("message"),
  provider: z.literal("waha"),
  providerVersion,
  metadata: metadataSchema,
}).superRefine((value, context) => {
  if (value.contentType === "text" && (!value.text || !value.text.trim())) {
    context.addIssue({ code: "custom", path: ["text"], message: "Text content is required for text messages." });
  }
  if (value.contentType !== "text" && value.text !== undefined) {
    context.addIssue({ code: "custom", path: ["text"], message: "Text content is only present for supported text messages." });
  }
  if (value.contentType === "text" && value.caption !== undefined) {
    context.addIssue({ code: "custom", path: ["caption"], message: "Caption is only present for media messages." });
  }
});

export const normalizedSessionStatusSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  provider: z.literal("waha"),
  providerVersion,
  sessionName: whatsappSessionNameSchema,
  externalStatus: z.string().regex(/^[A-Z0-9_:-]{1,80}$/),
  normalizedStatus: z.enum(["missing", "stopped", "transitional", "action_required", "operational", "failed", "unknown"]),
  serviceReachable: z.boolean(),
  sessionExists: z.boolean().nullable(),
  authenticated: z.boolean().nullable(),
  operational: z.boolean().nullable(),
  actionRequired: z.boolean().nullable(),
  checkedAt: z.string().datetime({ offset: true }),
  errorCategory: z.string().optional(),
});

export const normalizedDeliveryEventSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  provider: z.literal("waha"),
  providerVersion,
  sessionName: whatsappSessionNameSchema,
  externalEventId: externalId.optional(),
  externalMessageId: externalId,
  status: z.enum(DELIVERY_STATUSES),
  providerStatus: z.string().regex(/^[A-Z0-9_-]{1,40}$/),
  occurredAt: z.string().datetime({ offset: true }),
  metadata: z.strictObject({
    fromMe: z.boolean().optional(),
    participant: externalId.optional(),
  }),
});

export const normalizedPresenceHintSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  provider: z.literal("waha"),
  providerVersion,
  sessionName: whatsappSessionNameSchema,
  externalChatId: z.string().regex(whatsappChatIdPattern),
  kind: z.enum(["typing", "recording", "paused", "online", "offline"]),
  providerOccurredAt: z.string().datetime({ offset: true }).nullable(),
  receivedAt: z.string().datetime({ offset: true }),
});

export const sendTextInputSchema = z.strictObject({
  sessionName: whatsappSessionNameSchema,
  recipientExternalId: z.string().regex(whatsappChatIdPattern),
  text: boundedText,
  idempotencyKey: externalId.optional(),
  logicalMessageId: externalId.optional(),
  replyToExternalMessageId: externalId.optional(),
  requestContext: z.strictObject({
    requestId: externalId.optional(),
    traceId: externalId.optional(),
  }).optional(),
}).superRefine((value, context) => {
  if (!value.text.trim()) context.addIssue({ code: "custom", path: ["text"], message: "Text must not be empty." });
  const hasUnsupportedControl = [...value.text].some((character) => {
    const codePoint = character.codePointAt(0);
    return (codePoint < 32 && ![9, 10, 13].includes(codePoint)) || codePoint === 127;
  });
  if (hasUnsupportedControl) {
    context.addIssue({ code: "custom", path: ["text"], message: "Text contains unsupported control characters." });
  }
});

export const sendTextResultSchema = z.strictObject({
  provider: z.literal("waha"),
  sessionName: whatsappSessionNameSchema,
  externalMessageId: externalId,
  externalChatId: z.string().regex(whatsappChatIdPattern),
  acceptedAt: z.string().datetime({ offset: true }),
  providerStatus: z.literal("accepted"),
});

export const serviceHealthSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  provider: z.literal("waha"),
  providerVersion,
  reachable: z.boolean(),
  healthy: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  checkedAt: z.string().datetime({ offset: true }),
  errorCategory: z.string().optional(),
});

export const sessionHealthSchema = z.strictObject({
  version: z.literal(1),
  channel: z.literal("whatsapp"),
  connector: z.literal("waha_webjs"),
  provider: z.literal("waha"),
  providerVersion,
  sessionName: whatsappSessionNameSchema,
  exists: z.boolean().nullable(),
  externalStatus: z.string().regex(/^[A-Z0-9_:-]{1,80}$/),
  normalizedStatus: z.enum(["missing", "stopped", "transitional", "action_required", "operational", "failed", "unknown"]),
  authenticated: z.boolean().nullable(),
  operational: z.boolean().nullable(),
  actionRequired: z.boolean().nullable(),
  serviceReachable: z.boolean(),
  latencyMs: z.number().int().nonnegative(),
  checkedAt: z.string().datetime({ offset: true }),
  errorCategory: z.string().optional(),
});
