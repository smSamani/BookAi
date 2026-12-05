import { z } from "zod";
import {
  createBookingResultSchema,
} from "./agentTools.js";
import { estimateSchema } from "./estimates.js";
import {
  isoTimestamp,
  emailSchema,
  phoneSchema,
  postcodeSchema,
  publicSafeText,
  serviceMethodSchema,
  stableIdentifier,
} from "./common.js";

export const BOOKING_FLOW_VERSION = "booking-flow-v1";

export const BOOKING_WORKFLOW_STATUSES = Object.freeze([
  "collecting",
  "awaiting_clarification",
  "awaiting_confirmation",
  "creating_booking",
  "completed",
  "cancelled",
  "failed",
]);

export const BOOKING_NEXT_ACTIONS = Object.freeze([
  "ASK_DEVICE",
  "ASK_DEVICE_DISAMBIGUATION",
  "ASK_ISSUE",
  "ASK_SERVICE_MODE",
  "ASK_POSTCODE",
  "ASK_CUSTOMER_NAME",
  "ASK_PHONE",
  "ASK_EMAIL",
  "ASK_SCHEDULE",
  "SHOW_ESTIMATE",
  "SHOW_BOOKING_REVIEW",
  "ASK_CONFIRMATION",
  "BOOKING_CREATED",
  "BOOKING_ALREADY_CREATED",
  "BOOKING_CANCELLED",
  "SERVICE_AREA_UNAVAILABLE",
  "SAFE_FAILURE",
]);

export const BOOKING_INTERNAL_STEPS = Object.freeze([
  "WAIT",
  "RESOLVE_DEVICE",
  "LOAD_ISSUES",
  "CALCULATE_ESTIMATE",
  "VALIDATE_SERVICE_AREA",
  "CREATE_BOOKING",
]);

export const BOOKING_FIELD_NAMES = Object.freeze([
  "device",
  "issues",
  "service_mode",
  "postcode",
  "customer_name",
  "phone",
  "email",
  "requested_date",
  "requested_window",
  "confirmation",
]);

export const BOOKING_FIELD_SOURCES = Object.freeze([
  "customer_explicit",
  "trusted_channel_context",
  "tool_result",
  "system_default",
]);

