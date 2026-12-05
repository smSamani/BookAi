/** Typed HTTP client for the Core API. Runtime response schemas live in shared/. */

import { z } from 'zod';
import { aiOperationsOverviewSchema, aiAutomationActionSchema, aiAutomationResultSchema, aiRouteLabRequestSchema, aiRouteLabResultSchema, type AiRouteLabScenario, type AiAutomationAction, aiFailureReviewActionSchema, aiFailureReviewResultSchema, type AiFailureReviewAction, aiBookingReviewActionSchema, aiBookingReviewResultSchema, type AiBookingReviewAction, aiHumanReplyActionSchema, aiHumanReplyResultSchema, aiHumanMessageViewSchema, type AiHumanReplyAction } from '../../shared/contracts/aiOperations.js';
import {
  adminOverviewResponseSchema,
  adminSettingsResponseSchema,
  bookingResponseSchema,
  deviceCatalogResponseSchema,
  errorEnvelopeSchema,
  estimateSchema,
  estimateResponseSchema,
  escalationQueueResponseSchema,
  healthStatusSchema,
  idempotencyKeySchema,
  publicBookingSchema,
  publicRepairIssueSchema,
  repairChatResponseSchema,
  repairIssueListResponseSchema,
  serviceAreaSchema,
  staffBookingListResponseSchema,
  staffBookingResponseSchema,
  staffDeviceSettingSchema,
  staffLoginRequestSchema,
  staffLoginResponseSchema,
  staffLogoutResponseSchema,
  staffRoleAssignmentRequestSchema,
  staffRoleListResponseSchema,
  staffUserCreateRequestSchema,
  staffUserListResponseSchema,
  staffUserResponseSchema,
  staffUserUpdateRequestSchema,
  statusHistoryEntrySchema,
  repairMessageSchema,
  trackingResponseSchema,
  voiceSummarySchema,
} from '../../shared/contracts/index.js';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:8787/api';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  code?: string;
  requestId?: string;
  retryAfterSeconds?: number;
  constructor(status: number, message: string, details?: unknown, code?: string, requestId?: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type BookingSubmissionFailureKind = 'unavailable' | 'validation' | 'invalid_response' | 'uncertain';

export class BookingSubmissionError extends Error {
  kind: BookingSubmissionFailureKind;

  constructor(kind: BookingSubmissionFailureKind) {
    super('Booking submission failed.');
    this.name = 'BookingSubmissionError';
    this.kind = kind;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const usesStaffCookies = (path: string) =>
  path.startsWith('/staff/') || path.startsWith('/admin/') || path.startsWith('/technician/');

async function request<T>(path: string, schema: z.ZodType<T> | undefined, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: usesStaffCookies(path) ? 'include' : 'omit',
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Is the backend running?');
  }

  const text = await res.text();
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(502, 'The server returned an invalid response.', undefined, 'invalid_response');
    }
  }
  if (!res.ok) {
    if (res.status === 401 && path !== '/staff/auth/login' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bookai:staff-unauthorized'));
    }
    const parsedError = errorEnvelopeSchema.safeParse(body);
    if (!parsedError.success) {
      throw new ApiError(502, 'The server returned an invalid error response.', undefined, 'invalid_response');
    }
    const errorBody = parsedError.data;
    throw new ApiError(
      res.status,
      errorBody.error.message,
      errorBody.error.fieldErrors || errorBody.error.details,
      errorBody.error.code,
      errorBody.requestId,
      Math.min(3_600, Math.max(0, Number(res.headers.get('Retry-After') || 0))) || undefined,
    );
  }
  if (!schema) return body as T;
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(502, 'The server returned an invalid response.', parsed.error.flatten(), 'invalid_response');
  }
  return parsed.data;
}

// ---- Types derived from the shared runtime contracts ----
export type BackendEstimate = z.infer<typeof estimateSchema>;
export type RepairIssueTranslation = z.infer<typeof publicRepairIssueSchema>['translations']['en'];
export type BackendRepairIssue = z.infer<typeof publicRepairIssueSchema>;

export const repairIssueText = (
  issue: Pick<BackendRepairIssue, 'label' | 'name' | 'description'> & { translations: Record<string, RepairIssueTranslation> },
  language: string,
) => {
  const translation = issue.translations?.[language] || issue.translations?.en;
  return {
    name: translation?.name || issue.label || issue.name,
    description: translation?.description || issue.description,
  };
};

