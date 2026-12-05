import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createJsonRuntime } from "./createRuntime.js";
import { resolveHttpSecurityConfig, normalizeOrigin } from "./config/httpSecurity.js";
import { parseCookies, STAFF_SESSION_COOKIE, clearStaffSessionCookie, serializeStaffSessionCookie } from "./security/cookies.js";
import { StaffAuthError } from "./security/staffAuth.js";
import { ServiceAuthError, extractBearerServiceToken } from "./security/serviceAuth.js";
import { ForwardedHeaderError, getClientAddress, getRequestProtocol, validateRequestHost } from "./security/clientAddress.js";
import { InProcessRateLimiter, createRateLimitKey } from "./security/rateLimiter.js";
import { catalogConstraints } from "./services/catalogService.js";
import { publicBookingIssue } from "./services/repairIssueService.js";
import { fingerprintBookingRequest } from "./services/bookingFingerprint.js";
import { isRepositoryError } from "./repositories/repositoryErrors.js";
import { redactSensitive } from "./security/redaction.js";
import { WhatsAppIngressError } from "./services/whatsappIngressService.js";
import { TelegramAdminServiceError } from "./services/telegramAdminService.js";
import { TelegramAdapterError } from "./integrations/telegram/errors.js";
import { KnowledgeServiceError } from "./services/knowledgeService.js";
import { AgentToolCoreError } from "./services/agentToolCoreService.js";
import { runBookAiRouteLab } from "./services/bookAiRouteLab.js";
import { AiOperationsError } from "./services/aiOperationsService.js";
import { aiOperationsOverviewSchema, aiAutomationActionSchema, aiAutomationResultSchema, aiRouteLabRequestSchema, aiRouteLabResultSchema, aiFailureReviewActionSchema, aiFailureReviewResultSchema, aiBookingReviewActionSchema, aiBookingReviewResultSchema, aiHumanReplyActionSchema, aiHumanReplyResultSchema, aiHumanMessageViewSchema } from "../shared/contracts/aiOperations.js";
import { EscalationQueueInputError } from "./services/escalationQueueService.js";
import {
  adminOverviewResponseSchema,
  adminSettingsResponseSchema,
  bookingCreateRequestSchema,
  bookingResponseSchema,
  createErrorEnvelope,
  deviceCatalogResponseSchema,
  deviceResponseSchema,
  estimateRequestSchema,
  estimateResponseSchema,
  healthStatusSchema,
  idempotencyKeySchema,
  messageRequestSchema,
  projectPublicBooking,
  projectPublicDevice,
  projectStaffBooking,
  repairIssueListResponseSchema,
  repairChatResponseSchema,
  serviceAreaRequestSchema,
  serviceAreaSchema,
  staffBookingListResponseSchema,
  staffBookingResponseSchema,
  staffMessageRequestSchema,
  statusUpdateRequestSchema,
  assignmentRequestSchema,
  trackingResponseSchema,
  voiceInputSchema,
  voiceSummarySchema,
  staffLoginRequestSchema,
  staffLoginResponseSchema,
  staffLogoutResponseSchema,
  staffRoleAssignmentRequestSchema,
  staffRoleListResponseSchema,
  staffUserCreateRequestSchema,
  staffUserListResponseSchema,
  staffUserResponseSchema,
  staffUserUpdateRequestSchema,
  serviceCredentialCreateRequestSchema,
  serviceCredentialIssuedResponseSchema,
  serviceCredentialResponseSchema,
  serviceCredentialRevokeRequestSchema,
  serviceIdentityCreateRequestSchema,
  serviceIdentityListResponseSchema,
  serviceIdentityResponseSchema,
  serviceIdentityUpdateRequestSchema,
  serviceScopeAssignmentRequestSchema,
  emptyKnowledgeActionRequestSchema,
  knowledgeDraftVersionCreateRequestSchema,
  knowledgeDraftVersionUpdateRequestSchema,
  knowledgeEntryCreateRequestSchema,
  knowledgeEntryListResponseSchema,
  knowledgeEntryResponseSchema,
  knowledgeRejectRequestSchema,
  knowledgeVersionListResponseSchema,
  calculateEstimateRequestSchema,
  createBookingRequestSchema,
  listIssuesRequestSchema,
  publicStatusRequestSchema,
  searchDeviceRequestSchema,
  validateServiceAreaRequestSchema,
  escalationQueueResponseSchema,
  safeParseEscalationQueueSearchParams,
} from "../shared/contracts/index.js";

const allowedStatuses = new Set([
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

// Statuses that count as "closed" for metrics.
const closedStatuses = new Set(["completed", "cancelled"]);

function mergeVary(existing, value) {
  const values = new Set(String(existing || "").split(",").map((entry) => entry.trim()).filter(Boolean));
  values.add(value);
  return [...values].join(", ");
}

function isSensitivePath(path = "") {
  return path.startsWith("/api/staff/")
    || path.startsWith("/api/admin/")
    || path.startsWith("/api/technician/")
    || path.startsWith("/api/internal/agent-tools/")
    || path === "/api/integrations/whatsapp/waha/webhook"
    || path === "/api/integrations/telegram/admin/webhook"
    || path === "/api/integrations/telegram/customer/webhook";
}

function securityHeaders(res, statusCode) {
  const config = res.httpSecurity || {};
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(self), geolocation=(self), payment=(), usb=()",
    "Content-Security-Policy": config.contentSecurityPolicy || "default-src 'self'; object-src 'none'; frame-ancestors 'none'",
  };
  if (config.productionLike) headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups";
  if (res.requestOrigin) headers.Vary = mergeVary(headers.Vary, "Origin");
  if (res.corsOrigin) {
    headers["Access-Control-Allow-Origin"] = res.corsOrigin;
    headers["Access-Control-Expose-Headers"] = "Idempotency-Replayed, Retry-After";
  }
  if (res.corsCredentials) headers["Access-Control-Allow-Credentials"] = "true";
  if (res.isPreflight) {
    headers["Access-Control-Allow-Methods"] = config.allowedMethods?.filter((method) => method !== "OPTIONS").join(",") || "GET,POST,PATCH,DELETE";
    headers["Access-Control-Allow-Headers"] = config.allowedHeaders?.join(",") || "Content-Type,Authorization,Idempotency-Key,X-Request-ID,X-CSRF-Token";
    headers["Access-Control-Max-Age"] = String(config.preflightMaxAgeSeconds ?? 600);
  }
  if (res.enableHsts && res.isHttps) {
    headers["Strict-Transport-Security"] = `max-age=${config.hstsMaxAge}${config.hstsIncludeSubDomains ? "; includeSubDomains" : ""}`;
  }
  if (res.noStore || statusCode >= 400 || isSensitivePath(res.requestPath)) {
    headers["Cache-Control"] = "no-store";
    headers.Pragma = "no-cache";
  }
  res.removeHeader?.("Server");
  return headers;
}

function sendJson(res, statusCode, body, extraHeaders = {}) {
  const payload = statusCode === 204 ? "" : JSON.stringify(body);
  const headers = {
    ...securityHeaders(res, statusCode),
    "Content-Length": Buffer.byteLength(payload),
    ...extraHeaders,
  };
  if (headers.Vary && res.requestOrigin) headers.Vary = mergeVary(headers.Vary, "Origin");
  res.writeHead(statusCode, headers);
  res.end(payload);
}

function notFound(res) {
  sendError(res, 404, {
    code: "not_found",
    category: "not_found",
    message: "Route not found.",
  });
}

function badRequest(res, message, details, code = "bad_request") {
  const fieldErrors = Array.isArray(details)
    ? details.map((detail, index) => ({
        field: `request.${index}`,
        code: "INVALID_FIELD",
        message: String(detail),
      }))
    : undefined;
  const safeDetails = details && typeof details === "object" && !Array.isArray(details)
    ? Object.fromEntries(Object.entries(details).filter(([key]) => ["deviceId", "status"].includes(key)))
    : undefined;
  sendError(res, 400, {
    code,
    category: "validation",
    message,
    messageKey: "error.validation_failed",
    fieldErrors,
    details: Object.keys(safeDetails || {}).length ? safeDetails : undefined,
  });
}

function sendError(res, statusCode, error, extraHeaders = {}) {
  const safeError = redactSensitive({ ...error, requestId: res.requestId || randomUUID() });
  res.noStore = true;
  sendJson(res, statusCode, createErrorEnvelope(safeError), extraHeaders);
}

function validationMessages(result) {
  return result.error.issues.map((issue) => {
    const field = issue.path.length ? issue.path.join(".") : "request";
    return `${field}: ${issue.message}`;
  });
}

function getHttpSecurityConfig(runtime) {
  if (runtime.config?.httpSecurity) return runtime.config.httpSecurity;
  return resolveHttpSecurityConfig({
    env: {
      NODE_ENV: runtime.config?.productionLike ? "production" : "test",
      CORS_ORIGIN: runtime.config?.corsOrigin,
    },
    productionLike: Boolean(runtime.config?.productionLike),
    isTest: !runtime.config?.productionLike,
  });
}

function requestOriginAllowed(req, runtime) {
  const config = getHttpSecurityConfig(runtime);
  const rawOrigin = String(req.headers?.origin || "").trim();
  if (!rawOrigin) return false;
  try {
    const origin = normalizeOrigin(rawOrigin);
    return config.allowedOriginSet?.has(origin) || (config.wildcardNonCredentialed && !String(req.url || "").startsWith("/api/staff/"));
  } catch {
    return false;
  }
}

function requireStaffOrigin(req, res, runtime) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  const config = getHttpSecurityConfig(runtime);
  const origin = req.security?.origin || String(req.headers?.origin || "").trim();
  const hasSessionCookie = Boolean(parseCookies(req.headers?.cookie || "")[STAFF_SESSION_COOKIE]);
  if (origin && requestOriginAllowed(req, runtime)) return true;
  if (!origin && req.security?.refererOrigin && config.allowRefererCsrfFallback && config.credentialedOriginSet?.has(req.security.refererOrigin)) return true;
  if (!origin && config.productionLike && req.requestPath === "/api/staff/auth/login") {
    sendError(res, 403, {
      code: "csrf_origin_invalid",
      category: "authorization",
      message: "The request origin is required for staff login in this environment.",
    });
    return false;
  }
  if (!origin && !hasSessionCookie) return true;
  if (!origin && !config.enforceOriginlessStaffMutations) return true;
  sendError(res, 403, {
    code: "csrf_origin_invalid",
    category: "authorization",
    message: "The request origin is required for this browser-authenticated request.",
  });
  return false;
}

