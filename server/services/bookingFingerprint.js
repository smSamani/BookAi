import { createHash } from "node:crypto";

function trimmedOrNull(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function canonicalizeValue(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalizeValue(value[key])]),
    );
  }
  return String(value);
}

function canonicalizeDevice(device) {
  if (!device) return { kind: "unknown", value: null };
  if (device.custom) {
    return {
      kind: "custom",
      brand: trimmedOrNull(device.brand),
      model: trimmedOrNull(device.model),
      category: trimmedOrNull(device.category),
    };
  }
  return { kind: "catalog", id: trimmedOrNull(device.id) };
}

function canonicalizeAppointment(appointment) {
  const date = trimmedOrNull(appointment?.date);
  const slot = trimmedOrNull(appointment?.slot);
  return date || slot ? { date, slot } : null;
}

function sortedUniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(trimmedOrNull).filter(Boolean))].sort();
}

export function canonicalBookingRequest({ payload, device, issueIds }) {
  const customer = payload?.customer || {};
  return {
    customer: {
      name: trimmedOrNull(customer.name),
      phone: trimmedOrNull(customer.phone),
      email: trimmedOrNull(customer.email),
    },
    device: canonicalizeDevice(device),
    issueIds: sortedUniqueStrings(issueIds),
    description: trimmedOrNull(payload?.description),
    voiceSummary: canonicalizeValue(payload?.voiceSummary),
    photoIds: sortedUniqueStrings(payload?.photoIds),
    serviceMethod: trimmedOrNull(payload?.serviceMethod),
    postcode: trimmedOrNull(payload?.postcode),
    appointment: canonicalizeAppointment(payload?.appointment),
  };
}

export function stableStringify(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function fingerprintBookingRequest(input) {
  const canonical = canonicalBookingRequest(input);
  return createHash("sha256").update(stableStringify(canonical)).digest("hex");
}
