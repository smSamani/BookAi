import { createHash, randomUUID } from "node:crypto";
import { agentToolContextSchema } from "../../../shared/contracts/agentTools.js";
import { ToolGatewayError } from "./errors.js";

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function deriveIdempotencyKey({ conversationId, request }) {
  const digest = createHash("sha256")
    .update(stableStringify({ conversationId, request }))
    .digest("hex");
  return `agent-booking-${digest}`;
}

export function createAgentToolContext({
  serviceIdentityId,
  conversationId,
  normalizedTurnId,
  locale,
  requestId = randomUUID(),
  invocationId = randomUUID(),
  confirmedOperation = false,
  idempotencyKey,
} = {}) {
  const parsed = agentToolContextSchema.safeParse({
    serviceIdentityId,
    conversationId,
    normalizedTurnId,
    locale,
    requestId,
    invocationId,
    confirmedOperation,
    idempotencyKey,
  });
  if (!parsed.success) throw new ToolGatewayError("TOOL_CONTEXT_INVALID", "Trusted Agent tool context is invalid.", { category: "validation" });
  return Object.freeze(parsed.data);
}

export function idempotencyKeyForBooking(context, request) {
  if (context.idempotencyKey) return context.idempotencyKey;
  return deriveIdempotencyKey({ conversationId: context.conversationId, request });
}