async function requireStaffAuthentication(req, res, runtime) {
  if (runtime.driver === "json") {
    sendError(res, 503, {
      code: "staff_authentication_unavailable",
      category: "dependency",
      message: "Staff authentication requires PostgreSQL runtime mode.",
      retryable: true,
    });
    return false;
  }
  if (req.staffPrincipal) return true;
  const token = parseCookies(req.headers.cookie || "")[STAFF_SESSION_COOKIE];
  if (!token) {
    sendError(res, 401, {
      code: "authentication_required",
      category: "authentication",
      message: "Staff authentication is required.",
    });
    return false;
  }
  const authenticated = await runtime.services.staffAuth.authenticateToken(token);
  if (!authenticated) {
    sendError(res, 401, {
      code: "session_expired",
      category: "authentication",
      message: "Staff authentication is required.",
    });
    return false;
  }
  req.staffPrincipal = authenticated.principal;
  req.staffSession = authenticated.session;
  req.staffSessionToken = token;
  return true;
}

async function requireStaffPermission(req, res, runtime, permission) {
  if (!requireStaffOrigin(req, res, runtime)) return false;
  if (!(await requireStaffAuthentication(req, res, runtime))) return false;
  if (runtime.services.staffAuth.hasPermission(req.staffPrincipal, permission)) return true;
  sendError(res, 403, {
    code: "permission_denied",
    category: "authorization",
    message: "You do not have permission to perform this action.",
  });
  return false;
}

async function requireAnyStaffPermission(req, res, runtime, permissions) {
  if (!requireStaffOrigin(req, res, runtime)) return false;
  if (!(await requireStaffAuthentication(req, res, runtime))) return false;
  if (runtime.services.staffAuth.hasAnyPermission(req.staffPrincipal, permissions)) return true;
  sendError(res, 403, {
    code: "permission_denied",
    category: "authorization",
    message: "You do not have permission to perform this action.",
  });
  return false;
}

function consumeRateLimit(req, res, category, parts = [], ruleOverride) {
  const config = req.httpSecurity;
  const limiter = req.rateLimiter;
  if (!config || !limiter || config.rateLimitMode === "disabled") return true;
  const rule = ruleOverride || config.rateLimits?.[category];
  if (!rule) return true;
  const key = createRateLimitKey(category, [req.clientAddress || "unknown", ...parts]);
  const result = limiter.consume(key, rule);
  if (result.allowed) return true;
  sendError(res, 429, {
    code: "rate_limit_exceeded",
    category: "rate_limit",
    message: "Too many requests. Please try again later.",
    retryable: true,
  }, { "Retry-After": String(result.retryAfterSeconds) });
  return false;
}

async function requireServiceAuthentication(req, res, runtime) {
  if (runtime.driver === "json") {
    sendError(res, 503, {
      code: "service_authentication_unavailable",
      category: "dependency",
      message: "Service authentication requires PostgreSQL runtime mode.",
      retryable: true,
    });
    return false;
  }
  if (req.servicePrincipal) return true;
  let token;
  try {
    token = extractBearerServiceToken(req);
  } catch (error) {
    if (!consumeRateLimit(req, res, "serviceAuthFailures")) return false;
    const authError = error instanceof ServiceAuthError
      ? error
      : new ServiceAuthError("invalid_service_credentials", "The service credential is invalid.");
    sendError(res, authError.status, {
      code: authError.code,
      category: authError.category,
      message: authError.message,
      retryable: authError.retryable,
    });
    return false;
  }
  if (!token) {
    if (!consumeRateLimit(req, res, "serviceAuthFailures")) return false;
    sendError(res, 401, {
      code: "service_authentication_required",
      category: "authentication",
      message: "Service authentication is required.",
    });
    return false;
  }
  const authenticated = await runtime.services.serviceAuth.authenticateToken(token);
  if (!authenticated) {
    if (!consumeRateLimit(req, res, "serviceAuthFailures")) return false;
    sendError(res, 401, {
      code: "invalid_service_credentials",
      category: "authentication",
      message: "The service credential is invalid or unavailable.",
    });
    return false;
  }
  req.servicePrincipal = authenticated.principal;
  req.serviceIdentity = authenticated.identity;
  req.serviceCredential = authenticated.credential;
  if (!req.serviceIdentityRateLimitApplied && !consumeRateLimit(req, res, "serviceIdentity", [authenticated.identity?.id || authenticated.principal?.id || "unknown"])) return false;
  req.serviceIdentityRateLimitApplied = true;
  return true;
}

async function requireServiceScope(req, res, runtime, scopeId) {
  if (!(await requireServiceAuthentication(req, res, runtime))) return false;
  if (runtime.services.serviceAuth.hasScope(req.servicePrincipal, scopeId)) return true;
  sendError(res, 403, {
    code: "service_scope_denied",
    category: "authorization",
    message: "The service credential does not have the required scope.",
  });
  return false;
}

async function requireAnyServiceScope(req, res, runtime, scopeIds) {
  if (!(await requireServiceAuthentication(req, res, runtime))) return false;
  if (runtime.services.serviceAuth.hasAnyScope(req.servicePrincipal, scopeIds)) return true;
  sendError(res, 403, {
    code: "service_scope_denied",
    category: "authorization",
    message: "The service credential does not have a required scope.",
  });
  return false;
}

class PayloadTooLarge extends Error {
  constructor(message = "Request body is too large.") {
    super(message);
    this.name = "PayloadTooLarge";
    this.code = "request_body_too_large";
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  const limit = Number(req.bodyLimit || 15 * 1024 * 1024);
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new PayloadTooLarge("Request body exceeds the permitted limit.");
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

class RequestBodyAborted extends Error {
  constructor() {
    super("The request body was interrupted.");
    this.name = "RequestBodyAborted";
    this.code = "request_body_aborted";
  }
}

async function readRawBody(req) {
  if (req.rawBodyRead) throw new HttpSecurityRequestError("request_body_already_read", "The request body has already been consumed.");
  req.rawBodyRead = true;
  if (req.aborted || req.destroyed) throw new RequestBodyAborted();
  const chunks = [];
  let size = 0;
  const limit = Number(req.bodyLimit || 256 * 1024);
  try {
    for await (const chunk of req) {
      if (req.aborted) throw new RequestBodyAborted();
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > limit) throw new PayloadTooLarge("Request body exceeds the permitted limit.");
      chunks.push(buffer);
    }
  } catch (error) {
    if (error instanceof PayloadTooLarge || error instanceof RequestBodyAborted) throw error;
    if (req.aborted || req.destroyed || error?.code === "ECONNRESET") throw new RequestBodyAborted();
    throw error;
  }
  if (req.aborted) throw new RequestBodyAborted();
  return Buffer.concat(chunks);
}

function publicBooking(booking) {
  return projectPublicBooking(booking);
}

function technicianBooking(booking) {
  return projectStaffBooking(booking);
}

const allowedDeviceCategories = new Set(["smartphone", "tablet", "smartwatch"]);
const allowedServiceMethods = new Set(["pickup", "technician", "dropoff", "post"]);
const MAX_CUSTOM_ISSUE_TEXT_LENGTH = 1000;

function normalizeDeviceValue(value) {
  return String(value || "").trim().toLowerCase();
}

function safeDeviceSlug(value) {
  return normalizeDeviceValue(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
}

function validateDeviceInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return ["Request body must be an object"];
  const errors = [];
  const textFields = ["brand", "model"];
  for (const field of textFields) {
    if (payload[field] !== undefined && (typeof payload[field] !== "string" || payload[field].trim().length > catalogConstraints.maxCustomDeviceModelLength)) {
      errors.push(`${field} must be a text value of at most ${catalogConstraints.maxCustomDeviceModelLength} characters`);
    }
  }
  if (payload.deviceId !== undefined && (typeof payload.deviceId !== "string" || payload.deviceId.trim().length === 0)) {
    errors.push("deviceId must be a non-empty catalog identifier");
  }
  if (payload.category !== undefined && (typeof payload.category !== "string" || !allowedDeviceCategories.has(payload.category))) {
    errors.push("category must be smartphone, tablet, or smartwatch");
  }
  return errors;
}

async function selectDevice(payload, catalog) {
  if (payload.deviceId) {
    const device = await catalog.resolveDevice({ deviceId: payload.deviceId });
    if (!device) return { error: "Unknown catalog device identifier." };
    if (payload.brand && normalizeDeviceValue(payload.brand) !== normalizeDeviceValue(device.brand)) {
      return { error: "Catalog device brand does not match deviceId." };
    }
    if (payload.model && normalizeDeviceValue(payload.model) !== normalizeDeviceValue(device.model)) {
      return { error: "Catalog device model does not match deviceId." };
    }
    if (payload.category && payload.category !== device.category) {
      return { error: "Catalog device category does not match deviceId." };
    }
    return { device };
  }

  const knownDevice = await catalog.resolveDevice({ brand: payload.brand, model: payload.model });
  if (knownDevice && payload.category && payload.category !== knownDevice.category) {
    return { error: "Catalog device category does not match brand and model." };
  }
  return { device: knownDevice || syntheticDevice(payload) };
}

async function validateRepairSelection(payload, device, repairIssues) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return errors;
  const hasIssueIds = Array.isArray(payload.issueIds) && payload.issueIds.length > 0;
  const hasLegacyIssueNames = !hasIssueIds && Array.isArray(payload.issueNames) && payload.issueNames.length > 0;
  if (!hasIssueIds && !hasLegacyIssueNames) {
    errors.push("issueIds must contain at least one repair issue");
  }
  const selection = await repairIssues.resolveRepairSelection(payload, { deviceCategory: device?.category });
  if (selection.invalid.length > 0) {
    errors.push(`Unknown repair issue ids: ${selection.invalid.join(", ")}`);
  }
  if (selection.inactive.length > 0) {
    errors.push(`Inactive repair issue ids cannot be selected: ${selection.inactive.join(", ")}`);
  }
  if (selection.notApplicable.length > 0) {
    errors.push(`Repair issues are not supported for this device category: ${selection.notApplicable.join(", ")}`);
  }
  if (!allowedServiceMethods.has(payload.serviceMethod)) {
    errors.push("serviceMethod must be pickup, technician, dropoff, or post");
  }
  return { errors, ...selection };
}