export type StatusHistoryEntry = z.infer<typeof statusHistoryEntrySchema>;
export type RepairMessage = z.infer<typeof repairMessageSchema>;
export type PublicBooking = z.infer<typeof publicBookingSchema>;
export type StaffBooking = z.infer<typeof staffBookingResponseSchema>['booking'];
export type BackendBooking = Omit<PublicBooking, 'status'> & {
  status: string;
  customer?: StaffBooking['customer'];
  intake?: StaffBooking['intake'];
};
export type CreateBookingResponse = z.infer<typeof bookingResponseSchema>;

export function isValidBookingResponse(value: unknown): value is CreateBookingResponse {
  if (!isRecord(value) || 'error' in value) return false;
  return bookingResponseSchema.safeParse(value).success;
}

export type VoiceSummary = z.infer<typeof voiceSummarySchema>;
export type AdminOverviewResponse = z.infer<typeof adminOverviewResponseSchema>;
export type AdminSettingsResponse = z.infer<typeof adminSettingsResponseSchema>;
export type AdminAiSettings = AdminSettingsResponse['ai'];
export type ServiceAreaSetting = AdminSettingsResponse['coverage']['areas'][number];
export type ServiceAreaValidationResponse = z.infer<typeof serviceAreaSchema>;
export type RepairIssueSetting = AdminSettingsResponse['pricing']['repairIssues'][number];
export type DeviceCatalogItem = z.infer<typeof staffDeviceSettingSchema>;
export type CatalogMetadata = z.infer<typeof deviceCatalogResponseSchema>['metadata'];
export type DeviceCatalogResponse = z.infer<typeof deviceCatalogResponseSchema>;
export type DevicePricingSetting = AdminSettingsResponse['pricing']['devicePricing'][number];
export type StaffPrincipal = z.infer<typeof staffLoginResponseSchema>['staff'];
export type StaffUser = z.infer<typeof staffUserResponseSchema>['user'];
export type StaffRole = z.infer<typeof staffRoleListResponseSchema>['items'][number];

