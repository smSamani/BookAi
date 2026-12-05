import { END, START, StateGraph, StateSchema, UntrackedValue } from "@langchain/langgraph";
import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierResultSchema } from "../../../shared/contracts/intentClassification.js";
import {
  REPAIR_GUIDANCE_FLOW_VERSION,
  REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES,
  repairGuidanceStateSchema,
} from "../../../shared/contracts/repairGuidance.js";
import { GUIDANCE_CHECKPOINT_NAMESPACE } from "../graph/version.js";
import { assertInternalUuid, deriveThreadId } from "../graph/threadIdentity.js";
import { createSafeGraphExport, invokeGraphSafely } from "../graph/tracingSafety.js";
import { RepairGuidanceError, safeRepairGuidanceError } from "./errors.js";
import { buildRepairGuidanceDirective } from "./directives.js";
import { extractRepairGuidanceInput, projectRepairGuidanceTurn } from "./input.js";
import {
  buildRepairGuidanceKnowledgeQuery,
  buildApprovedGuidancePlan,
  retrieveApprovedGuidance,
} from "./knowledge.js";
import {
  advanceRepairGuidanceVersion,
  applyRepairGuidanceInput,
  assertRepairGuidanceState,
  buildGuidanceEscalationPlan,
  createInitialRepairGuidanceWorkflowState,
  isRepairGuidanceExpired,
  isRepairGuidanceTerminal,
  touchRepairGuidanceState,
} from "./state.js";

const GUIDANCE_GRAPH_STATE = new StateSchema({
  workflow: repairGuidanceStateSchema,
  latestTurn: new UntrackedValue(normalizedTurnSchema),
  entry: new UntrackedValue(),
});

function emptySafetyPlan(state, reasonCodes) {
  return buildGuidanceEscalationPlan({
    safetyLevel: state.safety.level,
    reasonCodes,
    policyVersion: state.flowVersion,
  });
}

function determineNextRequirement(state, context) {
  let next = assertRepairGuidanceState(state.workflow);
  if (isRepairGuidanceExpired(next, context.clock)) {
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "expired",
        nextAction: "GUIDANCE_FLOW_EXPIRED",
        nextStep: "WAIT",
        safeErrorCode: "REPAIR_GUIDANCE_FLOW_EXPIRED",
        guidancePlan: null,
        approvedSources: [],
        knowledgeQuery: null,
      }),
    };
  }
  if (isRepairGuidanceTerminal(next)) return { workflow: next };
  if (next.safety.level === "urgent") {
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "retrieving_guidance",
        nextAction: "SHOW_APPROVED_SAFETY_WARNING",
        nextStep: "RETRIEVE",
        knowledgeQuery: buildRepairGuidanceKnowledgeQuery({
          deviceScope: next.evidence.deviceCategory,
          issueScope: next.evidence.issueScope,
          language: next.language || context.config.defaultLocale,
          safetyLevel: "urgent",
        }),
      }),
    };
  }
  if (next.safety.level === "unknown") {
    if (next.clarificationCount >= context.config.maxClarifications) {
      return {
        workflow: touchRepairGuidanceState(next, context.clock, {
          status: "escalation_required",
          nextAction: "STOP_USE_AND_ESCALATE",
          nextStep: "WAIT",
          guidancePlan: emptySafetyPlan(next, ["SAFETY_STATE_UNCLEAR"]),
          approvedSources: [],
          knowledgeQuery: null,
        }),
      };
    }
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "awaiting_safety_clarification",
        nextAction: "ASK_SAFETY_CLARIFICATION",
        nextStep: "WAIT",
        clarificationCount: next.clarificationCount + 1,
        safeErrorCode: null,
      }),
    };
  }
  if (next.safety.highRiskRequest) {
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "escalation_required",
        nextAction: "STOP_USE_AND_ESCALATE",
        nextStep: "WAIT",
        guidancePlan: emptySafetyPlan(next, ["UNSUPPORTED_HIGH_RISK_REQUEST"]),
        approvedSources: [],
        knowledgeQuery: null,
      }),
    };
  }
  if (!next.evidence.deviceCategory) {
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "awaiting_device",
        nextAction: "ASK_DEVICE_CATEGORY",
        nextStep: "WAIT",
        safeErrorCode: null,
      }),
    };
  }
  if (!next.evidence.issueScope) {
    return {
      workflow: touchRepairGuidanceState(next, context.clock, {
        status: "awaiting_symptom",
        nextAction: "ASK_SYMPTOM_CLARIFICATION",
        nextStep: "WAIT",
        safeErrorCode: null,
      }),
    };
  }
  return {
    workflow: touchRepairGuidanceState(next, context.clock, {
      status: "retrieving_guidance",
      nextAction: "SHOW_APPROVED_GUIDANCE",
      nextStep: "RETRIEVE",
      knowledgeQuery: buildRepairGuidanceKnowledgeQuery({
        deviceScope: next.evidence.deviceCategory,
        issueScope: next.evidence.issueScope,
        language: next.language || context.config.defaultLocale,
        safetyLevel: "none",
      }),
    }),
  };
}