async function validateBookingPayload(payload, device, repairIssues) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return ["Request body must be an object"];
  errors.push(...validateDeviceInput(payload));
  if (!payload.customer?.name) errors.push("customer.name is required");
  if (!payload.customer?.phone) errors.push("customer.phone is required");
  if (!payload.deviceId && !(payload.brand && payload.model)) errors.push("deviceId or brand/model is required");
  if (payload.description !== undefined && (
    typeof payload.description !== "string" || payload.description.length > MAX_CUSTOM_ISSUE_TEXT_LENGTH
  )) {
    errors.push(`description must be a text value of at most ${MAX_CUSTOM_ISSUE_TEXT_LENGTH} characters`);
  }
  errors.push(...(await validateRepairSelection(payload, device, repairIssues)).errors);
  return errors;
}

// Build a minimal device record when the requested device is outside the
// curated catalog. It is explicitly marked custom and is never presented as a
// reusable catalog entry or assigned a known catalog identifier.
function syntheticDevice(payload) {
  if (!payload.brand || !payload.model) return undefined;
  const brand = payload.brand.trim();
  const model = payload.model.trim();
  return {
    id: `adhoc:${safeDeviceSlug(brand)}-${safeDeviceSlug(model)}`,
    brand,
    model,
    series: brand,
    category: payload.category || "smartphone",
    releaseYear: new Date().getFullYear(),
    repairTier: "standard",
    partsProfile: "stocked",
    turkeyMarketStatus: "uncatalogued",
    aliases: [],
    custom: true,
  };
}

