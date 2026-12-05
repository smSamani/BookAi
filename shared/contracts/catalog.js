import { z } from "zod";
import {
  currencyCode,
  deviceIdSchema,
  deviceCategorySchema,
  nonEmptyTrimmedString,
} from "./common.js";

export const catalogStatusSchema = z.enum(["current", "recent", "legacy-supported", "uncatalogued"]);
export const repairTierSchema = z.enum(["budget", "standard", "upper-mid", "premium", "foldable"]);
export const partsProfileSchema = z.enum(["stocked", "limited", "special-order"]);

export const publicDeviceSchema = z.strictObject({
  id: deviceIdSchema,
  brand: nonEmptyTrimmedString.max(160),
  model: nonEmptyTrimmedString.max(200),
  category: deviceCategorySchema,
  series: nonEmptyTrimmedString.max(160),
  releaseYear: z.number().int().finite().min(1900).max(3000),
  turkeyMarketStatus: catalogStatusSchema,
  aliases: z.array(z.string().trim().max(200)),
  repairTier: repairTierSchema,
  partsProfile: partsProfileSchema,
  active: z.boolean(),
  custom: z.boolean(),
});

export const catalogMetadataSchema = z.strictObject({
  version: nonEmptyTrimmedString.max(64),
  market: nonEmptyTrimmedString.max(16),
  coverage: nonEmptyTrimmedString.max(2000),
  categories: z.array(deviceCategorySchema),
  brands: z.array(nonEmptyTrimmedString.max(160)),
  customDevice: z.strictObject({
    supported: z.boolean(),
    selectionLabel: nonEmptyTrimmedString.max(200),
    brandValue: nonEmptyTrimmedString.max(160),
    requiresModelText: z.boolean(),
    maxModelLength: z.number().int().finite().positive(),
    persistedCatalogEntries: z.number().int().finite().nonnegative(),
  }),
});

export const deviceCatalogResponseSchema = z.strictObject({
  metadata: catalogMetadataSchema,
  total: z.number().int().finite().nonnegative(),
  limit: z.number().int().finite().positive(),
  offset: z.number().int().finite().nonnegative(),
  items: z.array(publicDeviceSchema),
});

export const deviceResponseSchema = z.strictObject({ item: publicDeviceSchema });

export function projectPublicDevice(device) {
  if (!device) return undefined;
  return publicDeviceSchema.parse({
    ...device,
    aliases: Array.isArray(device.aliases) ? device.aliases : [],
    active: device.active !== false,
    custom: Boolean(device.custom),
  });
}

export const deviceEstimateRequestSchema = z.object({
  deviceId: deviceIdSchema.optional(),
  brand: z.string().trim().max(160).optional(),
  model: z.string().trim().max(200).optional(),
  category: deviceCategorySchema.optional(),
  issueIds: z.array(z.string().trim().min(1).max(80)).max(32).optional(),
  issueNames: z.array(z.string().trim().min(1).max(200)).max(32).optional(),
  serviceMethod: z.string().trim().min(1).max(32),
});

export const catalogCurrencySchema = currencyCode;
