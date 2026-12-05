import { randomUUID } from "node:crypto";
import { repositoryValidationError } from "../../repositoryErrors.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BOOKING_REFERENCE_PATTERN = /^ATA-\d{8}-[A-Z0-9]{6}$/;
const BOOKING_STATUSES = new Set([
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
const STATUS_SOURCES = new Set(["system", "customer", "admin", "technician", "import"]);

function plainObject(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw repositoryValidationError(`${field} must be a JSON object.`);
  }
  return value;
}

function arrayValue(value, field) {
  if (!Array.isArray(value)) throw repositoryValidationError(`${field} must be a JSON array.`);
  return value;
}

function requiredString(value, field) {
  if (typeof value !== "string" || !value.trim()) throw repositoryValidationError(`${field} must be a non-empty string.`);
  return value;
}

function optionalString(value) {
  return value === undefined || value === null || value === "" ? null : String(value);
}

function timestampValue(value, field, fallback = new Date()) {
  const candidate = value === undefined || value === null ? fallback : value;
  const date = candidate instanceof Date ? candidate : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`${field} must be a valid timestamp.`);
  return date.toISOString();
}

function dateValue(value, field) {
  if (value === undefined || value === null || value === "") return null;
  const normalized = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) throw repositoryValidationError(`${field} must be an ISO date.`);
  return normalized;
}

function uuidValue(value, field, fallback = randomUUID()) {
  const candidate = value || fallback;
  if (!UUID_PATTERN.test(candidate)) throw repositoryValidationError(`${field} must be a UUID.`);
  return candidate;
}

function moneyValue(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || Math.round(number * 100) !== number * 100) {
    throw repositoryValidationError(`${field} must be a finite non-negative amount with at most two decimals.`);
  }
  return number;
}

function integerOrNull(value, field) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw repositoryValidationError(`${field} must be a non-negative integer.`);
  return number;
}

function jsonArray(value, field, fallback = []) {
  if (value === undefined || value === null) return fallback;
  return arrayValue(value, field);
}

function jsonObject(value, field, fallback = {}) {
  if (value === undefined || value === null) return fallback;
  return plainObject(value, field);
}

function jsonb(value) {
  return value === null || value === undefined ? null : JSON.stringify(value);
}

export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function sourceFromActor(actor = "system") {
  const normalized = String(actor || "system").trim().toLowerCase();
  if (STATUS_SOURCES.has(normalized)) return normalized;
  if (normalized.includes("tech")) return "technician";
  if (normalized.includes("admin")) return "admin";
  return "import";
}

export function referenceFromDate(date = new Date()) {
  const iso = timestampValue(date, "reference date");
  return `ATA-${iso.slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 6).toUpperCase()}`;
}

export function bookingHistoryToRows(input, bookingId, currentStatus) {
  const sourceHistory = Array.isArray(input.statusHistory) && input.statusHistory.length > 0
    ? input.statusHistory
    : [{ status: currentStatus, note: "Booking received.", at: input.createdAt, actor: "system" }];
  let previousStatus = null;
  return sourceHistory.map((entry, index) => {
    const status = requiredString(entry?.status, `statusHistory[${index}].status`);
    if (!BOOKING_STATUSES.has(status)) throw repositoryValidationError(`statusHistory[${index}].status is unsupported.`);
    const row = {
      id: uuidValue(entry?.id, `statusHistory[${index}].id`),
      bookingId,
      fromStatus: previousStatus,
      toStatus: status,
      changedAt: timestampValue(entry?.at, `statusHistory[${index}].at`, new Date()),
      changedByStaffUserId: isUuid(entry?.actor) ? entry.actor : null,
      source: sourceFromActor(entry?.actor),
      reason: optionalString(entry?.note),
    };
    previousStatus = status;
    return row;
  });
}

