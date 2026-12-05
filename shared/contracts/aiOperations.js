import { z } from "zod";
import { isoTimestamp } from "./common.js";

const count = z.number().int().nonnegative();
const safeCode = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
const generation = z.string().regex(/^(0|[1-9][0-9]{0,15})$/).refine(value => Number.isSafeInteger(Number(value)));
const status = z.enum(["active","paused_for_human","blocked","closed"]);
const workflowType = z.enum(["booking","status","repair_guidance","escalation_follow_up","conversation"]);
const failureKind=z.enum(["turn","outbox","media","escalation","operator_notification"]);
const failureRevision=z.string().max(128).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z:(failed|dead_letter):[a-z_]+$/);
const counts = z.array(z.strictObject({state:safeCode,count})).max(20);
export const aiOperationsOverviewSchema = z.strictObject({
  fixtureEnabled:z.boolean(),
  worker:z.enum(["healthy","degraded","stopped"]),
  components:z.array(z.strictObject({name:z.enum(["postgres","redis","turn_assembly","outbox","telegram_fixture","sdk_worker","media_processing"]),status:z.enum(["healthy","degraded","disabled","stopped","unavailable","configured"])})).length(7),
  turns:counts,
  outbox:counts,
  escalations:counts,
  conversations:z.array(z.strictObject({
    conversationId:z.string().uuid(),status,generation,requiresBookingReview:z.boolean(),bookingReviewTurnIds:z.array(z.string().uuid()).max(50),consent:z.enum(["pending","granted","withdrawn","unknown","renewal_required"]),
    updatedAt:isoTimestamp,
  })).max(50),
  drafts:z.array(z.strictObject({conversationId:z.string().uuid(),workflowId:z.string().uuid(),status:z.enum(["collecting","awaiting_clarification","awaiting_confirmation","creating_booking","completed","cancelled","failed"]),scopeMatches:z.boolean(),updatedAt:isoTimestamp,inactivityDeadline:isoTimestamp})).max(50),
  failures:z.array(z.strictObject({
    kind:failureKind,recordId:z.string().uuid(),conversationId:z.string().uuid(),
    category:z.enum(["consent_or_takeover","booking_review_required","execution_exhausted","turn_failure","ambiguous_submission","delivery_failure","media_failure","operator_failure"]),
    state:z.enum(["failed","dead_letter"]),updatedAt:isoTimestamp,revision:failureRevision,reviewedAt:isoTimestamp.nullable(),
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
  expectedStatus:z.enum(["active","paused_for_human"]),expectedGeneration:generation,
}).superRefine((value,ctx)=>{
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

export const aiFailureReviewActionSchema=z.strictObject({
  operationId:z.string().uuid(),kind:failureKind,recordId:z.string().uuid(),expectedRevision:failureRevision,
});
export const aiFailureReviewResultSchema=z.strictObject({
  operationId:z.string().uuid(),kind:failureKind,recordId:z.string().uuid(),revision:failureRevision,reviewedAt:isoTimestamp,duplicate:z.boolean(),
});

export const aiBookingReviewActionSchema=z.strictObject({operationId:z.string().uuid(),sourceTurnId:z.string().uuid(),expectedGeneration:generation,outcome:z.enum(["created","not_created"])});
export const aiBookingReviewResultSchema=z.strictObject({sourceTurnId:z.string().uuid(),outcome:z.enum(["created","not_created"]),duplicate:z.boolean()});

const humanText=z.string().trim().min(1).max(1000).refine(value=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value));
const epoch=z.string().regex(/^[1-9][0-9]{0,15}$/).refine(value=>Number.isSafeInteger(Number(value)));
export const aiHumanReplyActionSchema=z.strictObject({operationId:z.string().uuid(),expectedGeneration:generation,expectedConsentEpoch:epoch,text:humanText});
export const aiHumanReplyResultSchema=z.strictObject({outboxId:z.string().uuid(),duplicate:z.boolean()});
export const aiHumanMessageViewSchema=z.strictObject({generation,consentEpoch:epoch,messages:z.array(z.strictObject({id:z.string().uuid(),direction:z.enum(["inbound","outbound"]),text:z.string().max(4096),deliveryState:z.enum(["received","pending","processing","sent","delivered","read","failed","dead_letter","unknown"]),createdAt:isoTimestamp})).max(30)});
