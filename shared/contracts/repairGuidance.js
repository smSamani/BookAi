import { z } from "zod";
import { approvedGuidanceResponseSchema, KNOWLEDGE_LOCALES } from "./knowledge.js";

export const REPAIR_GUIDANCE_FLOW_VERSION = "repair-guidance-flow-v1";

export const REPAIR_GUIDANCE_WORKFLOW_STATUSES = Object.freeze([
  "collecting",
  "awaiting_device",
  "awaiting_symptom",
  "awaiting_safety_clarification",
  "retrieving_guidance",
  "ready",
  "escalation_required",
  "cancelled",
  "failed",
  "expired",
]);

export const REPAIR_GUIDANCE_NEXT_ACTIONS = Object.freeze([
  "ASK_DEVICE_CATEGORY",
  "ASK_SYMPTOM_CLARIFICATION",
  "ASK_SAFETY_CLARIFICATION",
  "SHOW_APPROVED_GUIDANCE",
  "SHOW_APPROVED_SAFETY_WARNING",
  "STOP_USE_AND_ESCALATE",
  "TECHNICIAN_INSPECTION_REQUIRED",
  "GUIDANCE_NOT_AVAILABLE",
  "UNSUPPORTED_GUIDANCE_REQUEST",
  "GUIDANCE_FLOW_CANCELLED",
  "GUIDANCE_FLOW_EXPIRED",
  "SAFE_FAILURE",
]);

export const REPAIR_GUIDANCE_INTERNAL_STEPS = Object.freeze(["WAIT", "RETRIEVE"]);

export const REPAIR_GUIDANCE_EVIDENCE_TRUST_LEVELS = Object.freeze([
  "customer_explicit",
  "generated_transcript",
  "generated_image_observation",
  "approved_knowledge",
  "approved_policy",
]);

export const REPAIR_GUIDANCE_EVIDENCE_KINDS = Object.freeze([
  "text",
  "caption",
  "voice_transcript",
  "image_description",
  "document_metadata",
  "reply_reference",
  "unknown_media",
]);

export const REPAIR_GUIDANCE_DEVICE_CATEGORIES = Object.freeze([
  "phone",
  "tablet",
  "laptop",
  "other",
  "unknown",
]);

export const REPAIR_GUIDANCE_SCOPES = Object.freeze([
  "screen_damage",
  "display_problem",
  "power_problem",
  "charging_problem",
  "battery_problem",
  "overheating",
  "liquid_exposure",
  "physical_damage",
  "data_preparation",
  "repair_preparation",
  "unknown_device_problem",
]);

export const REPAIR_GUIDANCE_SAFETY_LEVELS = Object.freeze(["none", "caution", "urgent", "unknown"]);

export const REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES = Object.freeze([
  "BATTERY_SWELLING_REPORTED",
  "SMOKE_REPORTED",
  "FIRE_REPORTED",
  "BURNING_SMELL_REPORTED",
  "EXTREME_HEAT_REPORTED",
  "SPARKING_REPORTED",
  "ELECTRIC_SHOCK_REPORTED",
  "EXPOSED_BATTERY_REPORTED",
  "LIQUID_WITH_POWER_REPORTED",
  "DAMAGED_MAINS_EQUIPMENT_REPORTED",
  "SAFETY_STATE_UNCLEAR",
]);

export const REPAIR_GUIDANCE_STEP_TYPES = Object.freeze([
  "approved_information",
  "approved_safe_check",
  "approved_preparation_step",
  "approved_stop_action",
  "approved_escalation_action",
]);

export const REPAIR_GUIDANCE_CONTENT_FIELDS = Object.freeze([
  "title",
  "summary",
  "question",
  "answer",
  "body",
  "disclaimer",
  "paragraphs",
  "bullets",
  "policy_items",
]);