async function route(req, res, runtime) {
  const url = new URL(req.url, `${req.protocol || "http"}://${req.validatedHost || req.headers.host || "localhost"}`);
  const path = url.pathname;

  if (path === "/api/integrations/whatsapp/waha/webhook") {
    const contentType = headerValue(req, "content-type").trim().toLowerCase();
    if (!/^application\/json(?:\s*;|$)/.test(contentType)) {
      throw new HttpSecurityRequestError(
        "unsupported_media_type",
        "The WhatsApp webhook requires application/json.",
        { status: 415, category: "validation" },
      );
    }
    const rawBody = await readRawBody(req);
    const result = await runtime.services.whatsappIngress.handle({
      rawBody,
      request: req,
      requestId: res.requestId,
    });
    return sendJson(res, result.statusCode, result.body);
  }

  if (path === "/api/integrations/telegram/customer/webhook") {
    const contentType = headerValue(req, "content-type").trim().toLowerCase();
    if (!/^application\/json(?:\s*;|$)/.test(contentType)) {
      throw new HttpSecurityRequestError("unsupported_media_type", "The Telegram customer webhook requires application/json.", { status: 415, category: "validation" });
    }
    const rawBody = await readRawBody(req);
    const result = await runtime.services.telegramCustomerIngress.handle({ rawBody, request: req });
    return sendJson(res, result.statusCode, result.body);
  }

  if (path === "/api/integrations/telegram/admin/webhook") {
    const contentType = headerValue(req, "content-type").trim().toLowerCase();
    if (!/^application\/json(?:\s*;|$)/.test(contentType)) {
      throw new HttpSecurityRequestError(
        "unsupported_media_type",
        "The Telegram webhook requires application/json.",
        { status: 415, category: "validation" },
      );
    }
    const payload = await readJson(req);
    const result = await runtime.services.telegramAdmin.handleWebhook({
      payload,
      request: req,
      requestId: res.requestId,
    });
    return sendJson(res, result.statusCode, result.body);
  }

  const agentToolRoutes = {
    "/api/internal/agent-tools/search-device": {
      scope: "catalog.read",
      schema: searchDeviceRequestSchema,
      call: "searchDevice",
    },
    "/api/internal/agent-tools/list-issues": {
      scope: "repair_issue.read",
      schema: listIssuesRequestSchema,
      call: "listIssues",
    },
    "/api/internal/agent-tools/calculate-estimate": {
      scope: "estimate.create",
      schema: calculateEstimateRequestSchema,
      call: "calculateEstimate",
    },
    "/api/internal/agent-tools/validate-service-area": {
      scope: "catalog.read",
      schema: validateServiceAreaRequestSchema,
      call: "validateServiceArea",
    },
    "/api/internal/agent-tools/create-booking": {
      scope: "booking.create",
      schema: createBookingRequestSchema,
      call: "createBooking",
    },
    "/api/internal/agent-tools/public-status": {
      scope: "booking.status.read",
      schema: publicStatusRequestSchema,
      call: "getPublicStatus",
    },
  };
  if (path.startsWith("/api/internal/agent-tools/")) {
    const definition = agentToolRoutes[path];
    if (!definition) return notFound(res);
    if (!(await requireServiceScope(req, res, runtime, definition.scope))) return;
    const parsedPayload = definition.schema.safeParse(await readJson(req));
    if (!parsedPayload.success) {
      return badRequest(res, "Agent tool payload failed strict validation.", validationMessages(parsedPayload), "agent_tool_input_invalid");
    }
    const confirmedOperation = headerValue(req, "x-ifixnow-agent-confirmed") === "trusted";
    const result = definition.call === "createBooking"
      ? await runtime.services.agentTools[definition.call](parsedPayload.data, {
        idempotencyKey: req.headers["idempotency-key"],
        confirmedOperation,
        serviceIdentityId: req.servicePrincipal.serviceIdentityId,
        requestId: res.requestId,
      })
      : await runtime.services.agentTools[definition.call](parsedPayload.data, {
        serviceIdentityId: req.servicePrincipal.serviceIdentityId,
        requestId: res.requestId,
      });
    if (definition.call === "createBooking") {
      const headers = result.idempotencyOutcome === "replayed" ? { "Idempotency-Replayed": "true" } : {};
      return sendJson(res, 201, result.data, headers);
    }
    return sendJson(res, 200, result);
  }

  // ---- Staff authentication and administration ----
  if (path.startsWith("/api/staff/")) {
    if (["POST", "PATCH", "DELETE"].includes(req.method) && !requireStaffOrigin(req, res, runtime)) return;

    if (req.method === "POST" && path === "/api/staff/auth/login") {
      const parsedPayload = staffLoginRequestSchema.safeParse(await readJson(req));
      if (!parsedPayload.success) return badRequest(res, "Staff login payload failed validation.", validationMessages(parsedPayload));
      const result = await runtime.services.staffAuth.login({
        ...parsedPayload.data,
        userAgent: req.headers["user-agent"],
        ipAddress: req.clientAddress || req.socket?.remoteAddress,
      });
      return sendJson(res, 200, staffLoginResponseSchema.parse({ staff: result.principal, expiresAt: result.expiresAt }), {
        "Set-Cookie": serializeStaffSessionCookie(result.token, {
          productionLike: Boolean(runtime.config?.productionLike),
          maxAgeSeconds: Math.floor((new Date(result.expiresAt).getTime() - Date.now()) / 1000),
        }),
      });
    }

    if (req.method === "POST" && path === "/api/staff/auth/logout") {
      if (runtime.driver === "json") {
        return sendError(res, 503, {
          code: "staff_authentication_unavailable",
          category: "dependency",
          message: "Staff authentication requires PostgreSQL runtime mode.",
          retryable: true,
        });
      }
      const token = parseCookies(req.headers.cookie || "")[STAFF_SESSION_COOKIE];
      await runtime.services.staffAuth.logout(token);
      return sendJson(res, 200, staffLogoutResponseSchema.parse({ ok: true }), {
        "Set-Cookie": clearStaffSessionCookie({ productionLike: Boolean(runtime.config?.productionLike) }),
      });
    }

    if (req.method === "GET" && path === "/api/staff/auth/me") {
      if (!(await requireStaffPermission(req, res, runtime, "staff.session.self.read"))) return;
      return sendJson(res, 200, staffLoginResponseSchema.parse({
        staff: req.staffPrincipal,
        expiresAt: req.staffSession.expiresAt,
      }));
    }

    if (req.method === "GET" && path === "/api/staff/ai/overview") {
      if (!(await requireStaffPermission(req,res,runtime,"ai_operations.read"))) return;
      if (url.searchParams.size) return badRequest(res,"AI operations overview does not accept filters.",[]);
      return sendJson(res,200,aiOperationsOverviewSchema.parse(await runtime.services.aiOperations.overview()));
    }
    if (req.method === "POST" && path === "/api/staff/ai/failures/review") {
      if (!(await requireStaffPermission(req,res,runtime,"ai_operations.operate"))) return;
      const parsed=aiFailureReviewActionSchema.safeParse(await readJson(req));
      if(!parsed.success) return badRequest(res,"Failure review request failed validation.",validationMessages(parsed));
      try {
        const result=await runtime.services.aiOperations.reviewFailure({staffUserId:req.staffPrincipal.id,command:parsed.data});
        return sendJson(res,200,aiFailureReviewResultSchema.parse(result));
      } catch(error) {
        if(error instanceof AiOperationsError) return sendError(res,error.status,{code:error.code,category:error.status===409?"conflict":error.status===404?"not_found":"dependency",message:error.message,retryable:error.code==="operation_busy"});
        throw error;
      }
    }
    if (req.method === "POST" && path === "/api/staff/ai/lab") {
      if (!(await requireStaffPermission(req,res,runtime,"ai_operations.operate"))) return;
      if (!runtime.config?.telegramCustomer?.enabled) return sendError(res,503,{code:"fixture_disabled",category:"dependency",message:"The synthetic route lab requires isolated fixture mode.",retryable:false});
      const parsed=aiRouteLabRequestSchema.safeParse(await readJson(req));
      if(!parsed.success) return badRequest(res,"Synthetic route scenario is invalid.",validationMessages(parsed));
      return sendJson(res,200,aiRouteLabResultSchema.parse(await runBookAiRouteLab(parsed.data)));
    }
    const humanMatch=path.match(/^\/api\/staff\/ai\/conversations\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/human-messages$/i);
    if(humanMatch&&["GET","POST"].includes(req.method)){
      if(!(await requireStaffPermission(req,res,runtime,"ai_operations.operate")))return;
      if(!(await requireStaffPermission(req,res,runtime,"repair_chat.staff.read")))return;
      if(req.method==="POST"&&!(await requireStaffPermission(req,res,runtime,"repair_chat.staff.reply")))return;
      try{
        const conversationId=humanMatch[1].toLowerCase();
        if(req.method==="GET")return sendJson(res,200,aiHumanMessageViewSchema.parse(await runtime.services.aiOperations.readHumanMessages({conversationId})));
        const parsed=aiHumanReplyActionSchema.safeParse(await readJson(req));
        if(!parsed.success)return badRequest(res,"Human reply request invalid.",[]);
        return sendJson(res,200,aiHumanReplyResultSchema.parse(await runtime.services.aiOperations.queueHumanReply({conversationId,staffUserId:req.staffPrincipal.id,command:parsed.data})));
      }catch(error){
        if(error instanceof AiOperationsError)return sendError(res,error.status,{code:error.code,category:error.status===409?"conflict":error.status===404?"not_found":"dependency",message:error.message,retryable:error.code==="operation_busy"});
        throw error;
      }
    }
    const bookingReviewMatch=path.match(/^\/api\/staff\/ai\/conversations\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/booking-review$/i);
    if(req.method==="POST"&&bookingReviewMatch){
      if(!(await requireStaffPermission(req,res,runtime,"ai_operations.operate")))return;
      if(!(await requireStaffPermission(req,res,runtime,"booking.staff.read")))return;
      const parsed=aiBookingReviewActionSchema.safeParse(await readJson(req));
      if(!parsed.success)return badRequest(res,"Booking review request invalid.",[]);
      try{
        return sendJson(res,200,aiBookingReviewResultSchema.parse(await runtime.services.aiOperations.resolveBookingReview({
          conversationId:bookingReviewMatch[1].toLowerCase(),staffUserId:req.staffPrincipal.id,command:parsed.data})));
      }catch(error){
        if(error instanceof AiOperationsError)return sendError(res,error.status,{code:error.code,category:error.status===409?"conflict":error.status===404?"not_found":"dependency",message:error.message,retryable:error.code==="operation_busy"});
        throw error;
      }
    }
    const automationMatch=path.match(/^\/api\/staff\/ai\/conversations\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/automation$/i);
    if (req.method === "POST" && automationMatch) {
      if (!(await requireStaffPermission(req,res,runtime,"ai_operations.operate"))) return;
      const parsed=aiAutomationActionSchema.safeParse(await readJson(req));
      if(!parsed.success) return badRequest(res,"AI automation request failed validation.",validationMessages(parsed));
      try {
        const result=await runtime.services.aiOperations.changeAutomation({conversationId:automationMatch[1].toLowerCase(),staffUserId:req.staffPrincipal.id,command:parsed.data});
        return sendJson(res,200,aiAutomationResultSchema.parse(result));
      } catch(error) {
        if(error instanceof AiOperationsError) return sendError(res,error.status,{code:error.code,category:error.status===409?"conflict":error.status===404?"not_found":"dependency",message:error.message,retryable:error.code==="operation_busy"});
        throw error;
      }
    }

    if (req.method === "GET" && path === "/api/staff/ai/escalations") {
      if (!(await requireStaffPermission(req, res, runtime, "ai_operations.read"))) return;
      const parsedQuery = safeParseEscalationQueueSearchParams(url.searchParams);
      if (!parsedQuery.success) return badRequest(res, "Escalation queue query failed validation.", validationMessages(parsedQuery), "escalation_queue_input_invalid");
      try {
        const result = await runtime.services.escalationQueue.list(parsedQuery.data);
        return sendJson(res, 200, escalationQueueResponseSchema.parse(result));
      } catch (error) {
        if (error instanceof EscalationQueueInputError) {
          return badRequest(res, "Escalation queue query failed validation.", [error.message], "escalation_queue_input_invalid");
        }
        throw error;
      }
    }

    if (req.method === "POST" && path === "/api/staff/auth/logout-all") {
      if (!(await requireStaffPermission(req, res, runtime, "staff_session.revoke"))) return;
      await runtime.services.staffAuth.logoutAll(req.staffPrincipal.id, { exceptSessionId: req.staffSession.id, reason: "logout_all" });
      return sendJson(res, 200, staffLogoutResponseSchema.parse({ ok: true }), {
        "Set-Cookie": clearStaffSessionCookie({ productionLike: Boolean(runtime.config?.productionLike) }),
      });
    }

    if (req.method === "GET" && path === "/api/staff/roles") {
      if (!(await requireStaffPermission(req, res, runtime, "staff_user.roles.manage"))) return;
      return sendJson(res, 200, staffRoleListResponseSchema.parse({ items: await runtime.services.staffAuth.listRoles() }));
    }

    if (path === "/api/staff/service-identities" && req.method === "GET") {
      if (!(await requireStaffPermission(req, res, runtime, "service_identity.list"))) return;
      const items = await runtime.services.serviceAuth.listIdentities({
        limit: Number(url.searchParams.get("limit") || 200),
        offset: Number(url.searchParams.get("offset") || 0),
        includeDisabled: url.searchParams.get("includeDisabled") !== "false",
      });
      return sendJson(res, 200, serviceIdentityListResponseSchema.parse({ total: items.length, items }));
    }

    if (path === "/api/staff/service-identities" && req.method === "POST") {
      if (!(await requireStaffPermission(req, res, runtime, "service_identity.create"))) return;
      const parsedPayload = serviceIdentityCreateRequestSchema.safeParse(await readJson(req));
      if (!parsedPayload.success) return badRequest(res, "Service identity payload failed validation.", validationMessages(parsedPayload));
      const identity = await runtime.services.serviceAuth.createIdentity(parsedPayload.data, { actorId: req.staffPrincipal.id });
      return sendJson(res, 201, serviceIdentityResponseSchema.parse({ identity }));
    }

    if (path.startsWith("/api/staff/service-identities/")) {
      const segments = path.split("/").filter(Boolean);
      const identityId = segments[3];
      const action = segments[4];
      const actionValue = segments[5];
      const finalAction = segments[6];

      if (segments.length === 4 && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "service_identity.read"))) return;
        const identity = await runtime.services.serviceAuth.getIdentity(identityId);
        if (!identity) return sendError(res, 404, { code: "service_identity_not_found", category: "not_found", message: "Service identity not found." });
        return sendJson(res, 200, serviceIdentityResponseSchema.parse({ identity }));
      }

      if (segments.length === 4 && req.method === "PATCH") {
        if (!(await requireStaffPermission(req, res, runtime, "service_identity.update"))) return;
        const parsedPayload = serviceIdentityUpdateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Service identity update failed validation.", validationMessages(parsedPayload));
        const identity = await runtime.services.serviceAuth.updateIdentity(identityId, parsedPayload.data, { actorId: req.staffPrincipal.id });
        if (!identity) return sendError(res, 404, { code: "service_identity_not_found", category: "not_found", message: "Service identity not found." });
        return sendJson(res, 200, serviceIdentityResponseSchema.parse({ identity }));
      }

      if (["disable", "enable"].includes(action) && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "service_identity.disable"))) return;
        const identity = await runtime.services.serviceAuth.setIdentityActive(identityId, action === "enable", { actorId: req.staffPrincipal.id });
        if (!identity) return sendError(res, 404, { code: "service_identity_not_found", category: "not_found", message: "Service identity not found." });
        return sendJson(res, 200, serviceIdentityResponseSchema.parse({ identity }));
      }

      if (action === "scopes" && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "service_identity.scopes.manage"))) return;
        const parsedPayload = serviceScopeAssignmentRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Service scope payload failed validation.", validationMessages(parsedPayload));
        const identity = await runtime.services.serviceAuth.addScope(identityId, parsedPayload.data, { actorId: req.staffPrincipal.id });
        if (!identity) return sendError(res, 404, { code: "service_identity_not_found", category: "not_found", message: "Service identity not found." });
        return sendJson(res, 200, serviceIdentityResponseSchema.parse({ identity }));
      }

      if (action === "scopes" && segments.length === 6 && req.method === "DELETE") {
        if (!(await requireStaffPermission(req, res, runtime, "service_identity.scopes.manage"))) return;
        const identity = await runtime.services.serviceAuth.removeScope(identityId, actionValue, { actorId: req.staffPrincipal.id });
        if (!identity) return sendError(res, 404, { code: "service_identity_not_found", category: "not_found", message: "Service identity not found." });
        return sendJson(res, 200, serviceIdentityResponseSchema.parse({ identity }));
      }

      if (action === "credentials" && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "service_credential.create"))) return;
        const parsedPayload = serviceCredentialCreateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Service credential payload failed validation.", validationMessages(parsedPayload));
        const issued = await runtime.services.serviceAuth.createCredential({
          ...parsedPayload.data,
          serviceIdentityId: identityId,
        }, { actorId: req.staffPrincipal.id });
        return sendJson(res, 201, serviceCredentialIssuedResponseSchema.parse(issued));
      }

      if (action === "credentials" && finalAction === "rotate" && segments.length === 7 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "service_credential.rotate"))) return;
        const parsedPayload = serviceCredentialCreateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Service credential rotation payload failed validation.", validationMessages(parsedPayload));
        const issued = await runtime.services.serviceAuth.rotateCredential(actionValue, parsedPayload.data, {
          actorId: req.staffPrincipal.id,
          serviceIdentityId: identityId,
        });
        return sendJson(res, 200, serviceCredentialIssuedResponseSchema.parse({ credential: issued.credential, token: issued.token }));
      }

      if (action === "credentials" && finalAction === "revoke" && segments.length === 7 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "service_credential.revoke"))) return;
        const parsedPayload = serviceCredentialRevokeRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Service credential revocation payload failed validation.", validationMessages(parsedPayload));
        const credential = await runtime.services.serviceAuth.revokeCredential(actionValue, parsedPayload.data, {
          actorId: req.staffPrincipal.id,
          serviceIdentityId: identityId,
        });
        if (!credential) return sendError(res, 404, { code: "service_credential_not_found", category: "not_found", message: "Service credential not found." });
        return sendJson(res, 200, serviceCredentialResponseSchema.parse({ credential }));
      }
    }

    if (path === "/api/staff/users" && req.method === "GET") {
      if (!(await requireStaffPermission(req, res, runtime, "staff_user.list"))) return;
      const items = await runtime.services.staffAuth.listUsers({
        limit: Number(url.searchParams.get("limit") || 200),
        offset: Number(url.searchParams.get("offset") || 0),
      });
      return sendJson(res, 200, staffUserListResponseSchema.parse({ total: items.length, items }));
    }

    if (path === "/api/staff/users" && req.method === "POST") {
      if (!(await requireStaffPermission(req, res, runtime, "staff_user.create"))) return;
      const parsedPayload = staffUserCreateRequestSchema.safeParse(await readJson(req));
      if (!parsedPayload.success) return badRequest(res, "Staff user payload failed validation.", validationMessages(parsedPayload));
      const user = await runtime.services.staffAuth.createUser(parsedPayload.data);
      return sendJson(res, 201, staffUserResponseSchema.parse({ user }));
    }

    if (path.startsWith("/api/staff/users/")) {
      const segments = path.split("/").filter(Boolean);
      const userId = segments[3];
      const action = segments[4];
      const actionValue = segments[5];

      if (segments.length === 4 && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_user.read"))) return;
        const user = await runtime.services.staffAuth.getUser(userId);
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        return sendJson(res, 200, staffUserResponseSchema.parse({ user }));
      }

      if (segments.length === 4 && req.method === "PATCH") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_user.update"))) return;
        const parsedPayload = staffUserUpdateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Staff user update failed validation.", validationMessages(parsedPayload));
        const user = await runtime.services.staffAuth.updateUser(userId, parsedPayload.data);
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        return sendJson(res, 200, staffUserResponseSchema.parse({ user }));
      }

      if (action === "roles" && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_user.roles.manage"))) return;
        const parsedPayload = staffRoleAssignmentRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Staff role payload failed validation.", validationMessages(parsedPayload));
        const user = await runtime.services.staffAuth.assignRole(userId, parsedPayload.data.roleId);
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        return sendJson(res, 200, staffUserResponseSchema.parse({ user }));
      }

      if (action === "roles" && segments.length === 6 && req.method === "DELETE") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_user.roles.manage"))) return;
        const user = await runtime.services.staffAuth.removeRole(userId, actionValue);
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        return sendJson(res, 200, staffUserResponseSchema.parse({ user }));
      }

      if (["disable", "enable"].includes(action) && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_user.disable"))) return;
        const user = await runtime.services.staffAuth.setUserActive(userId, action === "enable");
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        return sendJson(res, 200, staffUserResponseSchema.parse({ user }));
      }

      if (action === "revoke-sessions" && segments.length === 5 && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "staff_session.revoke"))) return;
        const user = await runtime.services.staffAuth.getUser(userId);
        if (!user) return sendError(res, 404, { code: "staff_user_not_found", category: "not_found", message: "Staff user not found." });
        await runtime.services.staffAuth.revokeUserSessions(userId);
        return sendJson(res, 200, staffLogoutResponseSchema.parse({ ok: true }));
      }
    }

    // ---- Governed knowledge and approved-guidance administration ----
    if (path === "/api/staff/knowledge" && req.method === "GET") {
      if (!(await requireStaffPermission(req, res, runtime, "knowledge.read_internal"))) return;
      const result = await runtime.services.knowledge.listEntries({
        limit: Number(url.searchParams.get("limit") || 100),
        offset: Number(url.searchParams.get("offset") || 0),
        category: url.searchParams.get("category") || undefined,
        locale: url.searchParams.get("locale") || undefined,
        includeArchived: url.searchParams.get("includeArchived") === "true",
      }, req.staffPrincipal);
      return sendJson(res, 200, knowledgeEntryListResponseSchema.parse(result));
    }

    if (path === "/api/staff/knowledge" && req.method === "POST") {
      if (!(await requireStaffPermission(req, res, runtime, "knowledge.create"))) return;
      const parsedPayload = knowledgeEntryCreateRequestSchema.safeParse(await readJson(req));
      if (!parsedPayload.success) return badRequest(res, "Knowledge entry payload failed validation.", validationMessages(parsedPayload));
      const entry = await runtime.services.knowledge.createEntry(parsedPayload.data, req.staffPrincipal, { requestId: res.requestId });
      return sendJson(res, 201, knowledgeEntryResponseSchema.parse({ entry }));
    }

    if (path.startsWith("/api/staff/knowledge/")) {
      const segments = path.split("/").filter(Boolean);
      const entryId = segments[3];
      const resource = segments[4];
      const versionId = segments[5];
      const action = segments[6];

      if (segments.length === 4 && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.read_internal"))) return;
        const entry = await runtime.services.knowledge.getEntry(entryId, req.staffPrincipal);
        if (!entry) return sendError(res, 404, { code: "knowledge_entry_not_found", category: "not_found", message: "Knowledge entry not found." });
        return sendJson(res, 200, knowledgeEntryResponseSchema.parse({ entry }));
      }

      if (segments.length === 4 && resource === "archive" && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.archive"))) return;
        const parsedPayload = emptyKnowledgeActionRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Knowledge archive payload failed validation.", validationMessages(parsedPayload));
        const entry = await runtime.services.knowledge.archiveEntry(entryId, req.staffPrincipal, { requestId: res.requestId });
        if (!entry) return sendError(res, 404, { code: "knowledge_entry_not_found", category: "not_found", message: "Knowledge entry not found." });
        return sendJson(res, 200, knowledgeEntryResponseSchema.parse({ entry }));
      }

      if (segments.length === 5 && resource === "history" && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.read_history"))) return;
        return sendJson(res, 200, knowledgeVersionListResponseSchema.parse({ items: await runtime.services.knowledge.history(entryId, req.staffPrincipal) }));
      }

      if (segments.length === 5 && resource === "audit" && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.read_history"))) return;
        return sendJson(res, 200, { items: await runtime.services.knowledge.auditHistory("knowledge_entry", entryId, req.staffPrincipal) });
      }

      if (segments.length === 5 && resource === "versions" && req.method === "POST") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.edit_draft"))) return;
        const parsedPayload = knowledgeDraftVersionCreateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Knowledge version payload failed validation.", validationMessages(parsedPayload));
        const entry = await runtime.services.knowledge.createDraftVersion(entryId, parsedPayload.data, req.staffPrincipal, { requestId: res.requestId });
        if (!entry) return sendError(res, 404, { code: "knowledge_entry_not_found", category: "not_found", message: "Knowledge entry not found." });
        return sendJson(res, 201, knowledgeEntryResponseSchema.parse({ entry }));
      }

      if (segments.length === 5 && resource === "versions" && req.method === "GET") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.read_history"))) return;
        return sendJson(res, 200, knowledgeVersionListResponseSchema.parse({ items: await runtime.services.knowledge.history(entryId, req.staffPrincipal) }));
      }

      if (segments.length === 6 && resource === "versions" && req.method === "PATCH") {
        if (!(await requireStaffPermission(req, res, runtime, "knowledge.edit_draft"))) return;
        const parsedPayload = knowledgeDraftVersionUpdateRequestSchema.safeParse(await readJson(req));
        if (!parsedPayload.success) return badRequest(res, "Knowledge draft payload failed validation.", validationMessages(parsedPayload));
        const entry = await runtime.services.knowledge.updateDraftVersion(versionId, parsedPayload.data, req.staffPrincipal, { requestId: res.requestId });
        if (!entry) return sendError(res, 404, { code: "knowledge_version_not_found", category: "not_found", message: "Knowledge version not found." });
        return sendJson(res, 200, knowledgeEntryResponseSchema.parse({ entry }));
      }

      if (segments.length === 7 && resource === "versions" && req.method === "POST") {
        const permission = action === "submit-review"
          ? "knowledge.submit_review"
          : action === "approve"
            ? "knowledge.approve"
            : action === "reject"
              ? "knowledge.review"
            : action === "publish"
              ? "knowledge.publish"
              : action === "archive" ? "knowledge.archive" : null;
        if (!permission) return notFound(res);
        if (!(await requireStaffPermission(req, res, runtime, permission))) return;
        const rawPayload = await readJson(req);
        let parsedPayload;
        if (action === "reject") parsedPayload = knowledgeRejectRequestSchema.safeParse(rawPayload);
        else parsedPayload = emptyKnowledgeActionRequestSchema.safeParse(rawPayload);
        if (!parsedPayload.success) return badRequest(res, "Knowledge lifecycle payload failed validation.", validationMessages(parsedPayload));
        const entry = action === "reject"
          ? await runtime.services.knowledge.rejectVersion(versionId, parsedPayload.data.reason, req.staffPrincipal, { requestId: res.requestId, internalReviewNote: parsedPayload.data.internalReviewNote })
          : action === "submit-review"
            ? await runtime.services.knowledge.submitForReview(versionId, req.staffPrincipal, { requestId: res.requestId })
            : action === "approve"
              ? await runtime.services.knowledge.approveVersion(versionId, req.staffPrincipal, { requestId: res.requestId })
              : action === "publish"
                ? await runtime.services.knowledge.publishVersion(versionId, req.staffPrincipal, { requestId: res.requestId })
                : await runtime.services.knowledge.archiveVersion(versionId, req.staffPrincipal, { requestId: res.requestId });
        if (!entry) return sendError(res, 404, { code: "knowledge_version_not_found", category: "not_found", message: "Knowledge version not found." });
        return sendJson(res, 200, knowledgeEntryResponseSchema.parse({ entry }));
      }
    }

    return notFound(res);
  }

  if (req.method === "GET" && path === "/api/health") {
    const health = await runtime.health();
    return sendJson(res, health.ok ? 200 : 503, healthStatusSchema.parse({
      ok: health.ok,
      service: "ata-repair-backend",
      voiceProvider: health.voiceProvider,
      time: new Date().toISOString(),
    }));
  }

  if (req.method === "GET" && ["/api/health/live", "/api/health/liveness"].includes(path)) {
    return sendJson(res, 200, {
      ok: true,
      liveness: "ok",
      service: "ata-repair-backend",
      time: new Date().toISOString(),
    });
  }

  if (req.method === "GET" && ["/api/health/ready", "/api/health/readiness", "/api/ready"].includes(path)) {
    const health = await runtime.health();
    return sendJson(res, health.ok ? 200 : 503, {
      ok: health.ok,
      liveness: health.liveness,
      readiness: health.readiness,
      persistence: health.persistence,
      service: health.service,
      time: health.time,
      telegram: {
        enabled: Boolean(health.telegram?.enabled),
        status: health.telegram?.enabled
          ? health.telegram?.reachable && health.telegram?.authenticated ? "healthy" : "unavailable"
          : "disabled",
        webhookConfigured: Boolean(health.telegram?.webhook?.configured),
        webhookUrlMatches: health.telegram?.webhook?.expectedUrlMatches ?? null,
      },
    });
  }

  if (req.method === "GET" && path === "/api/devices") {
    return sendJson(res, 200, deviceCatalogResponseSchema.parse(
      await runtime.services.catalog.listDevices(Object.fromEntries(url.searchParams.entries())),
    ));
  }

  if (req.method === "GET" && path.startsWith("/api/devices/")) {
    const id = decodeURIComponent(path.split("/").pop());
    const device = await runtime.services.catalog.getDeviceById(id);
    if (!device) {
      return sendError(res, 404, {
        code: "device_not_found",
        category: "not_found",
        message: "Device not found.",
      });
    }
    return sendJson(res, 200, deviceResponseSchema.parse({ item: device }));
  }

  if (req.method === "GET" && path === "/api/repair-issues") {
    const deviceCategory = url.searchParams.get("deviceCategory") || undefined;
    if (deviceCategory && !allowedDeviceCategories.has(deviceCategory)) {
      return badRequest(res, "deviceCategory must be smartphone, tablet, or smartwatch");
    }
    return sendJson(res, 200, repairIssueListResponseSchema.parse({
      items: await runtime.services.repairIssues.listRepairIssues({ deviceCategory }),
    }));
  }

  if (req.method === "POST" && path === "/api/estimates") {
    const parsedPayload = estimateRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Estimate payload failed validation.", validationMessages(parsedPayload));
    const payload = parsedPayload.data;
    const inputErrors = validateDeviceInput(payload);
    if (inputErrors.length > 0) return badRequest(res, "Estimate payload failed validation.", inputErrors);
    const selection = await selectDevice(payload, runtime.services.catalog);
    if (selection.error) return badRequest(res, selection.error, { deviceId: payload.deviceId });
    const device = selection.device;
    const repairSelection = await validateRepairSelection(payload, device, runtime.services.repairIssues);
    inputErrors.push(...repairSelection.errors);
    if (inputErrors.length > 0) return badRequest(res, "Estimate payload failed validation.", inputErrors);
    if (!device) return badRequest(res, "A known or custom device is required for estimates.", { deviceId: payload.deviceId });
    return sendJson(res, 200, estimateResponseSchema.parse({
      device: projectPublicDevice(device),
      estimate: await runtime.services.estimate.calculateEstimate({
        device,
        issueIds: repairSelection.issueIds,
        serviceMethod: payload.serviceMethod,
      }),
    }));
  }

  if (req.method === "POST" && path === "/api/service-areas/validate") {
    const parsedPayload = serviceAreaRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Service-area payload failed validation.", validationMessages(parsedPayload));
    return sendJson(res, 200, serviceAreaSchema.parse(await runtime.services.serviceArea.validateServiceArea(parsedPayload.data)));
  }

  if (req.method === "POST" && path === "/api/voice/summarize") {
    const parsedPayload = voiceInputSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Voice payload failed validation.", validationMessages(parsedPayload));
    const voiceResult = await runtime.services.voice.summarizeVoiceInput(parsedPayload.data);
    const result = voiceSummarySchema.parse({
      ...voiceResult,
      detectedIssues: (voiceResult.detectedIssues || []).map((issue) => ({ id: issue.id, name: issue.name })),
    });
    return sendJson(res, result.status === "needs_transcript" ? 202 : 200, result);
  }

  if (req.method === "POST" && path === "/api/bookings") {
    const rawIdempotencyKey = req.headers["idempotency-key"];
    if (rawIdempotencyKey === undefined) {
      return sendError(res, 400, {
        code: "missing_idempotency_key",
        category: "validation",
        message: "Idempotency-Key is required for booking creation.",
      });
    }
    const parsedIdempotencyKey = idempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!parsedIdempotencyKey.success) {
      return sendError(res, 400, {
        code: "invalid_idempotency_key",
        category: "validation",
        message: "Idempotency-Key has an invalid format.",
      });
    }
    const idempotencyKey = parsedIdempotencyKey.data;
    const parsedPayload = bookingCreateRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Booking payload failed validation.", validationMessages(parsedPayload), "booking_validation_failed");
    const payload = parsedPayload.data;
    // Accept curated OR explicitly custom devices so storefront submissions are
    // never lost, while rejecting unknown or mismatched catalog identifiers.
    const selection = await selectDevice(payload, runtime.services.catalog);
    if (selection.error) return badRequest(res, selection.error, { deviceId: payload.deviceId }, "booking_validation_failed");
    const device = selection.device;
    if (!device) return badRequest(res, "A device (deviceId or brand+model) is required.", { deviceId: payload.deviceId }, "booking_validation_failed");
    const errors = await validateBookingPayload(payload, device, runtime.services.repairIssues);
    if (errors.length > 0) return badRequest(res, "Booking payload failed validation.", errors, "booking_validation_failed");
    const repairSelection = await validateRepairSelection(payload, device, runtime.services.repairIssues);
    const fingerprint = fingerprintBookingRequest({
      payload,
      device,
      issueIds: repairSelection.issueIds,
    });

    // Compute service-area info but do not block an out-of-area request: it still
    // enters the admin review queue.
    const serviceArea = payload.serviceMethod === "post"
      ? await runtime.services.serviceArea.validateServiceArea({ postcode: payload.postcode || "34000", serviceMethod: "post" })
      : await runtime.services.serviceArea.validateServiceArea({ postcode: payload.postcode || "", serviceMethod: payload.serviceMethod });

    // The Core API is the pricing authority. Any client-side preview is ignored
    // and never persisted as the booking estimate.
    const estimate = await runtime.services.estimate.calculateEstimate({
      device,
      issueIds: repairSelection.issueIds,
      serviceMethod: payload.serviceMethod,
    });
    const issues = repairSelection.issues.map(publicBookingIssue);
    const result = await runtime.services.persistence.createBooking({
      key: idempotencyKey,
      fingerprint,
      bookingInput: {
          customer: {
            name: payload.customer.name,
            phone: payload.customer.phone,
            email: payload.customer.email || "",
          },
          device,
          issues,
          serviceMethod: payload.serviceMethod,
          serviceArea,
          appointment: payload.appointment || null,
          estimate,
          intake: {
            description: payload.description || "",
            voiceSummary: payload.voiceSummary || null,
            photoIds: payload.photoIds || [],
          },
      },
      responseFactory: (booking) => bookingResponseSchema.parse({
          booking: publicBooking(booking),
          nextActions: ["Customer confirmation message", "Admin review: approve or reject", "Technician assignment"],
        }),
    });
    if (result.status === "conflict") {
      return sendError(res, 409, {
        code: "idempotency_key_conflict",
        category: "conflict",
        message: "This Idempotency-Key was already used for a different booking request.",
      });
    }
    if (result.status === "in_progress") {
      return sendError(res, 409, {
        code: "idempotency_request_in_progress",
        category: "conflict",
        message: "A booking request with this Idempotency-Key is still being processed.",
        retryable: true,
      });
    }
    return sendJson(res, 201, result.response, result.status === "replay" ? { "Idempotency-Replayed": "true" } : {});
  }

  if (req.method === "GET" && path.startsWith("/api/bookings/") && path.endsWith("/status")) {
    const idOrReference = decodeURIComponent(path.split("/")[3]);
    const booking = await runtime.services.persistence.findBooking(idOrReference);
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 200, trackingResponseSchema.parse(publicBooking(booking)));
  }

  if (req.method === "POST" && path.startsWith("/api/bookings/") && path.endsWith("/messages")) {
    const idOrReference = decodeURIComponent(path.split("/")[3]);
    const parsedPayload = messageRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Message payload failed validation.", validationMessages(parsedPayload));
    const payload = parsedPayload.data;
    const body = payload.body;
    const booking = await runtime.services.persistence.addBookingMessage(idOrReference, {
      role: "customer",
      author: payload.author || "Customer",
      body,
    });
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 201, repairChatResponseSchema.parse({ booking: publicBooking(booking) }));
  }

  // ---- Admin overview (metrics for the admin dashboard) ----
  if (req.method === "GET" && path === "/api/admin/settings") {
    if (!(await requireStaffPermission(req, res, runtime, "settings.read"))) return;
    return sendJson(res, 200, adminSettingsResponseSchema.parse(await runtime.services.settings.publicAdminSettings()));
  }

  if (req.method === "PATCH" && path === "/api/admin/settings/ai") {
    if (!(await requireStaffPermission(req, res, runtime, "settings.update"))) return;
    const payload = await readJson(req);
    await runtime.services.settings.updateAiSettings(payload, { actorId: req.staffPrincipal.id });
    return sendJson(res, 200, adminSettingsResponseSchema.parse(await runtime.services.settings.publicAdminSettings()));
  }

  if (req.method === "PATCH" && path === "/api/admin/settings/coverage") {
    if (!(await requireStaffPermission(req, res, runtime, "settings.update"))) return;
    const payload = await readJson(req);
    await runtime.services.settings.updateCoverage(payload, { actorId: req.staffPrincipal.id });
    return sendJson(res, 200, adminSettingsResponseSchema.parse(await runtime.services.settings.publicAdminSettings()));
  }

  if (req.method === "PATCH" && path === "/api/admin/settings/pricing") {
    if (!(await requireStaffPermission(req, res, runtime, "settings.update"))) return;
    const payload = await readJson(req);
    await runtime.services.settings.updatePricing(payload, { actorId: req.staffPrincipal.id });
    return sendJson(res, 200, adminSettingsResponseSchema.parse(await runtime.services.settings.publicAdminSettings()));
  }

  if (req.method === "GET" && path === "/api/admin/overview") {
    if (!(await requireStaffPermission(req, res, runtime, "settings.read"))) return;
    const bookings = await runtime.services.persistence.listBookings({});
    const countBy = (status) => bookings.filter((b) => b.status === status).length;
    const active = bookings.filter((b) => !closedStatuses.has(b.status));
    const revenue = bookings
      .filter((b) => !["cancelled"].includes(b.status))
      .reduce((sum, b) => sum + (b.estimate?.maxPrice || 0), 0);
    const currency = bookings.find((b) => b.estimate?.currency)?.estimate.currency || "USD";

    return sendJson(res, 200, adminOverviewResponseSchema.parse({
      metrics: {
        total: bookings.length,
        active: active.length,
        pendingApproval: countBy("submitted"),
        completed: countBy("completed"),
        cancelled: countBy("cancelled"),
        pipelineValue: revenue,
        currency,
      },
      statusBreakdown: [...allowedStatuses].map((status) => ({ status, count: countBy(status) })),
      recent: bookings.slice(0, 8).map(technicianBooking),
    }));
  }

  // ---- Technician / admin shared queue ----
  if (req.method === "GET" && path === "/api/technician/bookings") {
    if (!(await requireAnyStaffPermission(req, res, runtime, ["booking.staff.list", "booking.staff.read"]))) return;
    const bookings = await runtime.services.persistence.listBookings(Object.fromEntries(url.searchParams.entries()));
    return sendJson(res, 200, staffBookingListResponseSchema.parse({ total: bookings.length, items: bookings.map(technicianBooking) }));
  }

  if (req.method === "PATCH" && path.startsWith("/api/technician/bookings/") && path.endsWith("/assign")) {
    if (!(await requireStaffPermission(req, res, runtime, "booking.assign"))) return;
    const idOrReference = decodeURIComponent(path.split("/")[4]);
    const parsedPayload = assignmentRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Assignment payload failed validation.", validationMessages(parsedPayload));
    const payload = parsedPayload.data;
    const booking = await runtime.services.persistence.assignBooking(idOrReference, {
      ...payload,
      actor: req.staffPrincipal.id,
      source: req.staffPrincipal.roles.includes("admin") ? "admin" : "technician",
    });
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 200, staffBookingResponseSchema.parse({ booking: technicianBooking(booking) }));
  }

  if (req.method === "PATCH" && path.startsWith("/api/technician/bookings/") && path.endsWith("/status")) {
    if (!(await requireStaffPermission(req, res, runtime, "booking.status.update"))) return;
    const idOrReference = decodeURIComponent(path.split("/")[4]);
    const parsedPayload = statusUpdateRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Status update payload failed validation.", validationMessages(parsedPayload));
    const payload = parsedPayload.data;
    if (!allowedStatuses.has(payload.status)) return badRequest(res, "Unsupported repair status.", { status: payload.status });
    const booking = await runtime.services.persistence.updateBookingStatus(idOrReference, {
      ...payload,
      actor: req.staffPrincipal.id,
      source: req.staffPrincipal.roles.includes("admin") ? "admin" : "technician",
    });
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 200, staffBookingResponseSchema.parse({ booking: technicianBooking(booking) }));
  }

  if (req.method === "POST" && path.startsWith("/api/technician/bookings/") && path.endsWith("/messages")) {
    if (!(await requireStaffPermission(req, res, runtime, "repair_chat.staff.reply"))) return;
    const idOrReference = decodeURIComponent(path.split("/")[4]);
    const parsedPayload = staffMessageRequestSchema.safeParse(await readJson(req));
    if (!parsedPayload.success) return badRequest(res, "Message payload failed validation.", validationMessages(parsedPayload));
    const payload = parsedPayload.data;
    const body = payload.body;
    const booking = await runtime.services.persistence.addBookingMessage(idOrReference, {
      role: req.staffPrincipal.roles.includes("admin") ? "admin" : "technician",
      author: req.staffPrincipal.displayName,
      body,
    });
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 201, staffBookingResponseSchema.parse({ booking: technicianBooking(booking) }));
  }

  if (req.method === "GET" && path.startsWith("/api/technician/bookings/")) {
    if (!(await requireStaffPermission(req, res, runtime, "booking.staff.read"))) return;
    const idOrReference = decodeURIComponent(path.split("/").pop());
    const booking = await runtime.services.persistence.findBooking(idOrReference);
    if (!booking) return sendError(res, 404, { code: "booking_not_found", category: "not_found", message: "Booking not found." });
    return sendJson(res, 200, staffBookingResponseSchema.parse({ booking: technicianBooking(booking) }));
  }

  return notFound(res);
}

