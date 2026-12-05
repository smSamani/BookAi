import { z } from "zod";
import {
  appointmentSchema,
  bookingReferenceSchema,
  bookingStatusSchema,
  customerInputSchema,
  deviceCategorySchema,
  deviceIdSchema,
  idempotencyKeySchema,
  isoTimestamp,
  publicSafeText,
  serviceMethodSchema,
  stableIdentifier,
} from "./common.js";
import { estimateSchema } from "./estimates.js";
import { repairIssueIdSchema } from "./repairIssues.js";

export const APPROVED_AGENT_TOOL_NAMES = Object.freeze([
  "search_device",
  "list_issues",
  "calculate_estimate",
  "validate_service_area",
  "create_booking",
  "get_public_status",
]);

export const agentToolNameSchema = z.enum(APPROVED_AGENT_TOOL_NAMES);
export const agentToolReferenceSchema = z.string().uuid();
export const agentToolSafeCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
export const agentToolLocaleSchema = z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/);

export const agentToolContextSchema = z.strictObject({
  invocationId: agentToolReferenceSchema,
  conversationId: agentToolReferenceSchema,
  normalizedTurnId: agentToolReferenceSchema.optional(),
  serviceIdentityId: agentToolReferenceSchema,
  locale: agentToolLocaleSchema.optional(),
  requestId: agentToolReferenceSchema,
  confirmedOperation: z.boolean().default(false),
  idempotencyKey: idempotencyKeySchema.optional(),
});

const searchText = z.string().trim().min(1).max(120);

export const searchDeviceRequestSchema = z.strictObject({
  query: searchText.optional(),
  brand: z.string().trim().min(1).max(80).optional(),
  deviceType: deviceCategorySchema.optional(),
  limit: z.number().int().min(1).max(20).default(10),
}).superRefine((value, context) => {
  if (!value.query && !value.brand && !value.deviceType) {
    context.addIssue({ code: "custom", path: [], message: "A bounded device query, brand, or device type is required." });
  }
});

export const searchDeviceItemSchema = z.strictObject({
  deviceId: deviceIdSchema,
  displayName: publicSafeText.min(1).max(320),
  brand: publicSafeText.min(1).max(160),
  deviceType: deviceCategorySchema,
  supported: z.literal(true),
});

export const searchDeviceResultSchema = z.strictObject({
  total: z.number().int().nonnegative().max(20),
  items: z.array(searchDeviceItemSchema).max(20),
});

export const listIssuesRequestSchema = z.strictObject({
  deviceId: deviceIdSchema.optional(),
  deviceType: deviceCategorySchema.optional(),
}).superRefine((value, context) => {
  if (!value.deviceId && !value.deviceType) {
    context.addIssue({ code: "custom", path: [], message: "A deviceId or deviceType is required." });
  }
});

export const listIssuesItemSchema = z.strictObject({
  issueId: repairIssueIdSchema,
  displayName: publicSafeText.min(1).max(200),
  description: publicSafeText.max(1_000).nullable(),
  customerSelectable: z.literal(true),
});

export const listIssuesResultSchema = z.strictObject({
  items: z.array(listIssuesItemSchema).max(64),
});

export const calculateEstimateRequestSchema = z.strictObject({
  deviceId: deviceIdSchema,
  issueIds: z.array(repairIssueIdSchema).min(1).max(32),
  serviceMode: serviceMethodSchema,
}).superRefine((value, context) => {
  if (new Set(value.issueIds).size !== value.issueIds.length) {
    context.addIssue({ code: "custom", path: ["issueIds"], message: "issueIds must be unique." });
  }
});

export const calculateEstimateResultSchema = z.strictObject({
  estimate: estimateSchema,
});

export const validateServiceAreaRequestSchema = z.strictObject({
  query: z.string().trim().max(200).optional(),
  postcode: z.string().trim().max(32).optional(),
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  serviceMode: serviceMethodSchema,
}).superRefine((value, context) => {
  if (!value.query && !value.postcode && (value.latitude === undefined || value.longitude === undefined)) {
    context.addIssue({ code: "custom", path: [], message: "A bounded postcode, query, or coordinate pair is required." });
  }
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    context.addIssue({ code: "custom", path: ["latitude"], message: "latitude and longitude must be supplied together." });
  }
});

export const validateServiceAreaResultSchema = z.strictObject({
  eligible: z.boolean(),
  serviceMode: serviceMethodSchema,
  reasonCode: z.enum(["ELIGIBLE", "INPUT_INVALID", "SERVICE_UNAVAILABLE"]),
  coverageAreaLabel: publicSafeText.max(160).optional(),
});

export const createBookingRequestSchema = z.strictObject({
  customer: customerInputSchema,
  deviceId: deviceIdSchema,
  issueIds: z.array(repairIssueIdSchema).min(1).max(32),
  serviceMethod: serviceMethodSchema,
  postcode: z.string().trim().max(32).optional(),
  appointment: appointmentSchema.optional(),
  description: publicSafeText.max(1_000).optional(),
  photoIds: z.array(stableIdentifier).max(32).optional(),
}).superRefine((value, context) => {
  if (new Set(value.issueIds).size !== value.issueIds.length) {
    context.addIssue({ code: "custom", path: ["issueIds"], message: "issueIds must be unique." });
  }
});

export const bookingEstimateSummarySchema = z.strictObject({
  currency: z.string().regex(/^[A-Z]{3}$/),
  minPrice: z.number().finite().nonnegative(),
  maxPrice: z.number().finite().nonnegative(),
  timeEstimate: publicSafeText.max(160).optional(),
  validUntil: isoTimestamp.nullable().optional(),
  manualAssessmentRequired: z.boolean().optional(),
}).superRefine((value, context) => {
  if (value.minPrice > value.maxPrice) {
    context.addIssue({ code: "custom", path: ["maxPrice"], message: "maxPrice must be greater than or equal to minPrice." });
  }
});

export const createBookingResultSchema = z.strictObject({
  bookingId: agentToolReferenceSchema,
  reference: bookingReferenceSchema,
  status: bookingStatusSchema,
  estimate: bookingEstimateSummarySchema,
  createdAt: isoTimestamp,
});

export const publicStatusRequestSchema = z.strictObject({
  reference: bookingReferenceSchema,
});

export const publicStatusResultSchema = z.strictObject({
  found: z.boolean(),
  publicStatus: bookingStatusSchema.nullable(),
  customerSafeMessageCode: agentToolSafeCodeSchema,
  lastUpdatedAt: isoTimestamp.nullable(),
});

const resultToolNameSchema = z.union([agentToolNameSchema, z.literal("unknown")]);

export const agentToolSuccessSchema = z.strictObject({
  ok: z.literal(true),
  tool: agentToolNameSchema,
  data: z.unknown(),
  policyCodes: z.array(agentToolSafeCodeSchema).max(32),
  requestId: agentToolReferenceSchema,
});

export const agentToolFailureSchema = z.strictObject({
  ok: z.literal(false),
  tool: resultToolNameSchema,
  error: z.strictObject({
    code: agentToolSafeCodeSchema,
    retryable: z.boolean(),
    safeMessageKey: stableIdentifier.optional(),
  }),
  policyCodes: z.array(agentToolSafeCodeSchema).max(32),
  requestId: agentToolReferenceSchema,
});

export const agentToolResultSchema = z.discriminatedUnion("ok", [agentToolSuccessSchema, agentToolFailureSchema]);
