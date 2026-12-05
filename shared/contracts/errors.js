import { z } from "zod";
import { isoTimestamp, publicSafeText, stableIdentifier } from "./common.js";

export const errorCategorySchema = z.enum([
  "validation",
  "authentication",
  "authorization",
  "not_found",
  "conflict",
  "rate_limit",
  "dependency",
  "temporary_unavailable",
  "unsupported",
  "internal",
]);

export const fieldErrorSchema = z.strictObject({
  field: stableIdentifier,
  code: stableIdentifier,
  message: publicSafeText,
});

export const errorDetailsSchema = z.record(z.string(), z.unknown());

export const errorEnvelopeSchema = z.strictObject({
  version: z.literal(1),
  error: z.strictObject({
    code: stableIdentifier,
    category: errorCategorySchema,
    message: publicSafeText,
    messageKey: stableIdentifier.optional(),
    retryable: z.boolean(),
    fieldErrors: z.array(fieldErrorSchema).optional(),
    details: errorDetailsSchema.optional(),
  }),
  requestId: stableIdentifier,
  timestamp: isoTimestamp,
});

export function createErrorEnvelope({
  code,
  category,
  message,
  messageKey,
  retryable = false,
  fieldErrors,
  details,
  requestId,
  timestamp = new Date().toISOString(),
}) {
  return errorEnvelopeSchema.parse({
    version: 1,
    error: {
      code,
      category,
      message,
      ...(messageKey ? { messageKey } : {}),
      retryable,
      ...(fieldErrors?.length ? { fieldErrors } : {}),
      ...(details ? { details } : {}),
    },
    requestId,
    timestamp,
  });
}
