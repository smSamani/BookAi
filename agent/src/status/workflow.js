import { randomUUID } from "node:crypto";
import { END, START, StateGraph, StateSchema, UntrackedValue } from "@langchain/langgraph";
import {
  STATUS_CHECKPOINT_NAMESPACE,
} from "../graph/version.js";
import { deriveThreadId, assertInternalUuid } from "../graph/threadIdentity.js";
import { createSafeGraphExport, invokeGraphSafely } from "../graph/tracingSafety.js";
import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierResultSchema } from "../../../shared/contracts/intentClassification.js";
import {
  publicStatusRequestSchema,
  publicStatusResultSchema,
} from "../../../shared/contracts/agentTools.js";
import {
  STATUS_FLOW_VERSION,
  statusWorkflowStateSchema,
} from "../../../shared/contracts/statusConversation.js";
import { StatusFlowError, safeStatusFlowError } from "./errors.js";
import { buildStatusDirective } from "./directives.js";
import {
  appendStatusTurn,
  advanceStatusVersion,
  assertStatusWorkflowState,
  createInitialStatusWorkflowState,
  createStatusSource,
  isStatusExpired,
  isStatusTerminal,
  statusReferenceFingerprint,
  touchStatusState,
} from "./state.js";
import { extractStatusInput, projectStatusTurn } from "./input.js";

const STATUS_GRAPH_STATE = new StateSchema({
  workflow: statusWorkflowStateSchema,
  latestTurn: new UntrackedValue(normalizedTurnSchema),
  entry: new UntrackedValue(),
});

const TRANSIENT_TOOL_CODES = new Set([
  "TOOL_GATEWAY_DISABLED",
  "TOOL_CORE_API_UNAVAILABLE",
  "TOOL_CORE_API_TIMEOUT",
  "TOOL_CORE_API_RESPONSE_INVALID",
  "TOOL_INTERNAL_ERROR",
]);

function clearLookup() {
  return {
    reference: null,
    referenceSource: null,
    verification: null,
    verificationSource: null,
    referenceFingerprint: null,
  };
}

function markFailed(state, clock, errorCode = "STATUS_FLOW_SAFE_FAILURE") {
  return touchStatusState(state, clock, {
    status: "failed",
    nextAction: errorCode === "STATUS_FLOW_LOOKUP_UNAVAILABLE" ? "STATUS_LOOKUP_UNAVAILABLE" : "SAFE_FAILURE",
    nextStep: "WAIT",
    safeErrorCode: errorCode,
    result: null,
  });
}

function appendTurnIfNew(state, input, config, clock) {
  return appendStatusTurn(state, input.normalizedTurnId, clock, config.maxSourceTurns);
}