class HttpSecurityRequestError extends Error {
  constructor(code, message, { status = 400, category = "validation", retryable = false } = {}) {
    super(message);
    this.name = "HttpSecurityRequestError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
  }
}

function requestPath(req) {
  return String(req.url || "/").split("?", 1)[0] || "/";
}

function isCredentialedRoute(path) {
  return path.startsWith("/api/staff/")
    || path.startsWith("/api/admin/")
    || path.startsWith("/api/technician/")
    || path.startsWith("/api/internal/agent-tools/");
}

function isHealthPath(path) {
  return ["/api/health", "/api/health/live", "/api/health/liveness", "/api/health/ready", "/api/health/readiness", "/api/ready"].includes(path);
}

function bodyLimitForPath(path, config, runtime) {
  if (path === "/api/integrations/whatsapp/waha/webhook") return config.requestBodyLimits.whatsappWebhook;
  if (path === "/api/integrations/telegram/customer/webhook") return runtime?.config?.telegramCustomer?.webhookBodyLimitBytes || 256 * 1024;
  if (path === "/api/integrations/telegram/admin/webhook") return runtime?.config?.telegram?.webhookBodyLimitBytes || config.requestBodyLimits.general;
  if (path === "/api/staff/auth/login") return config.requestBodyLimits.login;
  if (path === "/api/bookings") return config.requestBodyLimits.booking;
  if (path.endsWith("/messages")) return config.requestBodyLimits.chat;
  if (path === "/api/estimates") return config.requestBodyLimits.estimate;
  if (path === "/api/service-areas/validate") return config.requestBodyLimits.serviceArea;
  if (path === "/api/voice/summarize") return config.requestBodyLimits.voice;
  if (path.startsWith("/api/internal/agent-tools/")) return Math.min(config.requestBodyLimits.general, 256 * 1024);
  if (path.startsWith("/api/admin/") || path.startsWith("/api/technician/") || path.includes("/service-identities") || path.includes("/staff/users")) {
    return config.requestBodyLimits.administration;
  }
  return config.requestBodyLimits.general;
}