// ---- Endpoints ----
export const api = {
  health: () => request('/health', healthStatusSchema),

  summarizeVoice: (payload: { audioBase64?: string; mimeType?: string; transcript?: string; language?: string }) =>
    request('/voice/summarize', voiceSummarySchema, { method: 'POST', body: JSON.stringify(payload) }),

  createBooking: async (payload: unknown, options: { idempotencyKey?: string } = {}): Promise<CreateBookingResponse> => {
    const parsedIdempotencyKey = idempotencyKeySchema.safeParse(options.idempotencyKey);
    if (!parsedIdempotencyKey.success) throw new BookingSubmissionError('validation');
    let response: unknown;
    try {
      response = await request('/bookings', undefined, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { 'Idempotency-Key': parsedIdempotencyKey.data },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'invalid_response') {
        throw new BookingSubmissionError('invalid_response');
      }
      if (error instanceof ApiError && error.status === 429) {
        throw new BookingSubmissionError('unavailable');
      }
      if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) {
        throw new BookingSubmissionError('uncertain');
      }
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        throw new BookingSubmissionError('validation');
      }
      throw new BookingSubmissionError('unavailable');
    }

    if (!isValidBookingResponse(response)) {
      throw new BookingSubmissionError('invalid_response');
    }
    return response;
  },

  getEstimate: (payload: {
    deviceId?: string;
    brand?: string;
    model?: string;
    category?: string;
    issueIds: string[];
    serviceMethod: string;
  }) =>
    request('/estimates', estimateResponseSchema, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRepairIssues: (deviceCategory?: string) => {
    const qs = deviceCategory ? `?deviceCategory=${encodeURIComponent(deviceCategory)}` : '';
    return request(`/repair-issues${qs}`, repairIssueListResponseSchema);
  },

  validateServiceArea: (payload: {
    query?: string;
    postcode?: string;
    latitude?: number;
    longitude?: number;
    serviceMethod: string;
  }) =>
    request('/service-areas/validate', serviceAreaSchema, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBookingStatus: (reference: string) =>
    request(`/bookings/${encodeURIComponent(reference)}/status`, trackingResponseSchema),

  staffLogin: (payload: { email: string; password: string }) => {
    const parsed = staffLoginRequestSchema.safeParse(payload);
    if (!parsed.success) throw new ApiError(400, 'Enter a valid staff email and password.', parsed.error.flatten(), 'invalid_request');
    return request('/staff/auth/login', staffLoginResponseSchema, { method: 'POST', body: JSON.stringify(parsed.data) });
  },

  staffMe: () => request('/staff/auth/me', staffLoginResponseSchema),

  aiOperations: () => request('/staff/ai/overview', aiOperationsOverviewSchema),

  reviewAiFailure: (command: AiFailureReviewAction) => request('/staff/ai/failures/review', aiFailureReviewResultSchema,
    {method:'POST',body:JSON.stringify(aiFailureReviewActionSchema.parse(command))}),

  runAiRouteLab: (scenario: AiRouteLabScenario) => request('/staff/ai/lab', aiRouteLabResultSchema,
    {method:'POST',body:JSON.stringify(aiRouteLabRequestSchema.parse({scenario}))}),

  aiEscalations: (cursor?: string) => request('/staff/ai/escalations?limit=25' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), escalationQueueResponseSchema),

  aiHumanMessages: (conversationId:string) => request(`/staff/ai/conversations/${encodeURIComponent(conversationId)}/human-messages`,aiHumanMessageViewSchema),
  replyAiHuman: (conversationId:string,command:AiHumanReplyAction) => request(`/staff/ai/conversations/${encodeURIComponent(conversationId)}/human-messages`,aiHumanReplyResultSchema,{method:'POST',body:JSON.stringify(aiHumanReplyActionSchema.parse(command))}),
  resolveAiBookingReview: (conversationId:string,command:AiBookingReviewAction) => request(`/staff/ai/conversations/${encodeURIComponent(conversationId)}/booking-review`,aiBookingReviewResultSchema,{method:'POST',body:JSON.stringify(aiBookingReviewActionSchema.parse(command))}),
  changeAiAutomation: (conversationId: string, command: AiAutomationAction) => {
    const payload = aiAutomationActionSchema.parse(command);
    return request(`/staff/ai/conversations/${encodeURIComponent(conversationId)}/automation`, aiAutomationResultSchema,
      {method: 'POST', body: JSON.stringify(payload)});
  },

  staffLogout: () => request('/staff/auth/logout', staffLogoutResponseSchema, { method: 'POST' }),

  listStaffUsers: () => request('/staff/users', staffUserListResponseSchema),

  createStaffUser: (payload: { email: string; displayName: string; password: string; roleIds: string[] }) => {
    const parsed = staffUserCreateRequestSchema.safeParse(payload);
    if (!parsed.success) throw new ApiError(400, 'Staff user details are invalid.', parsed.error.flatten(), 'invalid_request');
    return request('/staff/users', staffUserResponseSchema, { method: 'POST', body: JSON.stringify(parsed.data) });
  },

  updateStaffUser: (id: string, payload: { email?: string; displayName?: string }) => {
    const parsed = staffUserUpdateRequestSchema.safeParse(payload);
    if (!parsed.success) throw new ApiError(400, 'Staff user details are invalid.', parsed.error.flatten(), 'invalid_request');
    return request(`/staff/users/${encodeURIComponent(id)}`, staffUserResponseSchema, { method: 'PATCH', body: JSON.stringify(parsed.data) });
  },

  listStaffRoles: () => request('/staff/roles', staffRoleListResponseSchema),

  assignStaffRole: (id: string, roleId: string) => {
    const parsed = staffRoleAssignmentRequestSchema.safeParse({ roleId });
    if (!parsed.success) throw new ApiError(400, 'Unknown staff role.', undefined, 'role_not_found');
    return request(`/staff/users/${encodeURIComponent(id)}/roles`, staffUserResponseSchema, { method: 'POST', body: JSON.stringify(parsed.data) });
  },

  removeStaffRole: (id: string, roleId: string) =>
    request(`/staff/users/${encodeURIComponent(id)}/roles/${encodeURIComponent(roleId)}`, staffUserResponseSchema, { method: 'DELETE' }),

  listStaffBookings: (filters: Record<string, string> = {}) => {
    const qs = new URLSearchParams(filters).toString();
    return request(`/technician/bookings${qs ? `?${qs}` : ''}`, staffBookingListResponseSchema);
  },

  updateStatus: (reference: string, payload: { status: string; note?: string; actor?: string }) =>
    request(`/technician/bookings/${encodeURIComponent(reference)}/status`, staffBookingResponseSchema, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addCustomerMessage: (reference: string, payload: { body: string; author?: string }) =>
    request(`/bookings/${encodeURIComponent(reference)}/messages`, repairChatResponseSchema, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addStaffMessage: (
    reference: string,
    payload: { body: string; author?: string; role?: 'technician' | 'admin' },
  ) =>
    request(`/technician/bookings/${encodeURIComponent(reference)}/messages`, repairChatResponseSchema, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  assign: (reference: string, payload: { technician: string | null; actor?: string; note?: string }) =>
    request(`/technician/bookings/${encodeURIComponent(reference)}/assign`, staffBookingResponseSchema, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminOverview: () => request('/admin/overview', adminOverviewResponseSchema),

  adminSettings: () => request('/admin/settings', adminSettingsResponseSchema),

  updateAdminAi: (payload: Partial<{
    provider: 'gemini' | 'openai';
    geminiModel: string;
    openaiModel: string;
    geminiSecretReference: string;
    openaiSecretReference: string;
    clearGeminiSecretReference: boolean;
    clearOpenAiSecretReference: boolean;
  }>) =>
    request('/admin/settings/ai', adminSettingsResponseSchema, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateCoverage: (payload: { areas: ServiceAreaSetting[] }) =>
    request('/admin/settings/coverage', adminSettingsResponseSchema, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updatePricing: (payload: {
    repairIssues?: RepairIssueSetting[];
    customDevices?: DeviceCatalogItem[];
    devicePricing?: DevicePricingSetting[];
  }) =>
    request('/admin/settings/pricing', adminSettingsResponseSchema, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listDevices: (filters: Record<string, string> = {}) => {
    const qs = new URLSearchParams(filters).toString();
    return request(`/devices${qs ? `?${qs}` : ''}`, deviceCatalogResponseSchema);
  },
};

// ---- Status presentation (single source of truth for the 12 backend states) ----
export type StatusTone = 'neutral' | 'info' | 'primary' | 'warning' | 'success' | 'error';

export const BOOKING_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  submitted: { label: 'Pending review', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'info' },
  assigned: { label: 'Assigned', tone: 'info' },
  collected: { label: 'Collected', tone: 'info' },
  diagnosing: { label: 'Diagnosing', tone: 'info' },
  awaiting_parts: { label: 'Awaiting parts', tone: 'warning' },
  repairing: { label: 'In repair', tone: 'primary' },
  quality_check: { label: 'Quality check', tone: 'warning' },
  ready: { label: 'Ready', tone: 'success' },
  out_for_delivery: { label: 'Out for delivery', tone: 'primary' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Rejected / cancelled', tone: 'error' },
};

export const statusMeta = (status: string) =>
  BOOKING_STATUS_META[status] ?? { label: status, tone: 'neutral' as StatusTone };

// The forward workflow order technicians step through.
export const WORKFLOW_ORDER = [
  'submitted',
  'confirmed',
  'assigned',
  'collected',
  'diagnosing',
  'awaiting_parts',
  'repairing',
  'quality_check',
  'ready',
  'out_for_delivery',
  'completed',
];

// Collapse the append-only statusHistory into the canonical lifecycle. Moving a
// repair back and forth spams the raw log; this presents one row per real stage
// (first time it was reached), with done/current flags derived from the current
// status — the clean, customer-facing view of progress.
export interface CanonicalStage {
  status: string;
  label: string;
  tone: StatusTone;
  reachedAt: string | null;
  done: boolean;
  current: boolean;
}

export const canonicalTimeline = (
  history: StatusHistoryEntry[],
  currentStatus: string,
): CanonicalStage[] => {
  const firstAt: Record<string, string> = {};
  for (const h of history) if (!(h.status in firstAt)) firstAt[h.status] = h.at;
  const currentIdx = WORKFLOW_ORDER.indexOf(currentStatus);
  return WORKFLOW_ORDER.map((status, i) => {
    const meta = statusMeta(status);
    return {
      status,
      label: meta.label,
      tone: meta.tone,
      reachedAt: firstAt[status] ?? null,
      done: currentIdx !== -1 && i < currentIdx,
      current: i === currentIdx,
    };
  });
};

const SERVICE_LABELS: Record<string, string> = {
  pickup: 'Collection & delivery',
  technician: 'Technician visit',
  dropoff: 'Store drop-off',
  post: 'Postal repair',
};
export const serviceLabel = (m: string) => SERVICE_LABELS[m] ?? m;

// Human-readable device name. Some catalog models already include the brand
// (e.g. "Xiaomi 17 Ultra"), so avoid rendering "Xiaomi Xiaomi 17 Ultra".
export const deviceLabel = (brand?: string, model?: string) => {
  if (!model) return brand ?? '';
  if (!brand || brand === 'Other') return model;
  return model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
};

export const formatMoney = (amount: number, currency = 'USD') => {
  if (currency === 'USD') return `$${amount}`;
  if (currency === 'TRY') return `₺${amount.toLocaleString()}`;
  return `${amount.toLocaleString()} ${currency}`;
};
