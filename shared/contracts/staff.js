import { z } from "zod";
import { deviceCategorySchema, serviceMethodSchema, stableIdentifier } from "./common.js";
import { repairIssueSettingSchema } from "./repairIssues.js";

export const staffRoleIdSchema = z.enum([
  "admin",
  "technician",
  "support",
  "ai_operations_viewer",
  "ai_operations_operator",
]);

export const staffPermissionIdSchema = z.enum([
  "staff.session.self.read",
  "booking.staff.list",
  "booking.staff.read",
  "booking.assign",
  "booking.status.update",
  "repair_chat.staff.read",
  "repair_chat.staff.reply",
  "settings.read",
  "settings.update",
  "staff_user.list",
  "staff_user.read",
  "staff_user.create",
  "staff_user.update",
  "staff_user.disable",
  "staff_user.roles.manage",
  "staff_session.revoke",
  "ai_operations.read",
  "ai_operations.operate",
  "service_identity.list",
  "service_identity.read",
  "service_identity.create",
  "service_identity.update",
  "service_identity.disable",
  "service_identity.scopes.manage",
  "service_credential.create",
  "service_credential.rotate",
  "service_credential.revoke",
  "knowledge.read_internal",
  "knowledge.create",
  "knowledge.edit_draft",
  "knowledge.submit_review",
  "knowledge.review",
  "knowledge.approve",
  "knowledge.publish",
  "knowledge.archive",
  "knowledge.read_history",
]);

export const staffEmailSchema = z.string().trim().max(320).refine(
  (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  "Invalid staff email address",
).transform((value) => value.toLowerCase());

export const staffLoginRequestSchema = z.strictObject({
  email: staffEmailSchema,
  password: z.string().min(1).max(1_024),
});

export const staffPrincipalSchema = z.strictObject({
  id: stableIdentifier,
  email: staffEmailSchema,
  displayName: z.string().trim().min(1).max(200),
  roles: z.array(staffRoleIdSchema),
  permissions: z.array(staffPermissionIdSchema),
});

export const staffLoginResponseSchema = z.strictObject({
  staff: staffPrincipalSchema,
  expiresAt: z.iso.datetime({ offset: true }),
});

export const staffLogoutResponseSchema = z.strictObject({ ok: z.literal(true) });

export const staffUserProjectionSchema = z.strictObject({
  id: stableIdentifier,
  email: staffEmailSchema,
  displayName: z.string().trim().min(1).max(200),
  isActive: z.boolean(),
  roles: z.array(staffRoleIdSchema),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const staffUserCreateRequestSchema = z.strictObject({
  email: staffEmailSchema,
  displayName: z.string().trim().min(1).max(200),
  password: z.string().min(12).max(1_024),
  roleIds: z.array(staffRoleIdSchema).min(1).max(5),
});

export const staffUserUpdateRequestSchema = z.strictObject({
  email: staffEmailSchema.optional(),
  displayName: z.string().trim().min(1).max(200).optional(),
});

export const staffRoleAssignmentRequestSchema = z.strictObject({ roleId: staffRoleIdSchema });
export const staffUserResponseSchema = z.strictObject({ user: staffUserProjectionSchema });
export const staffUserListResponseSchema = z.strictObject({
  total: z.number().int().nonnegative(),
  items: z.array(staffUserProjectionSchema),
});
export const staffRoleSchema = z.strictObject({
  id: stableIdentifier,
  name: staffRoleIdSchema,
  description: z.string().max(500),
  isActive: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const staffRoleListResponseSchema = z.strictObject({ items: z.array(staffRoleSchema) });

export const serviceAreaSettingSchema = z.strictObject({
  provinceCode: stableIdentifier,
  province: stableIdentifier,
  hubCode: stableIdentifier,
  supports: z.array(serviceMethodSchema),
  technicianCapacityPerDay: z.number().finite().nonnegative(),
  pickupCapacityPerDay: z.number().finite().nonnegative(),
});

export const staffDeviceSettingSchema = z.strictObject({
  id: stableIdentifier,
  brand: stableIdentifier,
  model: stableIdentifier,
  category: deviceCategorySchema,
  series: stableIdentifier,
  releaseYear: z.number().int().finite().min(1900).max(3000),
  turkeyMarketStatus: z.string().trim().min(1).max(64),
  aliases: z.array(z.string().trim().max(200)).optional(),
  repairTier: z.string().trim().min(1).max(64),
  partsProfile: z.string().trim().min(1).max(64),
  active: z.boolean().optional(),
  custom: z.boolean().optional(),
});

export const devicePricingSettingSchema = z.strictObject({
  id: stableIdentifier.optional(),
  deviceId: stableIdentifier,
  issueId: stableIdentifier,
  minPriceTry: z.number().finite().nonnegative(),
  maxPriceTry: z.number().finite().nonnegative(),
  minPriceUsd: z.number().finite().nonnegative().optional(),
  maxPriceUsd: z.number().finite().nonnegative().optional(),
  minutes: z.number().finite().nonnegative().optional(),
  rateUsdTry: z.number().finite().positive().optional(),
  rateUpdatedAt: z.string().trim().max(64).nullable().optional(),
  active: z.boolean().optional(),
});

export const adminSettingsResponseSchema = z.strictObject({
  ai: z.strictObject({
    provider: z.enum(["gemini", "openai"]),
    geminiModel: stableIdentifier,
    openaiModel: stableIdentifier,
    geminiKeyConfigured: z.boolean(),
    openaiKeyConfigured: z.boolean(),
    geminiSecretReference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,255}$/).nullable(),
    openaiSecretReference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,255}$/).nullable(),
    keySource: z.strictObject({
      gemini: z.enum(["environment", "reference", "legacy-json", "missing"]),
      openai: z.enum(["environment", "reference", "legacy-json", "missing"]),
    }),
    secretSource: z.strictObject({
      gemini: z.enum(["environment", "reference", "legacy-json", "missing"]),
      openai: z.enum(["environment", "reference", "legacy-json", "missing"]),
    }),
  }),
  coverage: z.strictObject({ areas: z.array(serviceAreaSettingSchema) }),
  pricing: z.strictObject({
    repairIssues: z.array(repairIssueSettingSchema),
    customDevices: z.array(staffDeviceSettingSchema),
    devicePricing: z.array(devicePricingSettingSchema),
  }),
});
