import { randomUUID } from "node:crypto";
import {
  agentToolFailureSchema,
  agentToolReferenceSchema,
  agentToolResultSchema,
  agentToolSuccessSchema,
} from "../../../shared/contracts/agentTools.js";
import { createAgentToolContext, idempotencyKeyForBooking } from "./context.js";
import { createCustomerSafeCoreApiClient } from "./coreApiClient.js";
import { CoreApiClientError } from "./coreApiClient.js";
import { safeToolError, ToolGatewayError } from "./errors.js";
import { AGENT_TOOL_REGISTRY, getAgentToolDefinition } from "./registry.js";

function policyCodes(definition) {
  return [
    "TOOL_CUSTOMER_SAFE",
    `TOOL_SCOPE_${definition.requiredScope.replaceAll(".", "_").toUpperCase()}`,
    definition.readOnly ? "TOOL_READ_ONLY" : "TOOL_MUTATION_EXPLICIT_CONFIRMATION",
  ];
}

function resultError(tool, requestId, error, policy = []) {
  const safe = safeToolError(error);
  return agentToolFailureSchema.parse({
    ok: false,
    tool: getAgentToolDefinition(tool) ? tool : "unknown",
    error: {
      code: String(safe.code || "TOOL_INTERNAL_ERROR").toUpperCase(),
      retryable: Boolean(safe.retryable),
      ...(safe.safeMessageKey ? { safeMessageKey: safe.safeMessageKey } : {}),
    },
    policyCodes: policy,
    requestId,
  });
}

const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function containsForbiddenObjectKey(value, seen = new Set()) {
  if (!value || typeof value !== "object") return false;
  if (seen.has(value)) return true;
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key.toLowerCase())) return true;
    if (containsForbiddenObjectKey(value[key], seen)) return true;
  }
  return false;
}

function callError(error) {
  if (error instanceof CoreApiClientError) {
    return new ToolGatewayError(error.code, error.message, {
      retryable: error.retryable,
      category: error.category,
      safeMessageKey: error.safeMessageKey,
      cause: error,
    });
  }
  return safeToolError(error);
}