export function bookingInputToRow(input = {}) {
  const customer = plainObject(input.customer, "customer");
  const device = plainObject(input.device, "device");
  const issues = jsonArray(input.issues, "issues");
  const serviceArea = jsonObject(input.serviceArea, "serviceArea");
  const estimate = plainObject(input.estimate, "estimate");
  const intake = jsonObject(input.intake, "intake");
  const address = jsonObject(input.address, "address");
  const id = uuidValue(input.id, "booking id");
  const reference = input.reference || referenceFromDate(input.createdAt);
  if (!BOOKING_REFERENCE_PATTERN.test(reference)) throw repositoryValidationError("booking reference has an invalid format.");
  const status = input.status || "submitted";
  if (!BOOKING_STATUSES.has(status)) throw repositoryValidationError("booking status is unsupported.");
  const deviceCustom = Boolean(device.custom);
  const deviceId = deviceCustom ? null : optionalString(device.id);
  if (!deviceCustom && !deviceId) throw repositoryValidationError("catalog bookings require a device id.");
  const minPrice = moneyValue(estimate.minPrice, "estimate.minPrice");
  const maxPrice = moneyValue(estimate.maxPrice, "estimate.maxPrice");
  if (maxPrice < minPrice) throw repositoryValidationError("estimate.maxPrice must not be below estimate.minPrice.");
  const createdAt = timestampValue(input.createdAt, "createdAt");
  const updatedAt = timestampValue(input.updatedAt, "updatedAt", new Date(createdAt));
  const customerId = uuidValue(customer.id || input.customerId, "customer id");
  const row = {
    id,
    reference,
    status,
    customerId,
    customerName: requiredString(customer.name, "customer.name"),
    customerPhone: requiredString(customer.phone, "customer.phone"),
    customerEmail: optionalString(customer.email),
    deviceId,
    deviceBrand: requiredString(device.brand, "device.brand"),
    deviceModel: requiredString(device.model, "device.model"),
    deviceCategory: requiredString(device.category, "device.category"),
    deviceCustom,
    deviceSummary: jsonb(device),
    issueIds: issues.map((issue, index) => requiredString(issue?.id, `issues[${index}].id`)),
    issueSummaries: jsonb(issues),
    customIssueContext: optionalString(input.customIssueContext),
    serviceMethod: requiredString(input.serviceMethod, "serviceMethod"),
    serviceAreaPostcode: optionalString(serviceArea.postcode),
    serviceAreaProvinceCode: optionalString(serviceArea.provinceCode),
    serviceAreaHubCode: optionalString(serviceArea.hubCode),
    serviceAreaAvailable: serviceArea.serviceAvailable === undefined ? null : Boolean(serviceArea.serviceAvailable),
    serviceAreaSnapshot: jsonb(serviceArea),
    addressLine1: optionalString(address.line1 || address.addressLine1),
    addressLine2: optionalString(address.line2 || address.addressLine2),
    addressCity: optionalString(address.city),
    addressRegion: optionalString(address.region),
    addressPostcode: optionalString(address.postcode),
    appointmentDate: dateValue(input.appointment?.date, "appointment.date"),
    appointmentSlot: optionalString(input.appointment?.slot),
    intakeDescription: optionalString(intake.description),
    voiceSummary: input.intake?.voiceSummary === undefined ? null : jsonb(input.intake.voiceSummary),
    intakePhotoIds: jsonArray(intake.photoIds, "intake.photoIds"),
    estimateMinPrice: minPrice,
    estimateMaxPrice: maxPrice,
    estimateCurrency: requiredString(estimate.currency, "estimate.currency"),
    estimateTimeEstimate: optionalString(estimate.timeEstimate),
    estimateMinutes: integerOrNull(estimate.estimatedMinutes, "estimate.estimatedMinutes"),
    estimatePartsAvailability: optionalString(estimate.partsAvailability),
    estimateIssues: jsonb(jsonArray(estimate.issues, "estimate.issues")),
    estimateWarnings: jsonb(jsonArray(estimate.warnings, "estimate.warnings")),
    estimateAssumptions: jsonb(jsonArray(estimate.assumptions, "estimate.assumptions")),
    estimateVersion: optionalString(estimate.version),
    estimateValidUntil: estimate.validUntil ? timestampValue(estimate.validUntil, "estimate.validUntil") : null,
    estimateManualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
    assignedStaffUserId: input.assignedStaffUserId ? uuidValue(input.assignedStaffUserId, "assignedStaffUserId") : null,
    assignedTechnicianSnapshot: optionalString(input.assignedTechnician),
    createdAt,
    updatedAt,
  };
  return { ...row, historyRows: bookingHistoryToRows({ ...input, createdAt }, id, status) };
}

function numericValue(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw repositoryValidationError(`Stored booking ${field} is not numeric.`);
  return number;
}

function timestampFromRow(value, field) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`Stored booking ${field} is not a timestamp.`);
  return date.toISOString();
}

function mapAppointment(row) {
  if (!row.appointment_date && !row.appointment_slot) return null;
  const appointmentDate = row.appointment_date instanceof Date
    ? row.appointment_date.toISOString().slice(0, 10)
    : String(row.appointment_date || "").slice(0, 10);
  return {
    ...(row.appointment_date ? { date: appointmentDate } : {}),
    ...(row.appointment_slot ? { slot: row.appointment_slot } : {}),
  };
}

function normalizePartsAvailability(value) {
  if (["in_stock", "limited_stock", "order_required", "unknown"].includes(value)) return value;
  if (value === "In Stock" || value === "available") return "in_stock";
  if (value === "Limited Stock") return "limited_stock";
  if (value === "Order on Request") return "order_required";
  return "unknown";
}

export function statusHistoryRowToDomain(row) {
  return {
    status: row.to_status,
    note: row.reason || "",
    at: timestampFromRow(row.changed_at, "status_history.changed_at"),
    actor: row.source || "system",
  };
}

