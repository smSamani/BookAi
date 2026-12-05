import {
  bookingResponseSchema,
  calculateEstimateResultSchema,
  createBookingResultSchema,
  listIssuesResultSchema,
  publicStatusResultSchema,
  projectPublicBooking,
  searchDeviceResultSchema,
  validateServiceAreaResultSchema,
} from "../../shared/contracts/index.js";
import { createBookingRequestSchema } from "../../shared/contracts/agentTools.js";
import { idempotencyKeySchema } from "../../shared/contracts/common.js";
import { fingerprintBookingRequest } from "./bookingFingerprint.js";
import { publicBookingIssue } from "./repairIssueService.js";

export class AgentToolCoreError extends Error {
  constructor(code, message, { status = 400, category = "validation", retryable = false, safeMessageKey, cause } = {}) {
    super(message, { cause });
    this.name = "AgentToolCoreError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
    this.safeMessageKey = safeMessageKey;
  }
}

function requireService(services, name) {
  if (!services?.[name] || typeof services[name] !== "object") {
    throw new TypeError(`Agent Tool Core service requires ${name}.`);
  }
  return services[name];
}

function selectionError(selection) {
  if (selection.invalid?.length) {
    return new AgentToolCoreError("ISSUE_NOT_FOUND", "One or more repair issues are unavailable.", {
      status: 400,
      category: "validation",
      safeMessageKey: "tool.issue_not_found",
    });
  }
  if (selection.inactive?.length) {
    return new AgentToolCoreError("ISSUE_INACTIVE", "One or more repair issues are unavailable.", {
      status: 400,
      category: "validation",
      safeMessageKey: "tool.issue_inactive",
    });
  }
  if (selection.notApplicable?.length) {
    return new AgentToolCoreError("ISSUE_DEVICE_MISMATCH", "The selected repair issue is not available for this device.", {
      status: 400,
      category: "validation",
      safeMessageKey: "tool.issue_device_mismatch",
    });
  }
  if (!selection.issueIds?.length) {
    return new AgentToolCoreError("ISSUE_SELECTION_REQUIRED", "At least one repair issue is required.", {
      status: 400,
      category: "validation",
      safeMessageKey: "tool.issue_selection_required",
    });
  }
  return undefined;
}

function publicEstimateSummary(estimate) {
  return {
    currency: estimate.currency,
    minPrice: estimate.minPrice,
    maxPrice: estimate.maxPrice,
    ...(estimate.timeEstimate !== undefined ? { timeEstimate: estimate.timeEstimate } : {}),
    ...(estimate.validUntil !== undefined ? { validUntil: estimate.validUntil } : {}),
    ...(estimate.manualAssessmentRequired !== undefined
      ? { manualAssessmentRequired: estimate.manualAssessmentRequired }
      : {}),
  };
}

function publicBookingResult(response) {
  const booking = response?.booking;
  return createBookingResultSchema.parse({
    bookingId: booking.id,
    reference: booking.reference,
    status: booking.status,
    estimate: publicEstimateSummary(booking.estimate),
    createdAt: booking.createdAt,
  });
}