export function createAgentToolGateway({ config, client, logger, clock = () => new Date() } = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Tool Gateway configuration is required.");
  const coreApi = client || createCustomerSafeCoreApiClient({ config });
  let closed = false;

  function createContext(input = {}) {
    if (!config.enabled) throw new ToolGatewayError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" });
    return createAgentToolContext({ ...input, serviceIdentityId: config.serviceIdentityId });
  }

  async function invoke(toolName, rawInput, rawContext) {
    const suppliedRequestId = rawContext?.requestId;
    const requestId = agentToolReferenceSchema.safeParse(suppliedRequestId).success
      ? suppliedRequestId
      : randomUUID();
    const definition = getAgentToolDefinition(toolName);
    if (!definition) return resultError("unknown", requestId, new ToolGatewayError("TOOL_NOT_ALLOWED", "The requested tool is not allowed.", { category: "authorization" }));
    if (closed) return resultError(toolName, requestId, new ToolGatewayError("TOOL_GATEWAY_CLOSED", "The Tool Gateway is closed.", { category: "unsupported" }), policyCodes(definition));
    if (!config.enabled) return resultError(toolName, requestId, new ToolGatewayError("TOOL_GATEWAY_DISABLED", "The Tool Gateway is disabled.", { category: "unsupported" }), policyCodes(definition));

    let input;
    try {
      if (containsForbiddenObjectKey(rawInput)) {
        throw new ToolGatewayError("TOOL_INPUT_INVALID", "The tool input failed strict validation.", { category: "validation" });
      }
      input = definition.requestSchema.parse(rawInput);
    } catch (error) {
      return resultError(toolName, requestId, new ToolGatewayError("TOOL_INPUT_INVALID", "The tool input failed strict validation.", { category: "validation", safeMessageKey: "tool.input_invalid", cause: error }), policyCodes(definition));
    }

    let context;
    try {
      if (containsForbiddenObjectKey(rawContext)) {
        throw new ToolGatewayError("TOOL_CONTEXT_INVALID", "Trusted Agent tool context is invalid.", { category: "validation" });
      }
      if (rawContext?.serviceIdentityId && rawContext.serviceIdentityId !== config.serviceIdentityId) {
        throw new ToolGatewayError("TOOL_CONTEXT_INVALID", "Trusted Agent tool context is invalid.", { category: "validation" });
      }
      context = createContext({
        ...(rawContext || {}),
        requestId: suppliedRequestId === undefined ? requestId : suppliedRequestId,
      });
      if (context.requestId !== requestId) throw new ToolGatewayError("TOOL_CONTEXT_INVALID", "The trusted request identifier is invalid.", { category: "validation" });
    } catch (error) {
      return resultError(toolName, requestId, error, policyCodes(definition));
    }

    if (definition.requiresConfirmation && !context.confirmedOperation) {
      return resultError(toolName, context.requestId, new ToolGatewayError("BOOKING_CONFIRMATION_REQUIRED", "A trusted confirmation is required before booking creation.", { category: "authorization", safeMessageKey: "booking.confirmation_required" }), policyCodes(definition));
    }

    const startedAt = clock();
    const startedMs = new Date(startedAt).getTime();
    const policy = policyCodes(definition);
    let retryCount = 0;
    let idempotencyOutcome = "not_applicable";
    try {
      let response;
      if (toolName === "search_device") response = await coreApi.searchDevice(input, context);
      else if (toolName === "list_issues") response = await coreApi.listIssues(input, context);
      else if (toolName === "calculate_estimate") response = await coreApi.calculateEstimate(input, context);
      else if (toolName === "validate_service_area") response = await coreApi.validateServiceArea(input, context);
      else if (toolName === "get_public_status") response = await coreApi.getPublicStatus(input, context);
      else {
        const idempotencyKey = idempotencyKeyForBooking(context, input);
        response = await coreApi.createBooking(input, context, idempotencyKey);
      }
      retryCount = response?.retryCount || 0;
      idempotencyOutcome = response?.idempotencyOutcome || idempotencyOutcome;
      const data = definition.resultSchema.parse(response?.data);
      const result = agentToolSuccessSchema.parse({
        ok: true,
        tool: toolName,
        data,
        policyCodes: policy,
        requestId: context.requestId,
      });
      agentToolResultSchema.parse(result);
      logger?.info?.("agent_tool_invocation", {
        invocationId: context.invocationId,
        conversationId: context.conversationId,
        normalizedTurnId: context.normalizedTurnId,
        tool: toolName,
        serviceIdentityId: context.serviceIdentityId,
        requestId: context.requestId,
        status: "success",
        durationMs: Math.max(0, new Date(clock()).getTime() - startedMs),
        retryCount,
        idempotencyOutcome,
      });
      return result;
    } catch (error) {
      const safe = callError(error);
      logger?.info?.("agent_tool_invocation", {
        invocationId: context.invocationId,
        conversationId: context.conversationId,
        normalizedTurnId: context.normalizedTurnId,
        tool: toolName,
        serviceIdentityId: context.serviceIdentityId,
        requestId: context.requestId,
        status: "failure",
        durationMs: Math.max(0, new Date(clock()).getTime() - startedMs),
        retryCount: safe.retryCount || retryCount,
        idempotencyOutcome,
        errorCode: safe.code,
      });
      return resultError(toolName, context.requestId, safe, policy);
    }
  }

  return Object.freeze({
    enabled: Boolean(config.enabled),
    createBookingTimeoutMs:config.createBookingTimeoutMs,
    registry: AGENT_TOOL_REGISTRY,
    createContext,
    invoke,
    async close() { closed = true; },
  });
}