export function bookingRowToDomain(row, { statusHistory = [], messages = [] } = {}) {
  if (!row || typeof row !== "object") throw repositoryValidationError("Stored booking row is invalid.");
  const deviceSummary = plainObject(row.device_summary, "device_summary");
  const deviceId = row.device_id || deviceSummary.id;
  if (!deviceId) throw repositoryValidationError("Stored booking device identity is missing.");
  const issueSummaries = arrayValue(row.issue_summaries, "issue_summaries");
  const issueIds = arrayValue(row.issue_ids, "issue_ids");
  if (issueSummaries.length !== issueIds.length) throw repositoryValidationError("Stored booking issue snapshots are inconsistent.");
  const serviceArea = plainObject(row.service_area_snapshot, "service_area_snapshot");
  const estimateIssues = arrayValue(row.estimate_issues, "estimate_issues");
  const estimateWarnings = arrayValue(row.estimate_warnings, "estimate_warnings");
  const estimateAssumptions = arrayValue(row.estimate_assumptions, "estimate_assumptions");
  return {
    id: requiredString(row.id, "id"),
    reference: requiredString(row.reference, "reference"),
    status: requiredString(row.status, "status"),
    customer: {
      id: requiredString(row.customer_id, "customer_id"),
      name: requiredString(row.customer_name, "customer_name"),
      phone: requiredString(row.customer_phone, "customer_phone"),
      email: row.customer_email || "",
    },
    device: {
      ...deviceSummary,
      id: deviceId,
      brand: row.device_brand,
      model: row.device_model,
      category: row.device_category,
      series: deviceSummary.series || row.device_brand,
      releaseYear: Number.isInteger(Number(deviceSummary.releaseYear)) ? Number(deviceSummary.releaseYear) : 1900,
      turkeyMarketStatus: deviceSummary.turkeyMarketStatus || "uncatalogued",
      aliases: Array.isArray(deviceSummary.aliases) ? deviceSummary.aliases : [],
      repairTier: deviceSummary.repairTier || "standard",
      partsProfile: deviceSummary.partsProfile || "stocked",
      active: deviceSummary.active !== false,
      custom: Boolean(row.device_custom),
    },
    issues: issueSummaries,
    serviceMethod: row.service_method,
    serviceArea: {
      ...serviceArea,
      validFormat: serviceArea.validFormat ?? Boolean(row.service_area_postcode || row.service_area_province_code),
      serviceAvailable: serviceArea.serviceAvailable ?? (row.service_area_available === null ? false : Boolean(row.service_area_available)),
      serviceMethod: serviceArea.serviceMethod || row.service_method,
      supportedMethods: Array.isArray(serviceArea.supportedMethods) ? serviceArea.supportedMethods : [],
      reason: serviceArea.reason || "Imported service-area snapshot.",
      ...(row.service_area_postcode !== null ? { postcode: row.service_area_postcode || "" } : {}),
      ...(row.service_area_province_code !== null ? { provinceCode: row.service_area_province_code || "" } : {}),
      ...(row.service_area_hub_code !== null ? { hubCode: row.service_area_hub_code || "" } : {}),
      ...(row.service_area_available !== null ? { serviceAvailable: Boolean(row.service_area_available) } : {}),
    },
    address: {
      line1: row.address_line1 || "",
      line2: row.address_line2 || "",
      city: row.address_city || "",
      region: row.address_region || "",
      postcode: row.address_postcode || "",
    },
    appointment: mapAppointment(row),
    estimate: {
      currency: row.estimate_currency,
      minPrice: numericValue(row.estimate_min_price, "estimate_min_price"),
      maxPrice: numericValue(row.estimate_max_price, "estimate_max_price"),
      timeEstimate: row.estimate_time_estimate || "",
      estimatedMinutes: row.estimate_minutes === null ? 0 : numericValue(row.estimate_minutes, "estimate_minutes"),
      partsAvailability: normalizePartsAvailability(row.estimate_parts_availability),
      issues: estimateIssues,
      warnings: estimateWarnings,
      assumptions: estimateAssumptions,
      version: row.estimate_version || "",
      validUntil: row.estimate_valid_until ? timestampFromRow(row.estimate_valid_until, "estimate_valid_until") : null,
      manualAssessmentRequired: Boolean(row.estimate_manual_assessment_required),
    },
    intake: {
      description: row.intake_description || "",
      voiceSummary: row.voice_summary ?? null,
      photoIds: arrayValue(row.intake_photo_ids, "intake_photo_ids"),
    },
    assignedTechnician: row.assigned_technician_snapshot || null,
    statusHistory,
    messages,
    createdAt: timestampFromRow(row.created_at, "created_at"),
    updatedAt: timestampFromRow(row.updated_at, "updated_at"),
  };
}