function applyStatusTurn(state, input, config, clock) {
  const current = assertStatusWorkflowState(state);
  if (current.sourceTurnIds.includes(input.normalizedTurnId)) return current;
  if (isStatusTerminal(current)) return current;

  let working = appendTurnIfNew(current, input, config, clock);
  const wasFailed = current.status === "failed";
  const requestedRetry = input.retryRequested || Boolean(input.reference) || input.correction || input.cancelled;
  if (wasFailed && !requestedRetry) return working;
  if (wasFailed) {
    working = touchStatusState(working, clock, {
      status: "collecting",
      nextAction: "STATUS_LOOKUP_IN_PROGRESS",
      nextStep: "WAIT",
      safeErrorCode: null,
    });
  }

  if (input.cancelled) {
    return touchStatusState(working, clock, {
      status: "cancelled",
      nextAction: "STATUS_FLOW_CANCELLED",
      nextStep: "WAIT",
      safeErrorCode: null,
      result: null,
    });
  }

  if (input.referenceIssue === "ambiguous" || input.referenceIssue === "invalid") {
    const invalidAttempts = working.attempts.invalidReferenceAttempts + 1;
    const exhausted = invalidAttempts >= config.maxInvalidReferenceAttempts;
    return advanceStatusVersion(working, clock, {
      ...(input.correction ? { lookup: clearLookup(), result: null } : {}),
      attempts: { ...working.attempts, invalidReferenceAttempts: invalidAttempts },
      status: exhausted ? "failed" : "awaiting_reference",
      nextAction: exhausted ? "SAFE_FAILURE" : "CLARIFY_STATUS_REFERENCE",
      nextStep: "WAIT",
      safeErrorCode: exhausted ? "STATUS_FLOW_INVALID_REFERENCE" : null,
    });
  }

  if (input.correction && !input.reference) {
    const correctionCount = working.attempts.correctionCount + 1;
    if (correctionCount > config.maxCorrections) return markFailed(working, clock, "STATUS_FLOW_CORRECTIONS_EXHAUSTED");
    return advanceStatusVersion(working, clock, {
      lookup: clearLookup(),
      attempts: { ...working.attempts, correctionCount },
      status: "awaiting_reference",
      nextAction: "CLARIFY_STATUS_REFERENCE",
      nextStep: "WAIT",
      safeErrorCode: null,
      result: null,
    });
  }

  if (input.reference) {
    const changed = working.lookup.reference !== input.reference;
    const correction = Boolean(working.lookup.reference) && changed;
    if (correction || input.correction) {
      const correctionCount = working.attempts.correctionCount + 1;
      if (correctionCount > config.maxCorrections) return markFailed(working, clock, "STATUS_FLOW_CORRECTIONS_EXHAUSTED");
      return advanceStatusVersion(working, clock, {
        lookup: {
          reference: input.reference,
          referenceSource: createStatusSource("customer_explicit", input.normalizedTurnId, clock),
          verification: null,
          verificationSource: null,
          referenceFingerprint: statusReferenceFingerprint(input.reference),
        },
        attempts: { ...working.attempts, lookupAttempts: 0, correctionCount },
        status: "collecting",
        nextAction: "STATUS_LOOKUP_IN_PROGRESS",
        nextStep: "LOOKUP",
        safeErrorCode: null,
        result: null,
      });
    }
    if (working.status === "failed" || input.retryRequested) {
      return touchStatusState(working, clock, {
        status: "collecting",
        nextAction: "STATUS_LOOKUP_IN_PROGRESS",
        nextStep: "LOOKUP",
        safeErrorCode: null,
        result: null,
      });
    }
    if (!working.lookup.reference) {
      return advanceStatusVersion(working, clock, {
        lookup: {
          reference: input.reference,
          referenceSource: createStatusSource("customer_explicit", input.normalizedTurnId, clock),
          verification: null,
          verificationSource: null,
          referenceFingerprint: statusReferenceFingerprint(input.reference),
        },
        status: "collecting",
        nextAction: "STATUS_LOOKUP_IN_PROGRESS",
        nextStep: "LOOKUP",
        safeErrorCode: null,
        result: null,
      });
    }
  }

  if (input.retryRequested && working.lookup.reference) {
    return touchStatusState(working, clock, {
      status: "collecting",
      nextAction: "STATUS_LOOKUP_IN_PROGRESS",
      nextStep: "LOOKUP",
      safeErrorCode: null,
      result: null,
    });
  }

  return working;
}

function determineNextRequirement(state, context) {
  let next = assertStatusWorkflowState(state.workflow);
  if (!isStatusTerminal(next) && isStatusExpired(next, context.clock)) {
    return {
      workflow: touchStatusState(next, context.clock, {
        status: "expired",
        nextAction: "STATUS_FLOW_EXPIRED",
        nextStep: "WAIT",
        safeErrorCode: "STATUS_FLOW_EXPIRED",
        result: null,
      }),
    };
  }

  if (["completed", "cancelled", "expired", "failed", "not_verified"].includes(next.status)) return { workflow: next };
  if (next.status === "awaiting_verification") {
    return { workflow: touchStatusState(next, context.clock, { nextAction: "ASK_STATUS_VERIFICATION", nextStep: "WAIT" }) };
  }
  if (!next.lookup.reference) {
    return {
      workflow: touchStatusState(next, context.clock, {
        status: "awaiting_reference",
        nextAction: next.attempts.invalidReferenceAttempts > 0 ? "CLARIFY_STATUS_REFERENCE" : "ASK_STATUS_REFERENCE",
        nextStep: "WAIT",
        safeErrorCode: null,
      }),
    };
  }
  next = touchStatusState(next, context.clock, {
    status: "looking_up",
    nextAction: "STATUS_LOOKUP_IN_PROGRESS",
    nextStep: "LOOKUP",
    safeErrorCode: null,
  });
  return { workflow: next };
}

