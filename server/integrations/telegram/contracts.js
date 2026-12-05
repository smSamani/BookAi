import { z } from "zod";

const boundedUsername = z.string().regex(/^[A-Za-z0-9_]{1,32}$/);
const canonicalId = z.string().regex(/^-?[0-9]+$/);

export const telegramBotUserSchema = z.strictObject({
  id: canonicalId,
  isBot: z.literal(true),
  username: boundedUsername.optional(),
});

export const telegramWebhookInfoSchema = z.strictObject({
  url: z.string().max(2_048),
  pendingUpdateCount: z.number().int().nonnegative().max(1_000_000),
  lastErrorAt: z.string().datetime({ offset: true }).optional(),
  lastErrorCategory: z.string().max(80).optional(),
  maxConnections: z.number().int().positive().max(100).optional(),
  allowedUpdates: z.array(z.string().max(80)).max(100),
});

export const telegramSendResultSchema = z.strictObject({
  provider: z.literal("telegram"),
  messageId: canonicalId,
  chatId: canonicalId,
  accepted: z.literal(true),
});

export const telegramAdminUpdateSchema = z.strictObject({
  updateId: canonicalId,
  userId: canonicalId,
  chatId: canonicalId,
  chatType: z.enum(["private", "group", "supergroup"]),
  messageId: canonicalId,
  replyToMessageId: canonicalId.optional(),
  text: z.string().min(1).max(4_096),
  timestamp: z.string().datetime({ offset: true }),
  isBot: z.boolean(),
  usernameSafe: boundedUsername.optional(),
});

export const telegramHealthProjectionSchema = z.strictObject({
  enabled: z.boolean(),
  reachable: z.boolean(),
  authenticated: z.boolean(),
  botIdSafe: z.string().max(80).optional(),
  botUsername: boundedUsername.optional(),
  checkedAt: z.string().datetime({ offset: true }),
  latencyMs: z.number().int().nonnegative().max(60_000).optional(),
  errorCategory: z.string().max(80).optional(),
  webhook: z.strictObject({
    configured: z.boolean(),
    expectedUrlMatches: z.boolean().nullable(),
    pendingUpdateCount: z.number().int().nonnegative().max(1_000_000).optional(),
    lastErrorAt: z.string().datetime({ offset: true }).optional(),
    lastErrorCategory: z.string().max(80).optional(),
    maxConnections: z.number().int().positive().max(100).optional(),
    allowedUpdates: z.array(z.string().max(80)).max(100).optional(),
    checkedAt: z.string().datetime({ offset: true }),
    errorCategory: z.string().max(80).optional(),
  }),
});