export function createAgentToolCoreService({ services } = {}) {
  const catalog = requireService(services, "catalog");
  const repairIssues = requireService(services, "repairIssues");
  const estimate = requireService(services, "estimate");
  const serviceArea = requireService(services, "serviceArea");
  const persistence = requireService(services, "persistence");

  async function searchDevice(input) {
    const result = await catalog.listDevices({
      query: input.query,
      brand: input.brand,
      category: input.deviceType || "all",
      limit: input.limit,
      offset: 0,
    });
    return searchDeviceResultSchema.parse({
      total: Math.min(result.total, 20),
      items: result.items.slice(0, 20).map((device) => ({
        deviceId: device.id,
        displayName: `${device.brand} ${device.model}`,
        brand: device.brand,
        deviceType: device.category,
        supported: true,
      })),
    });
  }

  async function resolveDevice(deviceId) {
    const device = await catalog.getDeviceById(deviceId);
    if (!device) {
      throw new AgentToolCoreError("DEVICE_NOT_FOUND", "The requested device is unavailable.", {
        status: 404,
        category: "not_found",
        safeMessageKey: "tool.device_not_found",
      });
    }
    return device;
  }

  async function listIssues(input) {
    let deviceCategory = input.deviceType;
    if (input.deviceId) deviceCategory = (await resolveDevice(input.deviceId)).category;
    const items = await repairIssues.listRepairIssues({ deviceCategory });
    return listIssuesResultSchema.parse({
      items: items.map((issue) => ({
        issueId: issue.id,
        displayName: issue.name || issue.label,
        description: issue.description || null,
        customerSelectable: true,
      })),
    });
  }

  async function resolveSelection(device, issueIds) {
    const selection = await repairIssues.resolveRepairSelection({ issueIds }, { deviceCategory: device.category });
    const error = selectionError(selection);
    if (error) throw error;
    return selection;
  }

  async function calculateEstimate(input) {
    const device = await resolveDevice(input.deviceId);
    const selection = await resolveSelection(device, input.issueIds);
    const result = await estimate.calculateEstimate({
      device,
      issueIds: selection.issueIds,
      serviceMethod: input.serviceMode,
    });
    return calculateEstimateResultSchema.parse({ estimate: result });
  }

  async function validateServiceArea(input) {
    const result = await serviceArea.validateServiceArea({
      query: input.query,
      postcode: input.postcode,
      latitude: input.latitude,
      longitude: input.longitude,
      serviceMethod: input.serviceMode,
    });
    const reasonCode = !result.validFormat
      ? "INPUT_INVALID"
      : result.serviceAvailable
        ? "ELIGIBLE"
        : "SERVICE_UNAVAILABLE";
    return validateServiceAreaResultSchema.parse({
      eligible: Boolean(result.serviceAvailable),
      serviceMode: input.serviceMode,
      reasonCode,
      ...(result.province ? { coverageAreaLabel: result.province } : {}),
    });
  }

  async function createBooking(input, { idempotencyKey, confirmedOperation } = {}) {
    if (!confirmedOperation) {
      throw new AgentToolCoreError("BOOKING_CONFIRMATION_REQUIRED", "A trusted confirmation is required before booking creation.", {
        status: 403,
        category: "authorization",
        safeMessageKey: "booking.confirmation_required",
      });
    }
    const parsedKey = idempotencyKeySchema.safeParse(idempotencyKey);
    if (!parsedKey.success) {
      throw new AgentToolCoreError("IDEMPOTENCY_KEY_REQUIRED", "A stable booking idempotency key is required.", {
        status: 400,
        category: "validation",
        safeMessageKey: "booking.idempotency_required",
      });
    }
    const parsedInput = createBookingRequestSchema.parse(input);
    const device = await resolveDevice(parsedInput.deviceId);
    const selection = await resolveSelection(device, parsedInput.issueIds);
    const serviceAreaResult = parsedInput.serviceMethod === "post"
      ? await serviceArea.validateServiceArea({
        postcode: parsedInput.postcode || "34000",
        serviceMethod: "post",
      })
      : await serviceArea.validateServiceArea({
        postcode: parsedInput.postcode || "",
        serviceMethod: parsedInput.serviceMethod,
      });
    const authoritativeEstimate = await estimate.calculateEstimate({
      device,
      issueIds: selection.issueIds,
      serviceMethod: parsedInput.serviceMethod,
    });
    const fingerprint = fingerprintBookingRequest({
      payload: parsedInput,
      device,
      issueIds: selection.issueIds,
    });
    const result = await persistence.createBooking({
      key: parsedKey.data,
      fingerprint,
      bookingInput: {
        customer: parsedInput.customer,
        device,
        issues: selection.issues.map(publicBookingIssue),
        serviceMethod: parsedInput.serviceMethod,
        serviceArea: serviceAreaResult,
        appointment: parsedInput.appointment || null,
        estimate: authoritativeEstimate,
        intake: {
          description: parsedInput.description || "",
          voiceSummary: null,
          photoIds: parsedInput.photoIds || [],
        },
      },
      responseFactory: (booking) => bookingResponseSchema.parse({
        booking: projectPublicBooking(booking),
        nextActions: ["Customer confirmation message", "Admin review: approve or reject", "Technician assignment"],
      }),
    });
    if (result.status === "conflict") {
      throw new AgentToolCoreError("IDEMPOTENCY_KEY_CONFLICT", "The booking idempotency key belongs to a different request.", {
        status: 409,
        category: "conflict",
        safeMessageKey: "booking.idempotency_conflict",
      });
    }
    if (result.status === "in_progress") {
      throw new AgentToolCoreError("IDEMPOTENCY_REQUEST_IN_PROGRESS", "The booking request is still being processed.", {
        status: 409,
        category: "conflict",
        retryable: true,
        safeMessageKey: "booking.idempotency_in_progress",
      });
    }
    return {
      data: publicBookingResult(result.response),
      idempotencyOutcome: result.status === "replay" ? "replayed" : "created",
    };
  }

  async function getPublicStatus(input) {
    const booking = await persistence.findBooking(input.reference);
    if (!booking) {
      return publicStatusResultSchema.parse({
        found: false,
        publicStatus: null,
        customerSafeMessageCode: "PUBLIC_STATUS_NOT_FOUND",
        lastUpdatedAt: null,
      });
    }
    const projection = projectPublicBooking(booking);
    return publicStatusResultSchema.parse({
      found: true,
      publicStatus: projection.status,
      customerSafeMessageCode: "PUBLIC_STATUS_FOUND",
      lastUpdatedAt: projection.updatedAt,
    });
  }

  return Object.freeze({
    searchDevice,
    listIssues,
    calculateEstimate,
    validateServiceArea,
    createBooking,
    getPublicStatus,
  });
}
