/**
 * Frontend API adapter.
 *
 * Despite the historical filename, booking submission is Core API-only. The
 * remaining helpers are limited to API mapping and service-area compatibility.
 */
import type {
  RepairIssue,
  BookingData,
  RepairEstimate,
  BookingConfirmation,
} from '../types/booking';
import { api as backendApi, type BackendEstimate, type ServiceAreaValidationResponse } from './client';

const SERVICE_METHOD_LABELS: Record<string, string> = {
  pickup: 'Collection & Delivery',
  technician: 'Technician Visit',
  dropoff: 'Store Drop-off',
  post: 'Postal Repair',
};

export const serviceMethodLabel = (m: string) => SERVICE_METHOD_LABELS[m] ?? m;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const simulateLatency = (ms = 500) => new Promise<void>((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Public API surface
// ---------------------------------------------------------------------------

export async function getRepairIssues(deviceCategory = 'smartphone'): Promise<RepairIssue[]> {
  const response = await backendApi.getRepairIssues(deviceCategory);
  return response.items;
}

export interface PostcodeResult {
  postcode: string;
  serviceable: boolean;
  province?: string;
  provinceCode?: string;
  hubCode?: string;
  supportedMethods?: string[];
  reason?: string;
  inputType?: string;
  matchedBy?: string;
}

export async function checkPostcode(code: string, serviceMethod = 'pickup'): Promise<PostcodeResult> {
  try {
    const result = await backendApi.validateServiceArea({ query: code, serviceMethod });
    return {
      postcode: result.postcode || code.trim().toUpperCase(),
      serviceable: result.serviceAvailable,
      province: result.province,
      provinceCode: result.provinceCode,
      hubCode: result.hubCode,
      supportedMethods: result.supportedMethods,
      reason: result.reason,
      inputType: result.inputType,
      matchedBy: result.matchedBy,
    };
  } catch {
    await simulateLatency(300);
  }

  const clean = code.trim().toUpperCase();
  const serviceable = clean.length >= 3 && !clean.endsWith('999') && !clean.endsWith('000');
  return { postcode: clean, serviceable, reason: serviceable ? 'Service is available.' : 'Outside service area.' };
}

export async function checkLocation(
  latitude: number,
  longitude: number,
  serviceMethod = 'pickup',
): Promise<PostcodeResult> {
  let result: ServiceAreaValidationResponse;
  try {
    result = await backendApi.validateServiceArea({ latitude, longitude, serviceMethod });
  } catch {
    await simulateLatency(300);
    return {
      postcode: '',
      serviceable: false,
      reason: 'Could not validate this location right now.',
      inputType: 'location',
      matchedBy: 'browser_location',
    };
  }
  return {
    postcode: result.postcode,
    serviceable: result.serviceAvailable,
    province: result.province,
    provinceCode: result.provinceCode,
    hubCode: result.hubCode,
    supportedMethods: result.supportedMethods,
    reason: result.reason,
    inputType: result.inputType,
    matchedBy: result.matchedBy,
  };
}

const PARTS_AVAILABILITY_LABELS: Record<string, RepairEstimate['partsAvailability']> = {
  in_stock: 'In Stock',
  limited_stock: 'Limited Stock',
  order_required: 'Order on Request',
  unknown: 'Unknown',
};

function estimateTimeLabel(estimate: BackendEstimate, serviceMethod: BookingData['serviceMethod']) {
  if (estimate.timeEstimate) return estimate.timeEstimate;
  if (estimate.manualAssessmentRequired) return 'Manual assessment';
  if (serviceMethod === 'post') return '3-5 Business Days (Mail-in)';
  const minutes = estimate.estimatedMinutes || 0;
  if (minutes < 60) return `${minutes} Mins`;
  return `${Math.ceil(minutes / 60 * 2) / 2} Hours`;
}

export function normalizeAuthoritativeEstimate(
  estimate: BackendEstimate,
  serviceMethod: BookingData['serviceMethod'],
): RepairEstimate {
  return {
    minPrice: Number(estimate.minPrice || 0),
    maxPrice: Number(estimate.maxPrice || 0),
    currency: estimate.currency || 'TRY',
    timeEstimate: estimateTimeLabel(estimate, serviceMethod),
    estimatedMinutes: Number(estimate.estimatedMinutes || 0),
    partsAvailability: PARTS_AVAILABILITY_LABELS[estimate.partsAvailability || 'unknown'] || 'Unknown',
    assumptions: estimate.assumptions || [],
    warnings: estimate.warnings || [],
    version: estimate.version,
    validUntil: estimate.validUntil ?? null,
    manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
  };
}

export async function getAuthoritativeEstimate(
  data: Pick<BookingData, 'deviceId' | 'brand' | 'model' | 'customModel' | 'deviceType' | 'issueIds' | 'serviceMethod'>,
): Promise<RepairEstimate> {
  const result = await backendApi.getEstimate({
    deviceId: data.deviceId || undefined,
    brand: data.brand,
    model: data.brand === 'Other' ? data.customModel.trim() : data.model,
    category: data.deviceType,
    issueIds: data.issueIds,
    serviceMethod: data.serviceMethod,
  });
  return normalizeAuthoritativeEstimate(result.estimate, data.serviceMethod);
}

export async function submitBooking(
  data: BookingData,
  idempotencyKey: string,
): Promise<BookingConfirmation> {
  const result = await backendApi.createBooking({
    customer: { name: data.customerName, phone: data.customerPhone, email: data.customerEmail },
    deviceId: data.deviceId || undefined,
    brand: data.brand,
    model: data.brand === 'Other' ? data.customModel || 'Unlisted' : data.model,
    category: data.deviceType === 'smartphone' ? 'smartphone' : data.deviceType,
    issueIds: data.issueIds,
    serviceMethod: data.serviceMethod,
    postcode: data.postcode,
    appointment: data.appointmentDate
      ? { date: data.appointmentDate, slot: data.appointmentTimeSlot }
      : null,
    description: data.customDescription,
    voiceSummary: data.hasVoiceNote ? { attached: true } : null,
  }, { idempotencyKey });
  return {
    reference: result.booking.reference,
    estimate: normalizeAuthoritativeEstimate(result.booking.estimate, data.serviceMethod),
    submittedAt: result.booking.createdAt,
  };
}
