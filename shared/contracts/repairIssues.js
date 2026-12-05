import { z } from "zod";
import { deviceCategorySchema, nonEmptyTrimmedString, stableIdentifier } from "./common.js";

export const canonicalRepairIssueIds = [
  "screen",
  "battery",
  "charge_port",
  "speaker_mic",
  "camera",
  "back_glass",
  "water_damage",
  "software",
  "diagnostics",
];

export const canonicalRepairIssueIdSchema = z.enum(canonicalRepairIssueIds);
export const requestRepairIssueIdSchema = z.string().trim().min(1).max(80);
export const repairIssueIdSchema = requestRepairIssueIdSchema;

export const repairIssueTranslationSchema = z.strictObject({
  name: nonEmptyTrimmedString.max(200),
  description: z.string().trim().max(1000),
});

export const publicRepairIssueSchema = z.strictObject({
  id: canonicalRepairIssueIdSchema,
  label: nonEmptyTrimmedString.max(200),
  name: nonEmptyTrimmedString.max(200),
  description: z.string().trim().max(1000),
  translations: z.strictObject({
    en: repairIssueTranslationSchema,
    tr: repairIssueTranslationSchema,
  }),
  active: z.boolean(),
  applicableCategories: z.array(deviceCategorySchema).min(1),
  custom: z.boolean(),
  displayOrder: z.number().int().finite().nonnegative(),
  iconName: nonEmptyTrimmedString.max(100),
});

export const repairIssueListResponseSchema = z.strictObject({
  items: z.array(publicRepairIssueSchema),
});

export const bookingIssueSchema = z.strictObject({
  id: requestRepairIssueIdSchema,
  name: nonEmptyTrimmedString.max(200),
  description: z.string().trim().max(1000).optional(),
});

export const repairIssueSettingSchema = z.strictObject({
  id: canonicalRepairIssueIdSchema,
  label: nonEmptyTrimmedString.max(200),
  name: nonEmptyTrimmedString.max(200),
  description: z.string().trim().max(1000),
  translations: z.strictObject({
    en: repairIssueTranslationSchema,
    tr: repairIssueTranslationSchema,
  }),
  active: z.boolean(),
  applicableCategories: z.array(deviceCategorySchema).min(1),
  custom: z.boolean(),
  displayOrder: z.number().int().finite().nonnegative(),
  iconName: nonEmptyTrimmedString.max(100),
  basePriceTry: z.number().finite().nonnegative(),
  baseMinutes: z.number().finite().nonnegative(),
  pricingKey: stableIdentifier,
});