function safeFailure(state, clock, errorCode = "REPAIR_GUIDANCE_SAFE_FAILURE") {
  return touchRepairGuidanceState(state, clock, {
    status: "failed",
    nextAction: "SAFE_FAILURE",
    nextStep: "WAIT",
    safeErrorCode: errorCode,
    guidancePlan: null,
    approvedSources: [],
    knowledgeQuery: null,
  });
}

async function retrieveGuidance(state, context) {
  const current = assertRepairGuidanceState(state.workflow);
  if (current.status !== "retrieving_guidance" || !current.knowledgeQuery) return { workflow: current };
  try {
    const result = await retrieveApprovedGuidance({
      knowledgeGateway: context.knowledgeGateway,
      query: current.knowledgeQuery,
      now: context.clock(),
      timeoutMs: context.config.timeoutMs,
    });
    if (!result.found) {
      const safety = current.safety.level !== "none";
      const reason = safety ? ["SAFETY_STATE_UNCLEAR", "APPROVED_GUIDANCE_MISSING"] : ["APPROVED_GUIDANCE_MISSING"];
      return {
        workflow: touchRepairGuidanceState(current, context.clock, {
          status: "escalation_required",
          nextAction: safety ? "STOP_USE_AND_ESCALATE" : "GUIDANCE_NOT_AVAILABLE",
          nextStep: "WAIT",
          guidancePlan: emptySafetyPlan(current, reason),
          approvedSources: [],
          knowledgeQuery: current.knowledgeQuery,
          safeErrorCode: null,
        }),
      };
    }
    const sourceKind = result.reference.category === "structured_policy" ? "approved_policy" : "approved_knowledge";
    const source = { sourceKind, reference: result.reference };
    const safety = current.safety.level === "urgent";
    const plan = buildApprovedGuidancePlan({
      reference: result.reference,
      safetyLevel: current.safety.level,
      flowVersion: current.flowVersion,
      generatedEvidence: current.evidence.generatedObservations.length > 0,
      requiresEscalation: safety,
      reasonCodes: safety ? ["URGENT_SAFETY_SIGNAL"] : [],
    });
    return {
      workflow: advanceRepairGuidanceVersion(current, context.clock, {
        status: safety ? "escalation_required" : "ready",
        nextAction: safety ? "STOP_USE_AND_ESCALATE" : "SHOW_APPROVED_GUIDANCE",
        nextStep: "WAIT",
        approvedSources: [source],
        guidancePlan: plan,
        safeErrorCode: null,
      }),
    };
  } catch (error) {
    const safe = safeRepairGuidanceError(error, "REPAIR_GUIDANCE_KNOWLEDGE_FAILED");
    return { workflow: safeFailure(current, context.clock, safe.code) };
  }
}