async function invokeStatusTool({ gateway, state }) {
  if (!gateway || gateway.enabled === false || typeof gateway.invoke !== "function") {
    return { ok: false, error: { code: "TOOL_GATEWAY_DISABLED", retryable: true } };
  }
  try {
    const input = publicStatusRequestSchema.parse({ reference: state.lookup.reference });
    const result = await gateway.invoke("get_public_status", input, {
      invocationId: state.workflowId,
      conversationId: state.conversationId,
      normalizedTurnId: state.lastAppliedTurnId || undefined,
      requestId: randomUUID(),
      confirmedOperation: false,
    });
    if (result?.tool && result.tool !== "get_public_status") {
      return { ok: false, error: { code: "STATUS_FLOW_TOOL_CONTRACT_INVALID", retryable: false } };
    }
    if (!result?.ok) return { ok: false, error: result?.error || { code: "TOOL_INTERNAL_ERROR", retryable: true } };
    const data = publicStatusResultSchema.safeParse(result.data);
    if (!data.success) return { ok: false, error: { code: "TOOL_CORE_API_RESPONSE_INVALID", retryable: true } };
    return { ok: true, data: data.data };
  } catch (error) {
    const safe = safeStatusFlowError(error, "STATUS_FLOW_TOOL_FAILED");
    return { ok: false, error: { code: safe.code, retryable: safe.retryable } };
  }
}

async function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new StatusFlowError("STATUS_FLOW_TOOL_TIMEOUT", "The status lookup timed out.", { retryable: true })), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function performStatusLookup(state, context) {
  const parsed = assertStatusWorkflowState(state.workflow);
  if (parsed.status !== "looking_up" || !parsed.lookup.reference) return { workflow: parsed };
  if (parsed.attempts.lookupAttempts >= context.config.maxLookupAttempts) {
    return { workflow: markFailed(parsed, context.clock, "STATUS_FLOW_LOOKUP_ATTEMPTS_EXHAUSTED") };
  }

  const attempted = advanceStatusVersion(parsed, context.clock, {
    attempts: { ...parsed.attempts, lookupAttempts: parsed.attempts.lookupAttempts + 1 },
  });
  let result;
  try {
    result = await withTimeout(invokeStatusTool({ gateway: context.gateway, state: attempted }), context.config.timeoutMs);
  } catch (error) {
    const safe = safeStatusFlowError(error, "STATUS_FLOW_TOOL_FAILED");
    result = { ok: false, error: { code: safe.code, retryable: safe.retryable } };
  }
  if (!result.ok) {
    const code = String(result.error?.code || "STATUS_FLOW_TOOL_FAILED").toUpperCase();
    if (Boolean(result.error?.retryable) || TRANSIENT_TOOL_CODES.has(code)) {
      return { workflow: markFailed(attempted, context.clock, "STATUS_FLOW_LOOKUP_UNAVAILABLE") };
    }
    return { workflow: markFailed(attempted, context.clock, "STATUS_FLOW_SAFE_FAILURE") };
  }

  if (result.data.found === true && result.data.publicStatus !== null) {
    return {
      workflow: touchStatusState(attempted, context.clock, {
        status: "completed",
        nextAction: "SHOW_PUBLIC_STATUS",
        nextStep: "WAIT",
        safeErrorCode: null,
        result: result.data,
      }),
    };
  }
  if (result.data.found === false) {
    return {
      workflow: touchStatusState(attempted, context.clock, {
        status: "not_verified",
        nextAction: "STATUS_LOOKUP_NOT_VERIFIED",
        nextStep: "WAIT",
        safeErrorCode: null,
        result: result.data,
      }),
    };
  }
  return { workflow: markFailed(attempted, context.clock, "STATUS_FLOW_TOOL_RESULT_INVALID") };
}

function routeNext(state) {
  return state.workflow.nextStep === "LOOKUP" ? "perform_status_lookup" : END;
}

