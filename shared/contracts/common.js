import { z } from "zod";

export const nonEmptyTrimmedString = z.string().trim().min(1);
export const publicSafeText = z.string().trim().max(10_000);
export const stableIdentifier = nonEmptyTrimmedString.max(256);
export const deviceIdSchema = stableIdentifier;
export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._~-]*$/, "Invalid idempotency key")
  .refine(
    (value) => !["__proto__", "constructor", "prototype"].includes(value.toLowerCase()),
    "Reserved idempotency key",
  );
export const postcodeSchema = z.string().trim().max(32);
export const bookingReferenceSchema = z.string().regex(/^ATA-\d{8}-[A-Z0-9]{6}$/);
export const isoTimestamp = z.iso.datetime({ offset: true });
export const finiteMoney = z.number().finite().nonnegative();
export const currencyCode = z.string().trim().regex(/^[A-Z]{3}$/);

export const deviceCategorySchema = z.enum(["smartphone", "tablet", "smartwatch"]);
export const serviceMethodSchema = z.enum(["pickup", "technician", "dropoff", "post"]);
export const bookingStatusSchema = z.enum([
  "submitted",
  "confirmed",
  "assigned",
  "collected",
  "diagnosing",
  "awaiting_parts",
  "repairing",
  "quality_check",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
]);
export const messageRoleSchema = z.enum(["customer", "technician", "admin"]);

export const emailSchema = z
  .string()
  .trim()
  .max(320)
  .refine((value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Invalid email address");
export const phoneSchema = nonEmptyTrimmedString.max(80);

export const appointmentSchema = z
  .strictObject({
    date: z.string().trim().min(1).max(64).optional(),
    slot: z.string().trim().min(1).max(120).optional(),
  })
  .nullable();

export const serviceAreaSchema = z.strictObject({
  postcode: postcodeSchema,
  validFormat: z.boolean(),
  serviceAvailable: z.boolean(),
  serviceMethod: serviceMethodSchema,
  provinceCode: z.string().trim().max(64).optional(),
  province: z.string().trim().max(160).optional(),
  hubCode: z.string().trim().max(160).optional(),
  supportedMethods: z.array(serviceMethodSchema),
  inputType: z.enum(["postcode", "province_code", "area_name", "location", "unknown"]).optional(),
  matchedBy: z.string().trim().max(160).optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  reason: publicSafeText,
});

export const serviceAreaRequestSchema = z.object({
  query: z.string().trim().max(200).optional(),
  postcode: postcodeSchema.optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  serviceMethod: serviceMethodSchema.default("pickup"),
});

export const statusHistoryEntrySchema = z.strictObject({
  status: bookingStatusSchema,
  note: publicSafeText,
  at: isoTimestamp,
  actor: stableIdentifier,
});

export const repairMessageSchema = z.strictObject({
  id: stableIdentifier,
  role: messageRoleSchema,
  author: publicSafeText,
  body: publicSafeText,
  at: isoTimestamp,
});

export const customerInputSchema = z.strictObject({
  name: nonEmptyTrimmedString.max(200),
  phone: phoneSchema,
  email: emailSchema.optional(),
});

export const customerProjectionSchema = z.strictObject({
  name: nonEmptyTrimmedString.max(200),
  phone: phoneSchema,
  email: emailSchema.optional(),
});

export const healthStatusSchema = z.strictObject({
  ok: z.boolean(),
  service: nonEmptyTrimmedString.max(160),
  voiceProvider: nonEmptyTrimmedString.max(160).optional(),
  time: isoTimestamp,
});