function allowedMethodsForPath(path) {
  if (isHealthPath(path)) return ["GET"];
  if (path === "/api/integrations/whatsapp/waha/webhook") return ["POST"];
  if (path === "/api/integrations/telegram/admin/webhook" || path === "/api/integrations/telegram/customer/webhook") return ["POST"];
  if (path === "/api/devices" || path.startsWith("/api/devices/") || path === "/api/repair-issues") return ["GET"];
  if (path === "/api/estimates" || path === "/api/service-areas/validate" || path === "/api/voice/summarize" || path === "/api/bookings") {
    return ["POST"];
  }
  if (path.startsWith("/api/internal/agent-tools/")) return ["POST"];
  if (path.startsWith("/api/bookings/") && path.endsWith("/status")) return ["GET"];
  if (path.startsWith("/api/bookings/") && path.endsWith("/messages")) return ["POST"];
  if (path === "/api/staff/auth/login" || path === "/api/staff/auth/logout") return ["POST"];
  if (path === "/api/staff/auth/me" || path === "/api/staff/roles" || path === "/api/staff/users" || path === "/api/staff/service-identities") return ["GET", "POST"];
  if (path === "/api/staff/ai/escalations") return ["GET"];
  if (path.startsWith("/api/staff/") || path.startsWith("/api/admin/") || path.startsWith("/api/technician/")) return ["GET", "POST", "PATCH", "DELETE"];
  return undefined;
}