export const REPAIR_GUIDANCE_SUMMARY_CODES = Object.freeze([
  "APPROVED_REPAIR_GUIDANCE",
  "APPROVED_SAFETY_POLICY",
  "GUIDANCE_UNAVAILABLE",
  "UNSUPPORTED_GUIDANCE",
  "CLARIFICATION_REQUIRED",
]);

export const REPAIR_GUIDANCE_AVOID_ACTION_CODES = Object.freeze([
  "NO_DIAGNOSIS",
  "NO_DISASSEMBLY",
  "NO_BATTERY_OPENING",
  "NO_ELECTRICAL_REPAIR",
  "NO_PRICE_OR_WARRANTY",
  "NO_PART_OR_TIME_PROMISE",
  "NO_SAFETY_CERTIFICATION",
]);

export const REPAIR_GUIDANCE_UNCERTAINTY_CODES = Object.freeze([
  "CUSTOMER_REPORT_UNVERIFIED",
  "TRANSCRIPT_MAY_BE_INACCURATE",
  "IMAGE_OBSERVATION_LIMITED",
  "INTERNAL_DAMAGE_NOT_ASSESSABLE",
  "TECHNICIAN_INSPECTION_REQUIRED",
]);

export const REPAIR_GUIDANCE_ESCALATION_REASON_CODES = Object.freeze([
  "URGENT_SAFETY_SIGNAL",
  "SAFETY_STATE_UNCLEAR",
  "UNSUPPORTED_HIGH_RISK_REQUEST",
  "APPROVED_GUIDANCE_MISSING",
  "CONTRADICTORY_EVIDENCE",
  "CUSTOMER_REQUESTED_HUMAN",
  "TECHNICIAN_INSPECTION_REQUIRED",
]);

const UUID = z.string().uuid();
const ISO_TIMESTAMP = z.iso.datetime({ offset: true });
const SAFE_CODE = z.string().regex(/^[A-Z][A-Z0-9_.-]{1,79}$/);
const SAFE_VERSION = z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/);
const KNOWLEDGE_KEY = z.string().regex(/^repair\.(?:guidance|policy)\.[a-z0-9-]{1,80}$/);
const LANGUAGE = z.enum(KNOWLEDGE_LOCALES);
const statusSchema = z.enum(REPAIR_GUIDANCE_WORKFLOW_STATUSES);
const actionSchema = z.enum(REPAIR_GUIDANCE_NEXT_ACTIONS);
const stepSchema = z.enum(REPAIR_GUIDANCE_INTERNAL_STEPS);
const trustSchema = z.enum(REPAIR_GUIDANCE_EVIDENCE_TRUST_LEVELS);
const evidenceKindSchema = z.enum(REPAIR_GUIDANCE_EVIDENCE_KINDS);
const deviceSchema = z.enum(REPAIR_GUIDANCE_DEVICE_CATEGORIES);
const scopeSchema = z.enum(REPAIR_GUIDANCE_SCOPES);
const safetyLevelSchema = z.enum(REPAIR_GUIDANCE_SAFETY_LEVELS);
const signalSchema = z.enum(REPAIR_GUIDANCE_SAFETY_SIGNAL_CODES);
const stepTypeSchema = z.enum(REPAIR_GUIDANCE_STEP_TYPES);
const contentFieldSchema = z.enum(REPAIR_GUIDANCE_CONTENT_FIELDS);
const summarySchema = z.enum(REPAIR_GUIDANCE_SUMMARY_CODES);
const avoidActionSchema = z.enum(REPAIR_GUIDANCE_AVOID_ACTION_CODES);
const uncertaintySchema = z.enum(REPAIR_GUIDANCE_UNCERTAINTY_CODES);
const escalationReasonSchema = z.enum(REPAIR_GUIDANCE_ESCALATION_REASON_CODES);

export const guidanceFieldSourceSchema = z.strictObject({
  trust: trustSchema,
  sourceTurnId: UUID,
  recordedAt: ISO_TIMESTAMP,
});

