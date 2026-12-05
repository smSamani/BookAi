import { addFinding } from "./importReport.js";
import { deviceCatalog } from "../../data/catalog.js";
import { repairIssues } from "../../data/repairIssues.js";
import {
  BOOKING_STATUSES,
  ImportError,
  cloneJson,
  isBookingReference,
  isIsoDate,
  isPlainObject,
  isUuid,
  normalizeEmail,
  normalizePhone,
  recordLabel,
  sha256,
  stableStringify,
  timestampToIso,
} from "./importUtils.js";

const DEVICE_CATEGORIES = new Set(["smartphone", "tablet", "smartwatch"]);
const SERVICE_METHODS = new Set(["pickup", "technician", "dropoff", "post"]);
const HISTORY_ACTORS = new Set(["system", "customer", "admin", "technician", "import"]);
const KNOWN_DEVICE_IDS = new Set(deviceCatalog.map((device) => device.id));
const KNOWN_REPAIR_ISSUE_IDS = new Set(repairIssues.map((issue) => issue.id));

function stringValue(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validMoney(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && Math.round(value * 100) === value * 100;
}

function addInvalid(report, source, label, code, message) {
  addFinding(report, { category: "invalid", code, source, recordLabel: label, message, blocking: true });
}

function addWarning(report, source, label, code, message) {
  addFinding(report, { category: "warning", code, source, recordLabel: label, message });
}

function normalizeHistory(rawHistory, status, createdAt, source, label, report) {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) {
    addWarning(report, source, label, "missing_status_history", "No usable status history was present; one initial import entry will be created.");
    return [{ status, note: "Imported from JSON storage.", at: createdAt, actor: "import" }];
  }
  const history = [];
  const seen = new Set();
  for (let index = 0; index < rawHistory.length; index += 1) {
    const entry = rawHistory[index];
    if (!isPlainObject(entry)) {
      addInvalid(report, source, label, "invalid_status_history_entry", "A status history entry is not an object.");
      continue;
    }
    const entryStatus = stringValue(entry.status);
    const at = timestampToIso(entry.at);
    const actor = stringValue(entry.actor) || "import";
    if (!entryStatus || !BOOKING_STATUSES.has(entryStatus)) {
      addInvalid(report, source, label, "invalid_status_history_status", "A status history entry has an unsupported status.");
      continue;
    }
    if (!at) {
      addInvalid(report, source, label, "invalid_status_history_timestamp", "A status history entry has an invalid timestamp.");
      continue;
    }
    const normalizedActor = actor.toLowerCase();
    const sourceActor = HISTORY_ACTORS.has(normalizedActor) ? normalizedActor : "import";
    if (sourceActor !== normalizedActor) {
      addWarning(report, source, label, "history_actor_normalized", "An unrecognized history actor was stored as import provenance.");
    }
    const normalized = {
      status: entryStatus,
      note: typeof entry.note === "string" ? entry.note : "",
      at,
      actor: sourceActor,
    };
    const fingerprint = stableStringify(normalized);
    if (seen.has(fingerprint)) {
      addFinding(report, { category: "duplicate", code: "duplicate_status_history", source, recordLabel: label, message: "An exact duplicate history entry was ignored." });
      continue;
    }
    seen.add(fingerprint);
    history.push(normalized);
  }
  if (history.length === 0) return [{ status, note: "Imported from JSON storage.", at: createdAt, actor: "import" }];
  if (history.at(-1).status !== status) {
    addFinding(report, { category: "conflict", code: "status_history_current_status_mismatch", source, recordLabel: label, message: "The final status history entry does not match the booking status.", blocking: true });
  }
  return history;
}

