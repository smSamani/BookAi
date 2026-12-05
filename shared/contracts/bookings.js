import { z } from "zod";
import {
  appointmentSchema,
  bookingReferenceSchema,
  bookingStatusSchema,
  customerInputSchema,
  customerProjectionSchema,
  deviceIdSchema,
  isoTimestamp,
  nonEmptyTrimmedString,
  phoneSchema,
  postcodeSchema,
  publicSafeText,
  serviceAreaSchema,
  serviceMethodSchema,
  stableIdentifier,
  statusHistoryEntrySchema,
  repairMessageSchema,
} from "./common.js";
import { publicDeviceSchema } from "./catalog.js";
import { estimateSchema } from "./estimates.js";
import { bookingIssueSchema, repairIssueIdSchema } from "./repairIssues.js";

const legacyPartsAvailability = {
  "In Stock": "in_stock",
  "Limited Stock": "limited_stock",
  "Order on Request": "order_required",
  Unknown: "unknown",
};

function normalizePartsAvailability(value) {
  return legacyPartsAvailability[value] || value || "unknown";
}

const bookingRequestBase = {
  customer: customerInputSchema,
  deviceId: deviceIdSchema.optional(),
  brand: z.string().trim().max(160).optional(),
  model: z.string().trim().max(200).optional(),
  category: z.enum(["smartphone", "tablet", "smartwatch"]).optional(),
  issueIds: z.array(repairIssueIdSchema).max(32).optional(),
  issueNames: z.array(z.string().trim().min(1).max(200)).max(32).optional(),
  serviceMethod: serviceMethodSchema,
  postcode: postcodeSchema.optional(),
  appointment: appointmentSchema.optional(),
  description: z.string().trim().refine(
    (value) => value.length <= 1000,
    "description must be a text value of at most 1000 characters",
  ).optional(),
  voiceSummary: z.unknown().nullable().optional(),
  photoIds: z.array(stableIdentifier).max(32).optional(),
};

function requireRepairSelection(value, context) {
  if ((!value.issueIds || value.issueIds.length === 0) && (!value.issueNames || value.issueNames.length === 0)) {
    context.addIssue({ code: "custom", path: ["issueIds"], message: "At least one repair issue is required" });
  }
}

export const bookingCreateRequestSchema = z.object(bookingRequestBase).superRefine(requireRepairSelection);
export const estimateRequestSchema = z.object({
  deviceId: deviceIdSchema.optional(),
  brand: z.string().trim().max(160).optional(),
  model: z.string().trim().max(200).optional(),
  category: z.enum(["smartphone", "tablet", "smartwatch"]).optional(),
  issueIds: z.array(repairIssueIdSchema).max(32).optional(),
  issueNames: z.array(z.string().trim().min(1).max(200)).max(32).optional(),
  serviceMethod: serviceMethodSchema,
}).superRefine(requireRepairSelection);

export const messageRequestSchema = z.object({
  body: publicSafeText.min(1).max(5000),
  author: publicSafeText.max(200).optional(),
});

export const staffMessageRequestSchema = messageRequestSchema.extend({
  role: z.enum(["technician", "admin"]).optional(),
});

export const statusUpdateRequestSchema = z.object({
  status: bookingStatusSchema,
  note: publicSafeText.max(1000).optional(),
  actor: stableIdentifier.optional(),
});

export const assignmentRequestSchema = z.object({
  technician: publicSafeText.max(200).nullable(),
  actor: stableIdentifier.optional(),
  note: publicSafeText.max(1000).optional(),
});

export const publicBookingSchema = z.strictObject({
  id: stableIdentifier,
  reference: bookingReferenceSchema,
  status: bookingStatusSchema,
  statusHistory: z.array(statusHistoryEntrySchema),
  device: publicDeviceSchema,
  issues: z.array(bookingIssueSchema),
  serviceMethod: serviceMethodSchema,
  serviceArea: serviceAreaSchema,
  appointment: appointmentSchema,
  estimate: estimateSchema,
  assignedTechnician: publicSafeText.max(200).nullable(),
  messages: z.array(repairMessageSchema),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});

