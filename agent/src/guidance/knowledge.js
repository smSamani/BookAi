import { approvedGuidanceGatewayResultSchema } from "../../../shared/contracts/repairGuidance.js";
import {
  REPAIR_GUIDANCE_DEVICE_CATEGORIES,
  REPAIR_GUIDANCE_FLOW_VERSION,
  REPAIR_GUIDANCE_SCOPES as GUIDANCE_SCOPES,
  repairGuidancePlanSchema,
} from "../../../shared/contracts/repairGuidance.js";
import { RepairGuidanceError } from "./errors.js";

export const REPAIR_GUIDANCE_KNOWLEDGE_KEYS = Object.freeze({
  screen_damage: "repair.guidance.screen-damage",
  display_problem: "repair.guidance.display-problem",
  power_problem: "repair.guidance.power-problem",
  charging_problem: "repair.guidance.charging-problem",
  battery_problem: "repair.guidance.battery-problem",
  overheating: "repair.guidance.overheating",
  liquid_exposure: "repair.guidance.liquid-exposure",
  physical_damage: "repair.guidance.physical-damage",
  data_preparation: "repair.guidance.data-preparation",
  repair_preparation: "repair.guidance.repair-preparation",
  unknown_device_problem: "repair.guidance.unknown-device-problem",
});

export const REPAIR_GUIDANCE_POLICY_KEYS = Object.freeze({
  urgent: "repair.policy.safety-urgent",
  clarification: "repair.policy.safety-clarification",
});

const CONTENT_FIELDS = new Set(["title", "summary", "question", "answer", "body", "disclaimer", "paragraphs", "bullets", "policy_items"]);

function sourceReference(guidance) {
  const contentFields = guidance.category === "structured_policy"
    ? ["policy_items"]
    : Object.keys(guidance.content || {}).filter((key) => CONTENT_FIELDS.has(key));
  return {
    knowledgeKey: guidance.knowledgeKey,
    category: guidance.category,
    locale: guidance.locale,
    versionNumber: guidance.versionNumber,
    effectiveAt: new Date(guidance.effectiveAt).toISOString(),
    expiresAt: guidance.expiresAt ? new Date(guidance.expiresAt).toISOString() : null,
    contentFields: contentFields.length ? contentFields : ["body"],
  };
}

export function buildRepairGuidanceKnowledgeQuery({ deviceScope, issueScope, language, safetyLevel }) {
  const normalizedLanguage = language || "en";
  const requestedKeys = safetyLevel === "urgent"
    ? [REPAIR_GUIDANCE_POLICY_KEYS.urgent]
    : safetyLevel === "unknown"
      ? [REPAIR_GUIDANCE_POLICY_KEYS.clarification]
      : [REPAIR_GUIDANCE_KNOWLEDGE_KEYS[issueScope] || REPAIR_GUIDANCE_KNOWLEDGE_KEYS.unknown_device_problem];
  return {
    categoryCodes: requestedKeys[0].startsWith("repair.policy") ? ["structured_policy"] : ["approved_guidance"],
    deviceScope: REPAIR_GUIDANCE_DEVICE_CATEGORIES.includes(deviceScope) ? deviceScope : null,
    issueScope: GUIDANCE_SCOPES.includes(issueScope) ? issueScope : null,
    language: normalizedLanguage,
    queryVersion: REPAIR_GUIDANCE_FLOW_VERSION,
    requestedKeys,
  };
}

function assertTemporal(guidance, now) {
  const at = new Date(now);
  const effective = new Date(guidance.effectiveAt);
  const expires = guidance.expiresAt ? new Date(guidance.expiresAt) : null;
  if (Number.isNaN(at.getTime()) || Number.isNaN(effective.getTime()) || (expires && Number.isNaN(expires.getTime()))) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_INVALID", "The approved guidance timestamps are invalid.", { category: "dependency" });
  }
  if (effective > at || (expires && expires <= at)) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_NOT_ACTIVE", "The approved guidance is outside its effective window.", { category: "dependency" });
  }
}

