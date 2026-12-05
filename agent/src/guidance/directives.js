import { validateRepairGuidanceDirective } from "../../../shared/contracts/repairGuidance.js";
import { assertRepairGuidanceState } from "./state.js";

export function buildRepairGuidanceDirective(state) {
  const parsed = assertRepairGuidanceState(state);
  const directive = {
    workflowId: parsed.workflowId,
    conversationId: parsed.conversationId,
    status: parsed.status,
    action: parsed.nextAction,
    version: parsed.version,
    ...(parsed.guidancePlan ? { guidancePlan: parsed.guidancePlan } : {}),
    ...(parsed.safety.signalCodes.length ? { safetySignalCodes: parsed.safety.signalCodes } : {}),
    ...(parsed.guidancePlan?.escalation.reasonCodes.length ? { escalationReasonCodes: parsed.guidancePlan.escalation.reasonCodes } : {}),
    ...(parsed.safeErrorCode ? { errorCode: parsed.safeErrorCode } : {}),
  };
  return Object.freeze(validateRepairGuidanceDirective(directive));
}
