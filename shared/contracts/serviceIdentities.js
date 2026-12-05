import { z } from "zod";
import { isoTimestamp, stableIdentifier } from "./common.js";

export const SERVICE_SCOPE_IDS = Object.freeze([
  "catalog.read",
  "repair_issue.read",
  "estimate.create",
  "booking.create",
  "booking.read",
  "booking.status.read",
  "repair_chat.read",
  "repair_chat.write",
]);

export const serviceScopeIdSchema = z.enum(SERVICE_SCOPE_IDS);
export const serviceIdentityNameSchema = z.string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9._-]{0,99}$/, "Use a lowercase service identity name.");
export const serviceIdentityDescriptionSchema = z.string().trim().max(500);
export const serviceCredentialStatusSchema = z.enum(["active", "revoked", "expired"]);
export const serviceCredentialTokenSchema = z.string().regex(/^ifix_agent_[A-Za-z0-9_-]{43}$/, "Invalid service credential format.");
export const serviceTokenPrefixSchema = z.string().regex(/^ifix_agent_[A-Za-z0-9_-]{8,32}$/, "Invalid service token prefix.");

export const serviceCredentialMetadataSchema = z.strictObject({
  id: stableIdentifier,
  serviceIdentityId: stableIdentifier,
  tokenPrefix: serviceTokenPrefixSchema,
  status: serviceCredentialStatusSchema,
  createdAt: isoTimestamp,
  expiresAt: isoTimestamp.nullable(),
  lastUsedAt: isoTimestamp.nullable(),
  revokedAt: isoTimestamp.nullable(),
  revokedByStaffUserId: stableIdentifier.nullable(),
  revocationReason: z.string().max(200).nullable(),
  expiredAt: isoTimestamp.nullable(),
  rotatedFromCredentialId: stableIdentifier.nullable(),
  createdByStaffUserId: stableIdentifier.nullable(),
});

export const serviceIdentityProjectionSchema = z.strictObject({
  id: stableIdentifier,
  name: serviceIdentityNameSchema,
  description: serviceIdentityDescriptionSchema.nullable(),
  isActive: z.boolean(),
  scopes: z.array(serviceScopeIdSchema),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
  createdByStaffUserId: stableIdentifier.nullable(),
  updatedByStaffUserId: stableIdentifier.nullable(),
  disabledAt: isoTimestamp.nullable(),
  disabledByStaffUserId: stableIdentifier.nullable(),
  credentials: z.array(serviceCredentialMetadataSchema).optional(),
});

export const serviceIdentityCreateRequestSchema = z.strictObject({
  name: serviceIdentityNameSchema,
  description: serviceIdentityDescriptionSchema.optional(),
  scopeIds: z.array(serviceScopeIdSchema).max(SERVICE_SCOPE_IDS.length).default([]),
});

export const serviceIdentityUpdateRequestSchema = z.strictObject({
  name: serviceIdentityNameSchema.optional(),
  description: serviceIdentityDescriptionSchema.nullable().optional(),
});

export const serviceScopeAssignmentRequestSchema = z.strictObject({ scopeId: serviceScopeIdSchema });

export const serviceCredentialCreateRequestSchema = z.strictObject({
  expiresAt: isoTimestamp.nullable().optional(),
});

export const serviceCredentialRevokeRequestSchema = z.strictObject({
  reason: z.string().trim().min(1).max(200).optional(),
});

export const serviceIdentityListResponseSchema = z.strictObject({
  total: z.number().int().nonnegative(),
  items: z.array(serviceIdentityProjectionSchema),
});

export const serviceIdentityResponseSchema = z.strictObject({ identity: serviceIdentityProjectionSchema });
export const serviceCredentialIssuedResponseSchema = z.strictObject({
  credential: serviceCredentialMetadataSchema,
  token: serviceCredentialTokenSchema,
});
export const serviceCredentialResponseSchema = z.strictObject({ credential: serviceCredentialMetadataSchema });