export const guidanceEvidenceClaimSchema = z.strictObject({
  id: UUID,
  sourceTurnId: UUID,
  sourcePartId: UUID,
  trust: trustSchema,
  kind: evidenceKindSchema,
  text: z.string().trim().min(1).max(2_000),
});

export const guidanceEvidenceSchema = z.strictObject({
  deviceCategory: deviceSchema.nullable(),
  deviceCategorySource: guidanceFieldSourceSchema.nullable(),
  deviceText: z.string().trim().max(240).nullable(),
  issueScope: scopeSchema.nullable(),
  issueScopeSource: guidanceFieldSourceSchema.nullable(),
  customerSymptoms: z.array(guidanceEvidenceClaimSchema).max(16),
  generatedObservations: z.array(guidanceEvidenceClaimSchema).max(16),
  customerQuestions: z.array(guidanceEvidenceClaimSchema).max(16),
});

export const guidanceSafetySchema = z.strictObject({
  level: safetyLevelSchema,
  signalCodes: z.array(signalSchema).max(11),
  clarificationRequired: z.boolean(),
  highRiskRequest: z.boolean(),
});

export const guidanceKnowledgeQuerySchema = z.strictObject({
  categoryCodes: z.array(z.enum(["approved_guidance", "structured_policy"])).min(1).max(2),
  deviceScope: deviceSchema.nullable(),
  issueScope: scopeSchema.nullable(),
  language: LANGUAGE,
  queryVersion: SAFE_VERSION,
  requestedKeys: z.array(KNOWLEDGE_KEY).min(1).max(4),
});

export const approvedGuidanceSourceReferenceSchema = z.strictObject({
  knowledgeKey: KNOWLEDGE_KEY,
  category: z.enum(["approved_guidance", "structured_policy"]),
  locale: LANGUAGE,
  versionNumber: z.number().int().positive().max(1_000_000),
  effectiveAt: ISO_TIMESTAMP,
  expiresAt: ISO_TIMESTAMP.nullable(),
  contentFields: z.array(contentFieldSchema).min(1).max(9),
});

export const approvedGuidanceSourceSchema = z.strictObject({
  sourceKind: z.enum(["approved_knowledge", "approved_policy"]),
  reference: approvedGuidanceSourceReferenceSchema,
});

export const guidanceStepSchema = z.strictObject({
  stepCode: SAFE_CODE,
  type: stepTypeSchema,
  source: approvedGuidanceSourceReferenceSchema,
  contentFields: z.array(contentFieldSchema).min(1).max(9),
});

export const repairGuidancePlanSchema = z.strictObject({
  summaryCode: summarySchema,
  safetyLevel: safetyLevelSchema,
  steps: z.array(guidanceStepSchema).max(8),
  avoidActions: z.array(avoidActionSchema).max(7),
  uncertaintyCodes: z.array(uncertaintySchema).max(5),
  escalation: z.strictObject({
    required: z.boolean(),
    reasonCodes: z.array(escalationReasonSchema).max(7),
  }),
  sourceReferences: z.array(approvedGuidanceSourceReferenceSchema).max(8),
  policyVersion: SAFE_VERSION,
  guidanceVersion: SAFE_VERSION,
}).superRefine((value, context) => {
  const sources = new Set(value.sourceReferences.map((source) => `${source.knowledgeKey}:${source.locale}:${source.versionNumber}`));
  for (const [index, step] of value.steps.entries()) {
    const key = `${step.source.knowledgeKey}:${step.source.locale}:${step.source.versionNumber}`;
    if (!sources.has(key)) context.addIssue({ code: "custom", path: ["steps", index, "source"], message: "Every guidance step must reference an approved source." });
  }
  if (value.escalation.required && value.safetyLevel === "none" && value.escalation.reasonCodes.length === 0) {
    context.addIssue({ code: "custom", path: ["escalation", "reasonCodes"], message: "Escalation requires a safety level or an explicit reason." });
  }
});