export const publicBookingResponseSchema = publicBookingSchema;
export const bookingResponseSchema = z.strictObject({
  booking: publicBookingSchema,
  nextActions: z.array(nonEmptyTrimmedString.max(240)),
});
export const bookingProjectionResponseSchema = z.strictObject({ booking: publicBookingSchema });

export const staffBookingSchema = z.strictObject({
  ...publicBookingSchema.shape,
  customer: customerProjectionSchema,
  intake: z.strictObject({
    description: z.string().trim().max(1000),
    voiceSummary: z.unknown().nullable(),
    photoIds: z.array(stableIdentifier),
  }),
});

export const staffBookingResponseSchema = z.strictObject({ booking: staffBookingSchema });
export const staffBookingListResponseSchema = z.strictObject({
  total: z.number().int().finite().nonnegative(),
  items: z.array(staffBookingSchema),
});

export const adminOverviewResponseSchema = z.strictObject({
  metrics: z.strictObject({
    total: z.number().int().finite().nonnegative(),
    active: z.number().int().finite().nonnegative(),
    pendingApproval: z.number().int().finite().nonnegative(),
    completed: z.number().int().finite().nonnegative(),
    cancelled: z.number().int().finite().nonnegative(),
    pipelineValue: z.number().finite().nonnegative(),
    currency: z.string().trim().regex(/^[A-Z]{3}$/),
  }),
  statusBreakdown: z.array(z.strictObject({
    status: bookingStatusSchema,
    count: z.number().int().finite().nonnegative(),
  })),
  recent: z.array(staffBookingSchema),
});

export function projectPublicBooking(booking) {
  if (!booking) return undefined;
  const device = booking.device || {};
  const estimate = booking.estimate || {};
  return publicBookingSchema.parse({
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    statusHistory: booking.statusHistory || [],
    device: {
      ...device,
      aliases: Array.isArray(device.aliases) ? device.aliases : [],
      active: device.active !== false,
      custom: Boolean(device.custom),
    },
    issues: (booking.issues || []).map((issue) => ({
      id: issue.id === "other" ? "diagnostics" : issue.id,
      name: issue.name,
      ...(issue.description !== undefined ? { description: issue.description } : {}),
    })),
    serviceMethod: booking.serviceMethod,
    serviceArea: booking.serviceArea,
    appointment: booking.appointment ?? null,
    estimate: {
      ...estimate,
      partsAvailability: normalizePartsAvailability(estimate.partsAvailability),
      issues: Array.isArray(estimate.issues)
        ? estimate.issues
        : (booking.issues || []).map((issue) => ({
            id: issue.id === "other" ? "diagnostics" : issue.id,
            name: issue.name,
            ...(issue.description !== undefined ? { description: issue.description } : {}),
          })),
      warnings: Array.isArray(estimate.warnings) ? estimate.warnings : [],
      assumptions: Array.isArray(estimate.assumptions) ? estimate.assumptions : [],
      validUntil: estimate.validUntil ?? null,
      manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
    },
    assignedTechnician: booking.assignedTechnician || null,
    messages: booking.messages || [],
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  });
}

export function projectStaffBooking(booking) {
  const publicBooking = projectPublicBooking(booking);
  if (!publicBooking) return undefined;
  return staffBookingSchema.parse({
    ...publicBooking,
    customer: {
      name: booking.customer?.name,
      phone: booking.customer?.phone,
      ...(booking.customer?.email !== undefined ? { email: booking.customer.email } : {}),
    },
    intake: {
      description: booking.intake?.description || "",
      voiceSummary: booking.intake?.voiceSummary ?? null,
      photoIds: Array.isArray(booking.intake?.photoIds) ? booking.intake.photoIds : [],
    },
  });
}

export const bookingIdSchema = stableIdentifier;
export const customerPhoneSchema = phoneSchema;