const UUID = z.string().uuid();
const safeCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const internalThreadIdSchema = z.string().regex(/^conv_[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const sourceSchema = z.enum(BOOKING_FIELD_SOURCES);
const fieldNameSchema = z.enum(BOOKING_FIELD_NAMES);
const workflowStatusSchema = z.enum(BOOKING_WORKFLOW_STATUSES);
const nextActionSchema = z.enum(BOOKING_NEXT_ACTIONS);
const internalStepSchema = z.enum(BOOKING_INTERNAL_STEPS);

export const bookingFieldSourceSchema = z.strictObject({
  source: sourceSchema,
  turnId: UUID.optional(),
  recordedAt: isoTimestamp,
});

export const bookingDeviceCandidateSchema = z.strictObject({
  deviceId: stableIdentifier,
  displayName: publicSafeText.min(1).max(320),
  brand: publicSafeText.min(1).max(160),
  deviceType: z.enum(["smartphone", "tablet", "smartwatch"]),
  supported: z.literal(true),
});

export const bookingIssueOptionSchema = z.strictObject({
  issueId: stableIdentifier,
  displayName: publicSafeText.min(1).max(200),
  description: publicSafeText.max(1_000).nullable(),
  customerSelectable: z.literal(true),
});

export const bookingServiceAreaProjectionSchema = z.strictObject({
  eligible: z.boolean(),
  serviceMode: serviceMethodSchema,
  reasonCode: z.enum(["ELIGIBLE", "INPUT_INVALID", "SERVICE_UNAVAILABLE"]),
  coverageAreaLabel: publicSafeText.max(160).optional(),
});

export const bookingEstimateStateSchema = z.strictObject({
  authoritativeResult: estimateSchema,
  retrievedAt: isoTimestamp,
  inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  source: z.literal("tool_result"),
});

export const bookingDeviceStateSchema = z.strictObject({
  query: publicSafeText.max(120).nullable(),
  querySource: bookingFieldSourceSchema.nullable(),
  selectedDevice: bookingDeviceCandidateSchema.nullable(),
  selectedDeviceSource: bookingFieldSourceSchema.nullable(),
  candidateDevices: z.array(bookingDeviceCandidateSchema).max(20),
  confirmed: z.boolean(),
});

export const bookingIssueStateSchema = z.strictObject({
  selectedIssueIds: z.array(stableIdentifier).max(32),
  selectedIssueSource: bookingFieldSourceSchema.nullable(),
  availableIssues: z.array(bookingIssueOptionSchema).max(64),
  confirmed: z.boolean(),
});

export const bookingServiceStateSchema = z.strictObject({
  mode: serviceMethodSchema.nullable(),
  modeSource: bookingFieldSourceSchema.nullable(),
  postcode: postcodeSchema.nullable(),
  postcodeSource: bookingFieldSourceSchema.nullable(),
  serviceArea: bookingServiceAreaProjectionSchema.nullable(),
  serviceAreaSource: bookingFieldSourceSchema.nullable(),
});

const nullableCustomerText = publicSafeText.max(200).nullable();
const nullableEmail = emailSchema.min(1).nullable();

export const bookingContactStateSchema = z.strictObject({
  name: nullableCustomerText,
  nameSource: bookingFieldSourceSchema.nullable(),
  phone: phoneSchema.nullable(),
  phoneSource: bookingFieldSourceSchema.nullable(),
  email: nullableEmail,
  emailSource: bookingFieldSourceSchema.nullable(),
});

export const bookingScheduleStateSchema = z.strictObject({
  requestedDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  requestedDateSource: bookingFieldSourceSchema.nullable(),
  requestedWindow: publicSafeText.max(120).nullable(),
  requestedWindowSource: bookingFieldSourceSchema.nullable(),
});

export const trustedBookingConfirmationSchema = z.strictObject({
  confirmationId: UUID,
  workflowId: UUID,
  normalizedTurnId: UUID,
  reviewVersion: z.number().int().positive(),
  confirmedAt: isoTimestamp,
  source: z.literal("customer_explicit"),
});

export const bookingConfirmationStateSchema = z.strictObject({
  reviewVersion: z.number().int().positive().nullable(),
  requestedAt: isoTimestamp.nullable(),
  trusted: trustedBookingConfirmationSchema.nullable(),
});

export const bookingReviewSchema = z.strictObject({
  reviewVersion: z.number().int().positive(),
  device: z.strictObject({
    displayName: publicSafeText.min(1).max(320),
  }),
  issues: z.array(z.strictObject({
    displayName: publicSafeText.min(1).max(200),
    description: publicSafeText.max(1_000).optional(),
  })).min(1).max(32),
  serviceMode: serviceMethodSchema,
  serviceAreaEligible: z.boolean().nullable(),
  coverageAreaLabel: publicSafeText.max(160).optional(),
  estimate: estimateSchema,
  customerName: publicSafeText.min(1).max(200),
  maskedPhone: publicSafeText.min(1).max(32),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requestedWindow: publicSafeText.max(120).optional(),
});

export const bookingResultProjectionSchema = z.strictObject({
  reference: z.string().regex(/^ATA-\d{8}-[A-Z0-9]{6}$/),
  status: z.enum([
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
  ]),
  estimate: z.strictObject({
    currency: z.string().regex(/^[A-Z]{3}$/),
    minPrice: z.number().finite().nonnegative(),
    maxPrice: z.number().finite().nonnegative(),
    timeEstimate: publicSafeText.max(160).optional(),
    validUntil: isoTimestamp.nullable().optional(),
    manualAssessmentRequired: z.boolean().optional(),
  }),
  createdAt: isoTimestamp,
});

export const bookingWorkflowStateSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  threadId: internalThreadIdSchema,
  status: workflowStatusSchema,
  version: z.number().int().positive(),
  flowVersion: z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/),
  sourceTurnIds: z.array(UUID).max(64),
  lastAppliedTurnId: UUID.nullable(),
  device: bookingDeviceStateSchema,
  issues: bookingIssueStateSchema,
  service: bookingServiceStateSchema,
  contact: bookingContactStateSchema,
  schedule: bookingScheduleStateSchema,
  estimate: bookingEstimateStateSchema.nullable(),
  review: bookingReviewSchema.nullable(),
  confirmation: bookingConfirmationStateSchema,
  bookingResult: createBookingResultSchema.nullable(),
  missingFields: z.array(fieldNameSchema).max(BOOKING_FIELD_NAMES.length),
  nextAction: nextActionSchema,
  nextStep: internalStepSchema,
  safeErrorCode: safeCodeSchema.nullable(),
  correctionCount: z.number().int().nonnegative().max(32),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const bookingDirectiveSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  status: workflowStatusSchema,
  action: nextActionSchema,
  version: z.number().int().positive(),
  missingFields: z.array(fieldNameSchema).max(BOOKING_FIELD_NAMES.length),
  deviceCandidates: z.array(z.strictObject({
    choice: z.number().int().positive(),
    displayName: publicSafeText.min(1).max(320),
    brand: publicSafeText.min(1).max(160),
    deviceType: z.enum(["smartphone", "tablet", "smartwatch"]),
  })).max(20).optional(),
  issueOptions: z.array(z.strictObject({
    choice: z.number().int().positive(),
    displayName: publicSafeText.min(1).max(200),
    description: publicSafeText.max(1_000).nullable(),
  })).max(64).optional(),
  review: bookingReviewSchema.optional(),
  booking: bookingResultProjectionSchema.optional(),
  errorCode: safeCodeSchema.optional(),
});

export function validateBookingWorkflowState(value) {
  return bookingWorkflowStateSchema.parse(value);
}

export function validateBookingDirective(value) {
  return bookingDirectiveSchema.parse(value);
}

export function validateTrustedBookingConfirmation(value) {
  return trustedBookingConfirmationSchema.parse(value);
}