function routeNext(state) {
  return state.workflow.nextStep === "RETRIEVE" ? "retrieve_approved_guidance" : END;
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

export function createRepairGuidanceGraph({ knowledgeGateway, checkpointer = false, config, clock = () => new Date() } = {}) {
  if (!config?.enabled) throw new RepairGuidanceError("REPAIR_GUIDANCE_DISABLED", "The repair guidance flow is disabled.", { category: "unsupported" });
  if (!knowledgeGateway || typeof knowledgeGateway.getApprovedGuidance !== "function") {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_GATEWAY_REQUIRED", "The enabled repair guidance flow requires the Knowledge Gateway.", { category: "dependency" });
  }
  const context = { knowledgeGateway, config, clock };
  const graph = new StateGraph(GUIDANCE_GRAPH_STATE)
    .addNode("load_or_create_repair_guidance_state", async (state) => {
      const entry = state.entry || {};
      if (state.workflow) {
        const existing = assertRepairGuidanceState(state.workflow);
        if (entry.conversationId && existing.conversationId !== entry.conversationId) throw new RepairGuidanceError("REPAIR_GUIDANCE_CONVERSATION_MISMATCH", "The guidance workflow conversation does not match the turn.", { category: "authorization" });
        return { workflow: existing };
      }
      if (!entry.conversationId) throw new RepairGuidanceError("REPAIR_GUIDANCE_CHECKPOINT_MISSING", "No repair guidance workflow checkpoint exists for this conversation.", { category: "not_found" });
      return { workflow: createInitialRepairGuidanceWorkflowState({ conversationId: entry.conversationId, flowVersion: config.flowVersion, inactivityTtlMs: config.inactivityTtlMs, clock }) };
    })
    .addNode("apply_latest_repair_guidance_turn", async (state) => {
      if (!state.latestTurn) throw new RepairGuidanceError("REPAIR_GUIDANCE_TURN_REQUIRED", "A normalized turn is required.", { category: "validation" });
      const input = extractRepairGuidanceInput(projectRepairGuidanceTurn(state.latestTurn, { maxInputChars: config.maxInputChars }));
      if (input.conversationId !== state.workflow.conversationId) throw new RepairGuidanceError("REPAIR_GUIDANCE_CONVERSATION_MISMATCH", "The repair guidance workflow conversation does not match the turn.", { category: "authorization" });
      return { workflow: applyRepairGuidanceInput(state.workflow, input, { clock, maxSourceTurns: config.maxSourceTurns, maxCorrections: config.maxCorrections }) };
    })
    .addNode("determine_repair_guidance_requirement", async (state) => determineNextRequirement(state, context))
    .addNode("retrieve_approved_guidance", async (state) => retrieveGuidance(state, context))
    .addEdge(START, "load_or_create_repair_guidance_state")
    .addEdge("load_or_create_repair_guidance_state", "apply_latest_repair_guidance_turn")
    .addEdge("apply_latest_repair_guidance_turn", "determine_repair_guidance_requirement")
    .addConditionalEdges("determine_repair_guidance_requirement", routeNext)
    .addEdge("retrieve_approved_guidance", "determine_repair_guidance_requirement")
    .compile({ checkpointer: fixedNamespaceCheckpointer(checkpointer, GUIDANCE_CHECKPOINT_NAMESPACE) });
  return createSafeGraphExport(graph);
}

function checkpointConfig(conversationId) {
  return { configurable: { thread_id: deriveThreadId(conversationId), checkpoint_ns: "" } };
}

function safeOutput(state) {
  const parsed = assertRepairGuidanceState(state);
  return Object.freeze({
    ok: !["failed", "expired"].includes(parsed.status),
    state: parsed,
    directive: buildRepairGuidanceDirective(parsed),
  });
}

/** Deterministic direct executor; approved knowledge remains authoritative. */
export async function advanceRepairGuidanceWorkflow({ normalizedTurn, previousState = null, workflowId, knowledgeGateway, config, clock = () => new Date() } = {}) {
  if (!config?.enabled || typeof knowledgeGateway?.getApprovedGuidance !== "function") throw new RepairGuidanceError("REPAIR_GUIDANCE_FLOW_DISABLED", "The guidance flow is unavailable.");
  const turn = normalizedTurnSchema.parse(normalizedTurn);
  let workflow = previousState ? assertRepairGuidanceState(previousState)
    : createInitialRepairGuidanceWorkflowState({ conversationId: turn.conversationId, workflowId: workflowId || turn.id, flowVersion: config.flowVersion, inactivityTtlMs: config.inactivityTtlMs, clock });
  if (workflow.conversationId !== turn.conversationId) throw new RepairGuidanceError("REPAIR_GUIDANCE_CONVERSATION_MISMATCH", "The guidance workflow does not match this conversation.");
  const context = { knowledgeGateway, config, clock };
  workflow = applyRepairGuidanceInput(workflow, extractRepairGuidanceInput(projectRepairGuidanceTurn(turn, { maxInputChars: config.maxInputChars })), { clock, maxSourceTurns: config.maxSourceTurns, maxCorrections: config.maxCorrections });
  for (let index = 0; index < 4; index++) {
    workflow = determineNextRequirement({ workflow, latestTurn: turn }, context).workflow;
    if (workflow.nextStep === "WAIT") return safeOutput(workflow);
    if (workflow.nextStep !== "RETRIEVE") break;
    workflow = (await retrieveGuidance({ workflow, latestTurn: turn }, context)).workflow;
  }
  throw new RepairGuidanceError("REPAIR_GUIDANCE_STEP_LIMIT", "The guidance flow exceeded its step limit.");
}

export function createRepairGuidanceFlow({ knowledgeGateway, checkpointer = false, config, clock = () => new Date() } = {}) {
  const flowConfig = config || { enabled: false };
  const graph = createRepairGuidanceGraph({ knowledgeGateway, checkpointer, config: flowConfig, clock });
  const localStates = new Map();
  const persistent = Boolean(checkpointer && checkpointer !== false && checkpointer !== true);

  async function readWorkflow(conversationId) {
    const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
    if (!persistent) return localStates.get(normalizedConversationId) || null;
    const snapshot = await graph.getState(checkpointConfig(normalizedConversationId));
    return snapshot?.values?.workflow ? assertRepairGuidanceState(snapshot.values.workflow) : null;
  }

  async function run(input, conversationId, initial) {
    const normalizedConversationId = assertInternalUuid(conversationId, "conversationId");
    const existing = await readWorkflow(normalizedConversationId);
    if (!initial && !existing) throw new RepairGuidanceError("REPAIR_GUIDANCE_CHECKPOINT_MISSING", "No repair guidance workflow checkpoint exists for this conversation.", { category: "not_found" });
    let workflow = existing;
    if (initial && (!existing || (isRepairGuidanceTerminal(existing) && existing.lastAppliedTurnId !== input.id))) {
      workflow = createInitialRepairGuidanceWorkflowState({ conversationId: normalizedConversationId, flowVersion: flowConfig.flowVersion || REPAIR_GUIDANCE_FLOW_VERSION, inactivityTtlMs: flowConfig.inactivityTtlMs, clock });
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
    checkpointNamespace: GUIDANCE_CHECKPOINT_NAMESPACE,
    async start({ normalizedTurn, intentClassification, explicitRepairGuidanceInvocation = false } = {}) {
      const parsedTurn = normalizedTurnSchema.parse(normalizedTurn);
      const classification = intentClassifierResultSchema.safeParse(intentClassification);
      if (!explicitRepairGuidanceInvocation && (!classification.success || classification.data.intent !== "repair_guidance" || classification.data.requiresClarification)) {
        throw new RepairGuidanceError("REPAIR_GUIDANCE_INTENT_REQUIRED", "A trusted repair guidance intent or explicit internal invocation is required.", { category: "authorization" });
      }
      return run(parsedTurn, parsedTurn.conversationId, true);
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

export const repairGuidanceGraphMetadata = Object.freeze({
  name: "ifixnow_repair_guidance",
  version: REPAIR_GUIDANCE_FLOW_VERSION,
  checkpointNamespace: GUIDANCE_CHECKPOINT_NAMESPACE,
  deterministic: true,
  modelProvider: "not_applicable",
});

export { REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES };
