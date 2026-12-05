import {
  calculateEstimateResultSchema,
  createBookingResultSchema,
  listIssuesResultSchema,
  publicStatusResultSchema,
  searchDeviceResultSchema,
  validateServiceAreaResultSchema,
} from "../../../shared/contracts/agentTools.js";

const ROUTES = Object.freeze({
  search_device: "/api/internal/agent-tools/search-device",
  list_issues: "/api/internal/agent-tools/list-issues",
  calculate_estimate: "/api/internal/agent-tools/calculate-estimate",
  validate_service_area: "/api/internal/agent-tools/validate-service-area",
  create_booking: "/api/internal/agent-tools/create-booking",
  get_public_status: "/api/internal/agent-tools/public-status",
});

const responseSchemas = Object.freeze({
  search_device: searchDeviceResultSchema,
  list_issues: listIssuesResultSchema,
  calculate_estimate: calculateEstimateResultSchema,
  validate_service_area: validateServiceAreaResultSchema,
  create_booking: createBookingResultSchema,
  get_public_status: publicStatusResultSchema,
});

export class CoreApiClientError extends Error {
  constructor(code, message, { status, category = "dependency", retryable = false, safeMessageKey, cause, retryCount = 0 } = {}) {
    super(message, { cause });
    this.name = "CoreApiClientError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
    this.safeMessageKey = safeMessageKey;
    this.retryCount = retryCount;
  }
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function safeCoreCode(value) {
  const code = String(value || "TOOL_CORE_API_ERROR").trim().toUpperCase();
  return /^[A-Z][A-Z0-9_.-]{1,79}$/.test(code) ? code : "TOOL_CORE_API_ERROR";
}

function coreResponseError(body, status) {
  const error = body?.error || {};
  return new CoreApiClientError(safeCoreCode(error.code), "The Core API rejected the tool request.", {
    status,
    category: typeof error.category === "string" ? error.category : "dependency",
    retryable: Boolean(error.retryable) || status === 429 || status >= 500,
    safeMessageKey: typeof error.messageKey === "string" ? error.messageKey : undefined,
  });
}

function abortReason(error, isRead, retryCount) {
  return new CoreApiClientError("TOOL_TIMEOUT", "The Core API tool request timed out.", {
    category: "dependency",
    retryable: isRead,
    safeMessageKey: "tool.timeout",
    cause: error,
    retryCount,
  });
}

function schemaError(toolName, _cause) {
  return new CoreApiClientError("TOOL_CORE_API_RESPONSE_INVALID", "The Core API returned an invalid tool response.", {
    category: "dependency",
    retryable: false,
    safeMessageKey: "tool.response_invalid",
    cause: Object.assign(new Error("Core API response schema validation failed."), { toolName }),
  });
}

function buildContextHeaders(context) {
  return {
    "X-Request-ID": context.requestId,
    "X-iFixNow-Agent-Invocation-ID": context.invocationId,
    "X-iFixNow-Conversation-ID": context.conversationId,
    ...(context.normalizedTurnId ? { "X-iFixNow-Normalized-Turn-ID": context.normalizedTurnId } : {}),
  };
}

export function createCustomerSafeCoreApiClient({ config, fetchImpl = globalThis.fetch } = {}) {
  if (!config?.enabled) {
    return Object.freeze({
      enabled: false,
      searchDevice: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
      listIssues: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
      calculateEstimate: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
      validateServiceArea: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
      createBooking: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
      getPublicStatus: async () => { throw new CoreApiClientError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }); },
    });
  }
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required for the Tool Gateway.");
  const serviceToken = config.serviceToken;

  async function request(toolName, body, context, { timeoutMs, readOnly, idempotencyKey, confirmedOperation = false } = {}) {
    const route = ROUTES[toolName];
    const url = `${config.coreApiBaseUrl}${route}`;
    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, "utf8") > config.maxRequestBytes) {
      throw new CoreApiClientError("TOOL_INPUT_TOO_LARGE", "The tool request is too large.", { category: "validation", safeMessageKey: "tool.input_too_large" });
    }

    const maxAttempts = readOnly ? config.readRetryCount + 1 : 1;
    let retryCount = 0;
    while (retryCount < maxAttempts) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(url, {
          method: "POST",
          redirect: "error",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceToken}`,
            ...buildContextHeaders(context),
            ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
            ...(confirmedOperation ? { "X-iFixNow-Agent-Confirmed": "trusted" } : {}),
          },
          body: serialized,
        });
        const contentLength = Number(response.headers?.get?.("content-length") || 0);
        if (contentLength > config.maxResponseBytes) {
          throw new CoreApiClientError("TOOL_RESULT_TOO_LARGE", "The Core API response is too large.", { category: "dependency", safeMessageKey: "tool.result_too_large" });
        }
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > config.maxResponseBytes) {
          throw new CoreApiClientError("TOOL_RESULT_TOO_LARGE", "The Core API response is too large.", { category: "dependency", safeMessageKey: "tool.result_too_large" });
        }
        let parsed;
        try {
          parsed = JSON.parse(new TextDecoder().decode(bytes));
        } catch (error) {
          throw schemaError(toolName, error);
        }
        if (!response.ok) throw coreResponseError(parsed, response.status);
        try {
          return {
            data: responseSchemas[toolName].parse(parsed),
            retryCount,
            idempotencyOutcome: response.headers?.get?.("idempotency-replayed") === "true" ? "replayed" : idempotencyKey ? "submitted" : "not_applicable",
          };
        } catch (error) {
          throw schemaError(toolName, error);
        }
      } catch (error) {
        if (error instanceof CoreApiClientError && error.code === "TOOL_CORE_API_RESPONSE_INVALID") throw error;
        const normalized = error?.name === "AbortError" || error?.name === "TimeoutError"
          ? abortReason(error, readOnly, retryCount)
          : error instanceof CoreApiClientError
            ? error
            : new CoreApiClientError("TOOL_CORE_API_UNAVAILABLE", "The Core API is temporarily unavailable.", {
              category: "dependency",
              retryable: readOnly,
              safeMessageKey: "tool.core_api_unavailable",
              cause: error,
              retryCount,
            });
        if (!readOnly || !normalized.retryable || retryCount + 1 >= maxAttempts) {
          throw new CoreApiClientError(normalized.code, normalized.message, {
            status: normalized.status,
            category: normalized.category,
            retryable: normalized.retryable,
            safeMessageKey: normalized.safeMessageKey,
            cause: normalized,
            retryCount,
          });
        }
        await sleep(Math.min(250, 50 * 2 ** retryCount));
        retryCount += 1;
      } finally {
        clearTimeout(timeout);
      }
    }
    throw new CoreApiClientError("TOOL_RETRY_EXHAUSTED", "The Core API retry policy was exhausted.", { category: "dependency", retryable: true, safeMessageKey: "tool.retry_exhausted", retryCount });
  }

  return Object.freeze({
    enabled: true,
    async searchDevice(input, context) {
      return request("search_device", input, context, { timeoutMs: config.readTimeoutMs, readOnly: true });
    },
    async listIssues(input, context) {
      return request("list_issues", input, context, { timeoutMs: config.readTimeoutMs, readOnly: true });
    },
    async calculateEstimate(input, context) {
      return request("calculate_estimate", input, context, { timeoutMs: config.readTimeoutMs, readOnly: true });
    },
    async validateServiceArea(input, context) {
      return request("validate_service_area", input, context, { timeoutMs: config.readTimeoutMs, readOnly: true });
    },
    async createBooking(input, context, idempotencyKey) {
      return request("create_booking", input, context, {
        timeoutMs: config.createBookingTimeoutMs,
        readOnly: false,
        idempotencyKey,
        confirmedOperation: true,
      });
    },
    async getPublicStatus(input, context) {
      return request("get_public_status", input, context, { timeoutMs: config.readTimeoutMs, readOnly: true });
    },
  });
}
