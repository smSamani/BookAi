import { z } from "zod";
import { currencyCode, finiteMoney, isoTimestamp, nonEmptyTrimmedString } from "./common.js";
import { bookingIssueSchema } from "./repairIssues.js";
import { publicDeviceSchema } from "./catalog.js";

export const partsAvailabilitySchema = z.enum(["in_stock", "limited_stock", "order_required", "unknown"]);

export const estimateSchema = z
  .strictObject({
    currency: currencyCode,
    minPrice: finiteMoney,
    maxPrice: finiteMoney,
    timeEstimate: nonEmptyTrimmedString.max(160).optional(),
    estimatedMinutes: z.number().finite().nonnegative().optional(),
    partsAvailability: partsAvailabilitySchema.optional(),
    issues: z.array(bookingIssueSchema),
    warnings: z.array(nonEmptyTrimmedString.max(240)),
    assumptions: z.array(nonEmptyTrimmedString.max(500)),
    version: nonEmptyTrimmedString.max(160).optional(),
    validUntil: isoTimestamp.optional().nullable(),
    manualAssessmentRequired: z.boolean().optional(),
  })
  .superRefine((estimate, context) => {
    if (estimate.minPrice > estimate.maxPrice) {
      context.addIssue({
        code: "custom",
        path: ["maxPrice"],
        message: "maxPrice must be greater than or equal to minPrice",
      });
    }
    if (estimate.validUntil !== undefined && estimate.validUntil !== null && Number.isNaN(Date.parse(estimate.validUntil))) {
      context.addIssue({ code: "custom", path: ["validUntil"], message: "validUntil must be a valid timestamp" });
    }
  });

export const estimateResponseSchema = z.strictObject({
  device: publicDeviceSchema,
  estimate: estimateSchema,
});
