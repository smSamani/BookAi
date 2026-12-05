import type { z } from "zod";
export type AiConversationStatus = "active" | "paused_for_human" | "blocked" | "closed";
export type AiAutomationAction = {operationId:string;action:"pause"|"release";expectedStatus:"active"|"paused_for_human";expectedGeneration:string;bookingReviewAcknowledged?:boolean};
export type AiAutomationResult = {conversationId:string;operationId:string;status:"active"|"paused_for_human";generation:string;duplicate:boolean};
export type AiOperationalCount = {state:string;count:number};
export interface AiOperationsOverview {
  fixtureEnabled:boolean;
  worker:"healthy"|"degraded"|"stopped";
  components:{name:"postgres"|"redis"|"turn_assembly"|"outbox"|"telegram_fixture"|"sdk_worker";status:"healthy"|"degraded"|"disabled"|"stopped"|"unavailable"|"configured"}[];
  turns:AiOperationalCount[];
  outbox:AiOperationalCount[];
  escalations:AiOperationalCount[];
  conversations:{conversationId:string;status:AiConversationStatus;generation:string;requiresBookingReview:boolean;consent:"pending"|"granted"|"withdrawn"|"unknown";updatedAt:string}[];
  runs:{runId:string;conversationId:string;sourceTurnId:string|null;workflowType:"booking"|"status"|"repair_guidance"|"escalation_follow_up";workflowVersion:number;directive:string;status:"running"|"completed"|"failed"|"aborted";startedAt:string;durationMs:number|null;errorCategory:string|null;nodePath:string[]}[];
}
export declare const aiOperationsOverviewSchema:z.ZodType<AiOperationsOverview>;
export declare const aiAutomationActionSchema:z.ZodType<AiAutomationAction>;
export declare const aiAutomationResultSchema:z.ZodType<AiAutomationResult>;
export type AiRouteLabScenario = "missing_consent"|"human_takeover"|"human_request"|"sdk_status";
export interface AiRouteLabResult {scenario:AiRouteLabScenario;expectedRoute:string;actualRoute:string;modelInvocations:number;passed:boolean}
export declare const aiRouteLabRequestSchema:z.ZodType<{scenario:AiRouteLabScenario}>;
export declare const aiRouteLabResultSchema:z.ZodType<AiRouteLabResult>;