function normalizeBooking(raw, index, report, source) {
  const preliminaryLabel = recordLabel({ reference: raw?.reference, id: raw?.id, index, kind: "booking" });
  if (!isPlainObject(raw)) {
    addInvalid(report, source, preliminaryLabel, "booking_record_invalid", "A booking record is not an object.");
    return null;
  }
  if (!isBookingReference(raw.reference)) {
    addInvalid(report, source, preliminaryLabel, "invalid_booking_reference", "A booking must have a valid customer-visible reference.");
    return null;
  }
  const label = raw.reference;
  if (raw.id !== undefined && !isUuid(raw.id)) {
    addInvalid(report, source, label, "invalid_booking_id", "A provided booking id must be a UUID.");
    return null;
  }
  const status = stringValue(raw.status);
  if (!status || !BOOKING_STATUSES.has(status)) {
    addInvalid(report, source, label, "invalid_booking_status", "A booking has an unsupported status.");
    return null;
  }
  const createdAt = timestampToIso(raw.createdAt);
  if (!createdAt) {
    addInvalid(report, source, label, "invalid_booking_created_at", "A booking must have a valid createdAt timestamp.");
    return null;
  }
  const updatedAt = raw.updatedAt === undefined ? createdAt : timestampToIso(raw.updatedAt);
  if (!updatedAt) {
    addInvalid(report, source, label, "invalid_booking_updated_at", "A booking updatedAt timestamp is invalid.");
    return null;
  }
  if (raw.updatedAt === undefined) addWarning(report, source, label, "missing_booking_updated_at", "updatedAt was absent; createdAt was used.");

  const customer = raw.customer;
  if (!isPlainObject(customer) || !stringValue(customer.name) || !stringValue(customer.phone)) {
    addInvalid(report, source, label, "invalid_customer_identity", "A booking must include a customer name and phone.");
    return null;
  }
  if (customer.id !== undefined && !isUuid(customer.id)) {
    addInvalid(report, source, label, "invalid_customer_id", "A provided customer id must be a UUID.");
    return null;
  }
  const email = customer.email === undefined || customer.email === "" ? "" : stringValue(customer.email);
  if (customer.email !== undefined && customer.email !== "" && !email) {
    addInvalid(report, source, label, "invalid_customer_email", "A customer email must be a non-empty string when supplied.");
    return null;
  }

  const device = raw.device;
  if (!isPlainObject(device) || !stringValue(device.brand) || !stringValue(device.model) || !stringValue(device.category)) {
    addInvalid(report, source, label, "invalid_device_snapshot", "A booking must include a device brand, model, and category.");
    return null;
  }
  if (!DEVICE_CATEGORIES.has(device.category)) {
    addInvalid(report, source, label, "invalid_device_category", "A device category is not supported by the PostgreSQL schema.");
    return null;
  }
  const custom = device.custom === true;
  if (device.custom === undefined) addWarning(report, source, label, "missing_device_custom_flag", "The legacy device custom flag was absent and was treated as false.");
  if (!custom && !stringValue(device.id)) {
    addInvalid(report, source, label, "missing_device_id", "A non-custom device must preserve a catalog device id.");
    return null;
  }
  if (custom && device.id !== undefined && device.id !== null && typeof device.id !== "string") {
    addInvalid(report, source, label, "invalid_custom_device_id", "A custom device id must be a string when supplied.");
    return null;
  }
  if (!custom && !KNOWN_DEVICE_IDS.has(device.id)) {
    addWarning(report, source, label, "unknown_device_id", "The catalog device id is not present in the current catalog; its source snapshot will be preserved.");
  }

  if (!Array.isArray(raw.issues)) {
    addInvalid(report, source, label, "invalid_repair_issues", "A booking issue snapshot must be an array.");
    return null;
  }
  const issues = [];
  for (const issue of raw.issues) {
    if (!isPlainObject(issue) || !stringValue(issue.id) || !stringValue(issue.name)) {
      addInvalid(report, source, label, "invalid_repair_issue_snapshot", "Every repair issue snapshot needs an id and name.");
      return null;
    }
    if (!KNOWN_REPAIR_ISSUE_IDS.has(issue.id) && issue.custom !== true) {
      addWarning(report, source, label, "unknown_repair_issue_id", "The repair issue id is not present in the current taxonomy; its source snapshot will be preserved.");
    }
    issues.push(cloneJson(issue));
  }

  const serviceMethod = stringValue(raw.serviceMethod);
  if (!serviceMethod || !SERVICE_METHODS.has(serviceMethod)) {
    addInvalid(report, source, label, "invalid_service_method", "A booking service method is not supported by the PostgreSQL schema.");
    return null;
  }
  const serviceArea = isPlainObject(raw.serviceArea) ? cloneJson(raw.serviceArea) : {};
  const address = isPlainObject(raw.address) ? cloneJson(raw.address) : {};
  const intake = isPlainObject(raw.intake) ? cloneJson(raw.intake) : {};
  const estimate = raw.estimate;
  if (!isPlainObject(estimate) || !validMoney(estimate.minPrice) || !validMoney(estimate.maxPrice) || estimate.maxPrice < estimate.minPrice) {
    addInvalid(report, source, label, "invalid_estimate", "A booking estimate must contain valid non-negative two-decimal bounds.");
    return null;
  }
  if (typeof estimate.currency !== "string" || !/^[A-Z]{3}$/.test(estimate.currency)) {
    addInvalid(report, source, label, "invalid_estimate_currency", "A booking estimate must preserve a three-letter uppercase currency code.");
    return null;
  }
  const appointment = raw.appointment === null || raw.appointment === undefined
    ? null
    : isPlainObject(raw.appointment) ? cloneJson(raw.appointment) : null;
  if (raw.appointment !== undefined && raw.appointment !== null && !appointment) {
    addInvalid(report, source, label, "invalid_appointment", "An appointment snapshot must be an object or null.");
    return null;
  }
  if (appointment?.date !== undefined && appointment.date !== null && !isIsoDate(appointment.date)) {
    addInvalid(report, source, label, "invalid_appointment_date", "An appointment date must use YYYY-MM-DD.");
    return null;
  }

  const history = normalizeHistory(raw.statusHistory, status, createdAt, source, label, report);
  const normalized = {
    ...(raw.id ? { id: raw.id } : {}),
    reference: raw.reference,
    status,
    customer: {
      ...(customer.id ? { id: customer.id } : {}),
      name: customer.name.trim(),
      phone: customer.phone.trim(),
      email: email || "",
    },
    device: {
      ...cloneJson(device),
      brand: device.brand.trim(),
      model: device.model.trim(),
      category: device.category,
      custom,
    },
    issues,
    ...(raw.customIssueContext !== undefined ? { customIssueContext: raw.customIssueContext } : {}),
    serviceMethod,
    serviceArea,
    address,
    appointment,
    estimate: cloneJson(estimate),
    intake,
    ...(raw.assignedTechnician !== undefined ? { assignedTechnician: raw.assignedTechnician } : {}),
    ...(raw.assignedStaffUserId !== undefined ? { assignedStaffUserId: raw.assignedStaffUserId } : {}),
    createdAt,
    updatedAt,
    statusHistory: history,
  };
  const identityFingerprint = sha256(stableStringify({
    ...normalized,
    customer: { name: normalized.customer.name, phone: normalized.customer.phone, email: normalized.customer.email },
    device: normalized.device,
  }));
  if (raw.messages !== undefined) normalized.messages = cloneJson(raw.messages);
  return {
    input: normalized,
    sourceIndex: index,
    sourceLabel: label,
    sourceFingerprint: identityFingerprint,
    customerIdentity: {
      email: normalizeEmail(normalized.customer.email),
      phone: normalizePhone(normalized.customer.phone),
    },
  };
}