export const repairGuidanceStateSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  threadId: z.string().regex(/^conv_[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  status: statusSchema,
  version: z.number().int().positive(),
  flowVersion: SAFE_VERSION,
  language: LANGUAGE.nullable(),
  sourceTurnIds: z.array(UUID).max(64),
  lastAppliedTurnId: UUID.nullable(),
  evidence: guidanceEvidenceSchema,
  safety: guidanceSafetySchema,
  knowledgeQuery: guidanceKnowledgeQuerySchema.nullable(),
  approvedSources: z.array(approvedGuidanceSourceSchema).max(8),
  guidancePlan: repairGuidancePlanSchema.nullable(),
  nextAction: actionSchema,
  nextStep: stepSchema,
  clarificationCount: z.number().int().nonnegative().max(8),
  correctionCount: z.number().int().nonnegative().max(8),
  safeErrorCode: SAFE_CODE.nullable(),
  createdAt: ISO_TIMESTAMP,
  updatedAt: ISO_TIMESTAMP,
  expiresAt: ISO_TIMESTAMP,
}).superRefine((value, context) => {
  const sourceKeys = new Set(value.approvedSources.map(({ reference }) => `${reference.knowledgeKey}:${reference.locale}:${reference.versionNumber}`));
  if (value.status === "ready" && !value.guidancePlan) context.addIssue({ code: "custom", path: ["guidancePlan"], message: "Ready guidance requires a plan." });
  if (value.status === "ready" && value.guidancePlan?.escalation.required) context.addIssue({ code: "custom", path: ["guidancePlan", "escalation"], message: "Ready guidance cannot require escalation." });
  if (value.status === "escalation_required" && value.guidancePlan && !value.guidancePlan.escalation.required) context.addIssue({ code: "custom", path: ["guidancePlan", "escalation"], message: "Escalation state requires an escalation plan." });
  if (["cancelled", "expired"].includes(value.status) && value.guidancePlan) context.addIssue({ code: "custom", path: ["guidancePlan"], message: "Cancelled and expired workflows cannot retain a plan." });
  for (const [index, source] of value.approvedSources.entries()) {
    const key = `${source.reference.knowledgeKey}:${source.reference.locale}:${source.reference.versionNumber}`;
    if (source.sourceKind === "approved_policy" && source.reference.category !== "structured_policy") context.addIssue({ code: "custom", path: ["approvedSources", index], message: "Policy sources must be structured policy content." });
    if (source.sourceKind === "approved_knowledge" && source.reference.category !== "approved_guidance") context.addIssue({ code: "custom", path: ["approvedSources", index], message: "Guidance sources must be approved guidance content." });
    if (sourceKeys.has(key) && value.approvedSources.findIndex((candidate) => `${candidate.reference.knowledgeKey}:${candidate.reference.locale}:${candidate.reference.versionNumber}` === key) !== index) context.addIssue({ code: "custom", path: ["approvedSources", index], message: "Approved sources must be unique." });
  }
});

export const repairGuidanceDirectiveSchema = z.strictObject({
  workflowId: UUID,
  conversationId: UUID,
  status: statusSchema,
  action: actionSchema,
  version: z.number().int().positive(),
  guidancePlan: repairGuidancePlanSchema.optional(),
  safetySignalCodes: z.array(signalSchema).max(11).optional(),
  escalationReasonCodes: z.array(escalationReasonSchema).max(7).optional(),
  errorCode: SAFE_CODE.optional(),
});

export function validateRepairGuidanceState(value) {
  return repairGuidanceStateSchema.parse(value);
}

export function validateRepairGuidancePlan(value) {
  return repairGuidancePlanSchema.parse(value);
}

export function validateRepairGuidanceDirective(value) {
  return repairGuidanceDirectiveSchema.parse(value);
}

export { approvedGuidanceResponseSchema as approvedGuidanceGatewayResultSchema };