export function createStatusConversationGraph({ gateway, checkpointer = false, config, clock = () => new Date() } = {}) {
  if (!config?.enabled) throw new StatusFlowError("STATUS_FLOW_DISABLED", "The status conversation flow is disabled.", { category: "unsupported" });
  if (!gateway || gateway.enabled === false || typeof gateway.invoke !== "function") throw new StatusFlowError("STATUS_FLOW_GATEWAY_REQUIRED", "The enabled status flow requires the Tool Gateway.", { category: "dependency" });
  const context = { gateway, config, clock };
  const graph = new StateGraph(STATUS_GRAPH_STATE)
    .addNode("load_or_create_status_state", async (state) => {
      const entry = state.entry || {};
      if (state.workflow) {
        const existing = assertStatusWorkflowState(state.workflow);
        if (entry.conversationId && existing.conversationId !== entry.conversationId) throw new StatusFlowError("STATUS_FLOW_CONVERSATION_MISMATCH", "The status workflow conversation does not match the turn.", { category: "authorization" });
        return { workflow: existing };
      }
      if (!entry.conversationId) throw new StatusFlowError("STATUS_FLOW_CHECKPOINT_MISSING", "No status workflow checkpoint exists for this conversation.", { category: "not_found" });
      return { workflow: createInitialStatusWorkflowState({ conversationId: entry.conversationId, flowVersion: config.flowVersion, inactivityTtlMs: config.inactivityTtlMs, clock }) };
    })
    .addNode("apply_latest_normalized_turn", async (state) => {
      if (!state.latestTurn) throw new StatusFlowError("STATUS_FLOW_TURN_REQUIRED", "A normalized turn is required.", { category: "validation" });
      const input = extractStatusInput(projectStatusTurn(state.latestTurn));
      if (input.conversationId !== state.workflow.conversationId) throw new StatusFlowError("STATUS_FLOW_CONVERSATION_MISMATCH", "The status workflow conversation does not match the turn.", { category: "authorization" });
      return { workflow: applyStatusTurn(state.workflow, input, config, clock) };
    })
    .addNode("determine_status_requirement", async (state) => determineNextRequirement(state, context))
    .addNode("perform_status_lookup", async (state) => performStatusLookup(state, context))
    .addEdge(START, "load_or_create_status_state")
    .addEdge("load_or_create_status_state", "apply_latest_normalized_turn")
    .addEdge("apply_latest_normalized_turn", "determine_status_requirement")
    .addConditionalEdges("determine_status_requirement", routeNext)
    .addEdge("perform_status_lookup", "determine_status_requirement")
    .compile({ checkpointer: fixedNamespaceCheckpointer(checkpointer, STATUS_CHECKPOINT_NAMESPACE) });
  return createSafeGraphExport(graph);
}

function checkpointConfig(conversationId) {
  return { configurable: { thread_id: deriveThreadId(conversationId), checkpoint_ns: "" } };
}

