import type { z } from "zod";
export type AiConversationStatus = "active" | "paused_for_human" | "blocked" | "closed";
export type AiAutomationAction = {operationId:string;action:"pause"|"release";expectedStatus:"active"|"paused_for_human";expectedGeneration:string};
export type AiAutomationResult = {conversationId:string;operationId:string;status:"active"|"paused_for_human";generation:string;duplicate:boolean};
export type AiOperationalCount = {state:string;count:number};
export type AiFailureKind = "turn"|"outbox"|"media"|"escalation"|"operator_notification";
export type AiFailureReviewAction = {operationId:string;kind:AiFailureKind;recordId:string;expectedRevision:string};
export type AiFailureReviewResult = {operationId:string;kind:AiFailureKind;recordId:string;revision:string;reviewedAt:string;duplicate:boolean};
export interface AiOperationsOverview {
  fixtureEnabled:boolean;
  worker:"healthy"|"degraded"|"stopped";
  components:{name:"postgres"|"redis"|"turn_assembly"|"outbox"|"telegram_fixture"|"sdk_worker"|"media_processing";status:"healthy"|"degraded"|"disabled"|"stopped"|"unavailable"|"configured"}[];
  turns:AiOperationalCount[];
  outbox:AiOperationalCount[];
  escalations:AiOperationalCount[];
  conversations:{conversationId:string;status:AiConversationStatus;generation:string;requiresBookingReview:boolean;bookingReviewTurnIds:string[];consent:"pending"|"granted"|"withdrawn"|"unknown"|"renewal_required";updatedAt:string}[];
  drafts:{conversationId:string;workflowId:string;status:"collecting"|"awaiting_clarification"|"awaiting_confirmation"|"creating_booking"|"completed"|"cancelled"|"failed";scopeMatches:boolean;updatedAt:string;inactivityDeadline:string}[];
  failures:{kind:AiFailureKind;recordId:string;conversationId:string;category:"consent_or_takeover"|"booking_review_required"|"execution_exhausted"|"turn_failure"|"ambiguous_submission"|"delivery_failure"|"media_failure"|"operator_failure";state:"failed"|"dead_letter";updatedAt:string;revision:string;reviewedAt:string|null}[];
  runs:{runId:string;conversationId:string;sourceTurnId:string|null;workflowType:"booking"|"status"|"repair_guidance"|"escalation_follow_up"|"conversation";workflowVersion:number;directive:string;status:"running"|"completed"|"failed"|"aborted";startedAt:string;durationMs:number|null;errorCategory:string|null;nodePath:string[];decisionRoute:"booking"|"status"|"repair_guidance"|"human_help"|"unknown"|null;classificationSource:"rule"|"model"|"fallback"|null}[];
}
export declare const aiOperationsOverviewSchema:z.ZodType<AiOperationsOverview>;
export declare const aiAutomationActionSchema:z.ZodType<AiAutomationAction>;
export declare const aiAutomationResultSchema:z.ZodType<AiAutomationResult>;
export type AiRouteLabScenario = "missing_consent"|"human_takeover"|"human_request"|"sdk_status";
export interface AiRouteLabResult {scenario:AiRouteLabScenario;expectedRoute:string;actualRoute:string;modelInvocations:number;passed:boolean}
export declare const aiRouteLabRequestSchema:z.ZodType<{scenario:AiRouteLabScenario}>;
export declare const aiRouteLabResultSchema:z.ZodType<AiRouteLabResult>;
export declare const aiFailureReviewActionSchema:z.ZodType<AiFailureReviewAction>;
export declare const aiFailureReviewResultSchema:z.ZodType<AiFailureReviewResult>;

export type AiBookingReviewAction={operationId:string;sourceTurnId:string;expectedGeneration:string;outcome:"created"|"not_created"};
export type AiBookingReviewResult={sourceTurnId:string;outcome:"created"|"not_created";duplicate:boolean};
export declare const aiBookingReviewActionSchema:z.ZodType<AiBookingReviewAction>;
export declare const aiBookingReviewResultSchema:z.ZodType<AiBookingReviewResult>;

export type AiHumanReplyAction={operationId:string;expectedGeneration:string;expectedConsentEpoch:string;text:string};
export type AiHumanReplyResult={outboxId:string;duplicate:boolean};
export type AiHumanMessageView={generation:string;consentEpoch:string;messages:{id:string;direction:"inbound"|"outbound";text:string;deliveryState:"received"|"pending"|"processing"|"sent"|"delivered"|"read"|"failed"|"dead_letter"|"unknown";createdAt:string}[]};
export declare const aiHumanReplyActionSchema:z.ZodType<AiHumanReplyAction>;
export declare const aiHumanReplyResultSchema:z.ZodType<AiHumanReplyResult>;
export declare const aiHumanMessageViewSchema:z.ZodType<AiHumanMessageView>;