function rateLimitCategoryForPath(path, method) {
  if (method === "POST" && path === "/api/integrations/whatsapp/waha/webhook") return "whatsappWebhook";
  if (method === "POST" && path === "/api/staff/auth/login") return "staffLogin";
  if (path.startsWith("/api/staff/") && method !== "GET" && method !== "HEAD") return "staffAdministration";
  if (path.startsWith("/api/admin/") && method !== "GET" && method !== "HEAD") return "staffAdministration";
  if (path.startsWith("/api/technician/") && method !== "GET" && method !== "HEAD") return "staffAdministration";
  if (method === "POST" && path === "/api/bookings") return "booking";
  if (method === "POST" && path === "/api/estimates") return "estimate";
  if (method === "POST" && path.endsWith("/messages")) return "repairChat";
  if (method === "POST" && path === "/api/voice/summarize") return "voice";
  return undefined;
}

function headerValue(req, name) {
  const value = req.headers?.[name];
  return Array.isArray(value) ? value.join(",") : String(value || "");
}

function validateHeaderBounds(req, config, bodyLimit) {
  const limits = config.headerLimits;
  const checks = [
    ["origin", limits.origin],
    ["authorization", limits.authorization],
    ["idempotency-key", limits.idempotencyKey],
    ["x-request-id", limits.requestId],
    ["cookie", limits.cookie],
    ["host", limits.host],
    ["x-forwarded-for", limits.forwarding],
    ["x-forwarded-proto", limits.forwarding],
    ["forwarded", limits.forwarding],
    ["referer", limits.forwarding],
    ["x-webhook-hmac", limits.webhookHmac],
    ["x-webhook-hmac-algorithm", limits.webhookAlgorithm],
    ["x-telegram-bot-api-secret-token", limits.telegramWebhookSecret],
  ];
  for (const [name, limit] of checks) {
    const value = headerValue(req, name);
    if (Buffer.byteLength(value, "utf8") > limit) throw new HttpSecurityRequestError("request_header_invalid", "A request header exceeds the permitted limit.");
  }
  const requestId = headerValue(req, "x-request-id").trim();
  if (requestId && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(requestId)) {
    throw new HttpSecurityRequestError("request_header_invalid", "A request header is malformed.");
  }
  const contentLength = headerValue(req, "content-length").trim();
  if (contentLength && !/^\d+$/.test(contentLength)) throw new HttpSecurityRequestError("request_header_invalid", "Content-Length is malformed.");
  if (contentLength && Number(contentLength) > bodyLimit) throw new PayloadTooLarge("Request body exceeds the permitted limit.");
  return requestId;
}