export function transformBookings({ bookings, report, source = "bookings.json" } = {}) {
  if (!Array.isArray(bookings)) throw new ImportError("bookings_source_shape_invalid", "The bookings source must be an array.");
  const candidates = [];
  for (let index = 0; index < bookings.length; index += 1) {
    const candidate = normalizeBooking(bookings[index], index, report, source);
    if (candidate) candidates.push(candidate);
  }

  const byReference = new Map();
  const byId = new Map();
  const blockedReferences = new Set();
  const blockedIds = new Set();
  const canonical = [];
  for (const candidate of candidates) {
    const refPrevious = byReference.get(candidate.input.reference);
    if (refPrevious) {
      if (refPrevious.sourceFingerprint === candidate.sourceFingerprint) {
        addFinding(report, { category: "duplicate", code: "duplicate_booking_reference_identical", source, recordLabel: candidate.sourceLabel, message: "An exact duplicate booking reference was ignored." });
      } else {
        blockedReferences.add(candidate.input.reference);
        addFinding(report, { category: "conflict", code: "duplicate_booking_reference_conflict", source, recordLabel: candidate.sourceLabel, message: "The same booking reference has materially different source records.", blocking: true });
      }
      continue;
    }
    if (candidate.input.id) {
      const idPrevious = byId.get(candidate.input.id);
      if (idPrevious) {
        if (idPrevious.sourceFingerprint === candidate.sourceFingerprint) {
          addFinding(report, { category: "duplicate", code: "duplicate_booking_id_identical", source, recordLabel: candidate.sourceLabel, message: "An exact duplicate booking id was ignored." });
        } else {
          blockedIds.add(candidate.input.id);
          addFinding(report, { category: "conflict", code: "duplicate_booking_id_conflict", source, recordLabel: candidate.sourceLabel, message: "The same internal booking id has materially different source records.", blocking: true });
        }
        continue;
      }
    }
    byReference.set(candidate.input.reference, candidate);
    if (candidate.input.id) byId.set(candidate.input.id, candidate);
    canonical.push(candidate);
  }

  const records = canonical.filter((candidate) => !blockedReferences.has(candidate.input.reference) && (!candidate.input.id || !blockedIds.has(candidate.input.id)));
  for (const candidate of records) {
    addFinding(report, { category: "valid", code: "valid_booking", source, recordLabel: candidate.sourceLabel, message: "Booking passed import validation." });
  }
  const customerGroups = new Map();
  for (const candidate of records) {
    const key = candidate.customerIdentity.email && candidate.customerIdentity.phone
      ? `${candidate.customerIdentity.email}|${candidate.customerIdentity.phone}`
      : null;
    if (!key) continue;
    const previous = customerGroups.get(key);
    if (previous && previous.input.customer.name !== candidate.input.customer.name) {
      addFinding(report, { category: "warning", code: "strong_customer_match_name_mismatch", source, recordLabel: candidate.sourceLabel, message: "Potential customer matches are reported but never merged automatically when names differ." });
    } else if (previous) {
      addFinding(report, { category: "warning", code: "potential_customer_duplicate", source, recordLabel: candidate.sourceLabel, message: "A strong contact match exists; separate source bookings remain separate customer records pending review." });
    } else {
      customerGroups.set(key, candidate);
    }
  }
  return { records, sourceRecords: candidates };
}