function fixedNamespaceCheckpointer(checkpointer, namespace) {
  if (!checkpointer || checkpointer === false || checkpointer === true) return checkpointer;
  return {
    serde: checkpointer.serde,
    getNextVersion: checkpointer.getNextVersion?.bind(checkpointer),
    getTuple(config) {
      return checkpointer.getTuple({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } });
    },
    list(config, options) {
      return checkpointer.list({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, options);
    },
    put(config, checkpoint, metadata, newVersions) {
      return checkpointer.put({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, checkpoint, metadata, newVersions);
    },
    putWrites(config, writes, taskId) {
      return checkpointer.putWrites({ ...config, configurable: { ...(config?.configurable || {}), checkpoint_ns: namespace } }, writes, taskId);
    },
  };
}

function safeOutput(state) {
  const parsed = assertStatusWorkflowState(state);
  return Object.freeze({
    ok: !["failed", "expired"].includes(parsed.status),
    state: parsed,
    directive: buildStatusDirective(parsed),
  });
}

/** Deterministic direct executor used by the BookAi SDK orchestration path. */
export async function advanceStatusWorkflow({ normalizedTurn, previousState = null, workflowId, gateway, config, clock = () => new Date() } = {}) {
  if (!config?.enabled || typeof gateway?.invoke !== "function") throw new StatusFlowError("STATUS_FLOW_DISABLED", "The status flow is unavailable.");
  const turn = normalizedTurnSchema.parse(normalizedTurn);
  let workflow = previousState ? assertStatusWorkflowState(previousState)
    : createInitialStatusWorkflowState({ conversationId: turn.conversationId, workflowId: workflowId || turn.id, flowVersion: config.flowVersion, inactivityTtlMs: config.inactivityTtlMs, clock });
  if (workflow.conversationId !== turn.conversationId) throw new StatusFlowError("STATUS_FLOW_CONVERSATION_MISMATCH", "The status workflow does not match this conversation.");
  const context = { gateway, config, clock };
  workflow = applyStatusTurn(workflow, extractStatusInput(projectStatusTurn(turn)), config, clock);
  for (let index = 0; index < 4; index++) {
    workflow = determineNextRequirement({ workflow, latestTurn: turn }, context).workflow;
    if (workflow.nextStep === "WAIT") return safeOutput(workflow);
    if (workflow.nextStep !== "LOOKUP") break;
    workflow = (await performStatusLookup({ workflow, latestTurn: turn }, context)).workflow;
  }
  throw new StatusFlowError("STATUS_FLOW_STEP_LIMIT", "The status flow exceeded its step limit.");
}

export function createStatusConversationFlow({ gateway, checkpointer = false, config, clock = () => new Date() } = {}) {
  const flowConfig = config || { enabled: false };
  const graph = createStatusConversationGraph({ gateway, checkpointer, config: flowConfig, clock });
  const localStates = new Map();
  const persistent = Boolean(checkpointer && checkpointer !== false && checkpointer !== true);

  async function readWorkflow(conversationId) {
    const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
    if (!persistent) return localStates.get(normalizedConversationId) || null;
    const snapshot = await graph.getState(checkpointConfig(normalizedConversationId));
    return snapshot?.values?.workflow ? assertStatusWorkflowState(snapshot.values.workflow) : null;
  }

  async function run(input, conversationId, initial, requestedWorkflowId) {
    const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
    const normalizedRequestedWorkflowId = requestedWorkflowId ? assertInternalUuid(requestedWorkflowId, "workflowId") : null;
    const existing = await readWorkflow(normalizedConversationId);
    if (!initial && !existing) throw new StatusFlowError("STATUS_FLOW_CHECKPOINT_MISSING", "No status workflow checkpoint exists for this conversation.", { category: "not_found" });

    let workflow = existing;
    if (initial && (
      !existing
      || (normalizedRequestedWorkflowId && existing.workflowId !== normalizedRequestedWorkflowId)
      || (isStatusTerminal(existing) && existing.lastAppliedTurnId !== input.id)
    )) {
      workflow = createInitialStatusWorkflowState({
        conversationId: normalizedConversationId,
        ...(normalizedRequestedWorkflowId ? { workflowId: normalizedRequestedWorkflowId } : {}),
        flowVersion: flowConfig.flowVersion || STATUS_FLOW_VERSION,
        inactivityTtlMs: flowConfig.inactivityTtlMs,
        clock,
      });
    }

    const payload = {
      latestTurn: input,
      entry: { conversationId: normalizedConversationId, mode: initial ? "start" : "resume" },
      ...(workflow ? { workflow } : {}),
    };
    const output = await invokeGraphSafely(graph, payload, checkpointConfig(normalizedConversationId));
    const result = safeOutput(output.workflow);
    localStates.set(normalizedConversationId, result.state);
    return result;
  }

  return Object.freeze({
    graph,
    config: flowConfig,
    checkpointNamespace: STATUS_CHECKPOINT_NAMESPACE,
    async start({ normalizedTurn, intentClassification, explicitStatusInvocation = false, workflowId } = {}) {
      const parsedTurn = normalizedTurnSchema.parse(normalizedTurn);
      const classification = intentClassifierResultSchema.safeParse(intentClassification);
      if (!explicitStatusInvocation && (!classification.success || classification.data.intent !== "status" || classification.data.requiresClarification)) {
        throw new StatusFlowError("STATUS_FLOW_INTENT_REQUIRED", "A trusted status intent or explicit internal status invocation is required.", { category: "authorization" });
      }
      return run(parsedTurn, parsedTurn.conversationId, true, workflowId);
    },
    async resume({ normalizedTurn } = {}) {
      const parsedTurn = normalizedTurnSchema.parse(normalizedTurn);
      return run(parsedTurn, parsedTurn.conversationId, false);
    },
    async getState({ conversationId } = {}) {
      const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
      const state = await readWorkflow(normalizedConversationId);
      return state ? safeOutput(state) : null;
    },
  });
}

export const statusGraphMetadata = Object.freeze({
  name: "ifixnow_status_conversation",
  version: STATUS_FLOW_VERSION,
  checkpointNamespace: STATUS_CHECKPOINT_NAMESPACE,
  deterministic: true,
  modelProvider: "not_applicable",
});