function parseRefererOrigin(req) {
  const referer = headerValue(req, "referer").trim();
  if (!referer) return undefined;
  try {
    const parsed = new URL(referer);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("invalid");
    return parsed.origin;
  } catch {
    throw new HttpSecurityRequestError("request_header_invalid", "A browser navigation header is malformed.");
  }
}

function prepareOriginContext(req, res, config, path) {
  const rawOrigin = headerValue(req, "origin").trim();
  let origin;
  if (rawOrigin) {
    try {
      origin = normalizeOrigin(rawOrigin);
    } catch {
      throw new HttpSecurityRequestError("origin_not_allowed", "The request origin is not allowed.", { status: 403, category: "authorization" });
    }
  }
  const refererOrigin = parseRefererOrigin(req);
  if (origin && refererOrigin && origin !== refererOrigin) {
    throw new HttpSecurityRequestError("csrf_origin_invalid", "The browser origin and referrer do not agree.", { status: 403, category: "authorization" });
  }
  const approved = Boolean(origin && config.allowedOriginSet?.has(origin));
  const bearerRequest = /^Bearer\s+/i.test(headerValue(req, "authorization"));
  const publicWildcard = Boolean(origin && config.wildcardNonCredentialed && !isCredentialedRoute(path));
  if (origin && !approved && !publicWildcard && !(bearerRequest && !isCredentialedRoute(path))) {
    throw new HttpSecurityRequestError("origin_not_allowed", "The request origin is not allowed.", { status: 403, category: "authorization" });
  }
  req.security = Object.freeze({
    origin,
    refererOrigin,
    isBearerRequest: bearerRequest,
    originApproved: approved || publicWildcard,
  });
  res.requestOrigin = origin;
  res.corsOrigin = approved ? origin : publicWildcard ? "*" : undefined;
  res.corsCredentials = Boolean(approved && isCredentialedRoute(path) && config.credentialedOriginSet?.has(origin));
}

function handlePreflight(req, res, config) {
  if (!req.security.origin) return sendJson(res, 204, null);
  const requestedMethod = headerValue(req, "access-control-request-method").trim().toUpperCase();
  if (!requestedMethod || requestedMethod === "OPTIONS" || !config.allowedMethods.includes(requestedMethod)) {
    throw new HttpSecurityRequestError("cors_preflight_rejected", "The requested CORS method is not allowed.", { status: 403, category: "authorization" });
  }
  const requestedHeaders = headerValue(req, "access-control-request-headers").split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
  if (requestedHeaders.some((header) => !config.allowedHeaderSet.has(header))) {
    throw new HttpSecurityRequestError("cors_preflight_rejected", "The requested CORS headers are not allowed.", { status: 403, category: "authorization" });
  }
  res.isPreflight = true;
  return sendJson(res, 204, null);
}

function enforceMethod(req, res) {
  if (req.method === "OPTIONS") return true;
  const methods = allowedMethodsForPath(req.requestPath);
  if (req.method !== "TRACE" && (!methods || methods.includes(req.method))) return true;
  const safeMethods = methods || ["GET", "HEAD"];
  sendError(res, 405, {
    code: "method_not_allowed",
    category: "unsupported",
    message: "The HTTP method is not supported for this route.",
  }, { Allow: [...safeMethods, "OPTIONS"].join(", ") });
  return false;
}

function routeErrorResponse(res, error) {
  let statusCode = 500;
  let code = "internal_error";
  let category = "internal";
  let message = "The server could not complete the request.";
  let retryable = false;
  let messageKey;
  if (error instanceof PayloadTooLarge) {
    statusCode = 413;
    code = "request_body_too_large";
    category = "validation";
    message = "The request body exceeds the permitted limit.";
  } else if (error instanceof RequestBodyAborted) {
    statusCode = 400;
    code = "request_body_aborted";
    category = "validation";
    message = "The request body was interrupted.";
  } else if (error instanceof WhatsAppIngressError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof TelegramAdminServiceError || error instanceof TelegramAdapterError) {
    statusCode = error.status || (error.code === "telegram_disabled" ? 503 : 400);
    code = error.code;
    category = error.category || (error.code === "webhook_secret_invalid" ? "authorization" : "dependency");
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof HttpSecurityRequestError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof StaffAuthError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof ServiceAuthError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof KnowledgeServiceError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
  } else if (error instanceof AgentToolCoreError) {
    statusCode = error.status;
    code = error.code;
    category = error.category;
    message = error.message;
    retryable = error.retryable;
    if (error.safeMessageKey) messageKey = error.safeMessageKey;
  } else if (error instanceof SyntaxError) {
    statusCode = 400;
    code = "invalid_json";
    category = "validation";
    message = "The request body is not valid JSON.";
  } else if (isRepositoryError(error)) {
    if (error.code === "repository_validation_error") {
      statusCode = 400;
      code = "persistence_validation_failed";
      category = "validation";
      message = "The persistence request failed validation.";
    } else if (error.code === "repository_conflict") {
      statusCode = 409;
      code = "persistence_conflict";
      category = "conflict";
      message = "The persistence request conflicts with existing data.";
      if (error.details?.staffCode) code = error.details.staffCode;
    } else if (error.code === "repository_not_found") {
      statusCode = 404;
      code = "not_found";
      category = "not_found";
      message = "The requested record was not found.";
    } else if (["repository_connection_error", "repository_unavailable"].includes(error.code)) {
      statusCode = 503;
      code = "persistence_unavailable";
      category = "dependency";
      message = "The persistence service is temporarily unavailable.";
    } else {
      code = "persistence_error";
      category = "dependency";
      message = "The persistence request could not be completed.";
    }
  }
  sendError(res, statusCode, { code, category, message, retryable, ...(messageKey ? { messageKey } : {}) });
}

export function createServer({ runtime = createJsonRuntime(), rateLimiter, clock } = {}) {
  const httpSecurity = getHttpSecurityConfig(runtime);
  const limiter = rateLimiter || new InProcessRateLimiter({ clock, maxKeys: httpSecurity.maxTrackedRateLimitKeys });
  const server = createHttpServer((req, res) => {
    res.requestId = randomUUID();
    res.httpSecurity = httpSecurity;
    res.enableHsts = httpSecurity.enableHsts;
    res.requestPath = requestPath(req);
    req.requestPath = res.requestPath;
    req.rateLimiter = limiter;
    req.httpSecurity = httpSecurity;
    const handle = async () => {
      const requestId = validateHeaderBounds(req, httpSecurity, bodyLimitForPath(res.requestPath, httpSecurity, runtime));
      if (requestId) res.requestId = requestId;
      req.bodyLimit = bodyLimitForPath(res.requestPath, httpSecurity, runtime);
      try {
        res.validatedHost = validateRequestHost(req, httpSecurity);
      } catch (error) {
        if (error instanceof ForwardedHeaderError) {
          throw new HttpSecurityRequestError(
            httpSecurity.allowedHostSet?.size ? "host_not_allowed" : "request_header_invalid",
            "The request host or forwarding headers are invalid.",
            { status: httpSecurity.allowedHostSet?.size ? 400 : 400, category: "authorization" },
          );
        }
        throw error;
      }
      try {
        req.clientAddress = getClientAddress(req, httpSecurity);
        req.protocol = getRequestProtocol(req, httpSecurity);
      } catch (error) {
        if (error instanceof ForwardedHeaderError) {
          throw new HttpSecurityRequestError("request_header_invalid", "Forwarding headers are invalid.");
        }
        throw error;
      }
      req.security = { origin: undefined, refererOrigin: undefined, isBearerRequest: false, originApproved: false };
      prepareOriginContext(req, res, httpSecurity, res.requestPath);
      if (httpSecurity.productionLike && httpSecurity.requireHttps && req.protocol !== "https") {
        throw new HttpSecurityRequestError("https_required", "HTTPS is required for this environment.", { status: 426, category: "authorization" });
      }
      res.isHttps = req.protocol === "https";
      if (req.method === "OPTIONS") return handlePreflight(req, res, httpSecurity);
      if (!enforceMethod(req, res)) return;
      const category = rateLimitCategoryForPath(res.requestPath, req.method);
      if (category && !isHealthPath(res.requestPath) && !consumeRateLimit(req, res, category)) return;
      if (req.method === "POST" && res.requestPath === "/api/integrations/telegram/admin/webhook"
        && !consumeRateLimit(req, res, "telegramWebhook", [], runtime.config?.telegram?.webhookRateLimit)) return;
      if (req.method === "POST" && res.requestPath === "/api/integrations/telegram/customer/webhook"
        && !consumeRateLimit(req, res, "telegramCustomerWebhook", [], runtime.config?.telegramCustomer?.webhookRateLimit)) return;
      await route(req, res, runtime);
    };
    handle().catch((error) => routeErrorResponse(res, error));
  });
  server.rateLimiter = limiter;
  server.httpSecurity = httpSecurity;
  return server;
}

export { requireServiceAuthentication, requireServiceScope, requireAnyServiceScope, extractBearerServiceToken };
