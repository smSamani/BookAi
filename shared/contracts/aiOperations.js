import { z } from "zod";
import { isoTimestamp } from "./common.js";

const count = z.number().int().nonnegative();
const safeCode = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const generation = z.string().regex(/^(0|[1-9][0-9]{0,15})$/).refine(value => Number.isSafeInteger(Number(value)));
const status = z.enum(["active","paused_for_human","blocked","closed"]);
const workflowType = z.enum(["booking","status","repair_guidance","escalation_follow_up"]);
const counts = z.array(z.strictObject({state:safeCode,count})).max(20);
export const aiOperationsOverviewSchema = z.strictObject({
  fixtureEnabled:z.boolean(),
  worker:z.enum(["healthy","degraded","stopped"]),
  components:z.array(z.strictObject({name:z.enum(["postgres","redis","turn_assembly","outbox","telegram_fixture","sdk_worker","media_processing"]),status:z.enum(["healthy","degraded","disabled","stopped","unavailable","configured"])})).length(7),
  turns:counts,
  outbox:counts,
  escalations:counts,
  conversations:z.array(z.strictObject({
    conversationId:z.string().uuid(),status,generation,requiresBookingReview:z.boolean(),consent:z.enum(["pending","granted","withdrawn","unknown"]),
    updatedAt:isoTimestamp,
  })).max(50),
  failures:z.array(z.strictObject({
    kind:z.enum(["turn","outbox","media","escalation","operator_notification"]),recordId:z.string().uuid(),conversationId:z.string().uuid(),
    category:z.enum(["consent_or_takeover","booking_review_required","execution_exhausted","turn_failure","ambiguous_submission","delivery_failure","media_failure","operator_failure"]),
    state:z.enum(["failed","dead_letter"]),updatedAt:isoTimestamp,
  })).max(50),
  runs:z.array(z.strictObject({
    runId:z.string().uuid(),conversationId:z.string().uuid(),sourceTurnId:z.string().uuid().nullable(),
    workflowType,workflowVersion:z.number().int().positive(),directive:safeCode,status:z.enum(["running","completed","failed","aborted"]),
    startedAt:isoTimestamp,durationMs:count.nullable(),errorCategory:safeCode.nullable(),
    nodePath:z.array(safeCode).max(32),
    decisionRoute:z.enum(["booking","status","repair_guidance","human_help","unknown"]).nullable(),
    classificationSource:z.enum(["rule","model","fallback"]).nullable(),
  })).max(50),
});
export const aiAutomationActionSchema=z.strictObject({
  operationId:z.string().uuid(),action:z.enum(["pause","release"]),
  expectedStatus:z.enum(["active","paused_for_human"]),expectedGeneration:generation,bookingReviewAcknowledged:z.boolean().default(false),
}).superRefine((value,ctx)=>{
  if(value.action==="pause"&&value.bookingReviewAcknowledged)ctx.addIssue({code:"custom",path:["bookingReviewAcknowledged"],message:"Booking review can only be acknowledged on release."});
  if((value.action==="pause")!==(value.expectedStatus==="active"))ctx.addIssue({code:"custom",path:["expectedStatus"],message:"Invalid expected status for action."});
});
export const aiAutomationResultSchema=z.strictObject({
  conversationId:z.string().uuid(),operationId:z.string().uuid(),status:z.enum(["active","paused_for_human"]),generation,duplicate:z.boolean(),
});

export const aiRouteLabRequestSchema=z.strictObject({
  scenario:z.enum(["missing_consent","human_takeover","human_request","sdk_status"]),
});
const labRoute=z.enum(["blocked","booking","status","repair_guidance","human_help","unknown"]);
export const aiRouteLabResultSchema=z.strictObject({
  scenario:aiRouteLabRequestSchema.shape.scenario,expectedRoute:labRoute,actualRoute:labRoute,
  modelInvocations:z.number().int().min(0).max(1),passed:z.boolean(),
});