export function validateApprovedGuidanceResult(result, { expectedKey, locale, now = new Date(), expectedCategory } = {}) {
  const parsed = approvedGuidanceGatewayResultSchema.safeParse(result);
  if (!parsed.success) throw new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_INVALID", "The Knowledge Gateway result is invalid.", { category: "dependency", cause: parsed.error });
  if (!parsed.data.found || parsed.data.status !== "found" || !parsed.data.guidance) return { found: false, status: parsed.data.status };
  const guidance = parsed.data.guidance;
  if (guidance.knowledgeKey !== expectedKey || guidance.locale !== locale || (expectedCategory && guidance.category !== expectedCategory)) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_SCOPE_INVALID", "The Knowledge Gateway returned content outside the fixed query scope.", { category: "dependency" });
  }
  if (guidance.category === "faq" || guidance.contentType !== guidance.category) {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_CATEGORY_INVALID", "Only approved guidance or structured policy content is permitted.", { category: "dependency" });
  }
  assertTemporal(guidance, now);
  const reference = sourceReference(guidance);
  return { found: true, status: "found", guidance, reference };
}

export async function retrieveApprovedGuidance({ knowledgeGateway, query, now = new Date(), timeoutMs = 30_000 } = {}) {
  if (!knowledgeGateway || typeof knowledgeGateway.getApprovedGuidance !== "function") {
    throw new RepairGuidanceError("REPAIR_GUIDANCE_GATEWAY_REQUIRED", "The Knowledge Gateway is required for repair guidance.", { category: "dependency" });
  }
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new RepairGuidanceError("REPAIR_GUIDANCE_KNOWLEDGE_TIMEOUT", "The Knowledge Gateway request timed out.", { retryable: true, category: "dependency" })), timeoutMs);
  });
  try {
    const operation = (async () => {
      const results = [];
      for (const key of query.requestedKeys) {
        const result = await knowledgeGateway.getApprovedGuidance({ knowledgeKey: key, locale: query.language, now });
        const expectedCategory = key.startsWith("repair.policy") ? "structured_policy" : "approved_guidance";
        const validated = validateApprovedGuidanceResult(result, { expectedKey: key, locale: query.language, now, expectedCategory });
        results.push(validated);
        if (validated.found) break;
      }
      return results.find((result) => result.found) || results[0] || { found: false, status: "not_found" };
    })();
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function planContentFields(reference) {
  return reference.contentFields.filter((field) => CONTENT_FIELDS.has(field));
}

export function buildApprovedGuidancePlan({ reference, safetyLevel = "none", flowVersion = REPAIR_GUIDANCE_FLOW_VERSION, generatedEvidence = false, requiresEscalation = false, reasonCodes = [] } = {}) {
  const isPolicy = reference.category === "structured_policy";
  const plan = {
    summaryCode: isPolicy ? "APPROVED_SAFETY_POLICY" : "APPROVED_REPAIR_GUIDANCE",
    safetyLevel,
    steps: [{
      stepCode: isPolicy ? "APPROVED_SAFETY_POLICY" : "APPROVED_GUIDANCE",
      type: isPolicy ? "approved_stop_action" : "approved_information",
      source: reference,
      contentFields: planContentFields(reference),
    }],
    avoidActions: ["NO_DIAGNOSIS", "NO_DISASSEMBLY", "NO_BATTERY_OPENING", "NO_ELECTRICAL_REPAIR", "NO_PRICE_OR_WARRANTY", "NO_PART_OR_TIME_PROMISE", "NO_SAFETY_CERTIFICATION"],
    uncertaintyCodes: generatedEvidence ? ["CUSTOMER_REPORT_UNVERIFIED", "TRANSCRIPT_MAY_BE_INACCURATE", "IMAGE_OBSERVATION_LIMITED"] : ["INTERNAL_DAMAGE_NOT_ASSESSABLE"],
    escalation: { required: requiresEscalation, reasonCodes: requiresEscalation ? [...new Set(reasonCodes)] : [] },
    sourceReferences: [reference],
    policyVersion: flowVersion,
    guidanceVersion: `${reference.knowledgeKey}.v${reference.versionNumber}`,
  };
  return repairGuidancePlanSchema.parse(plan);
}
