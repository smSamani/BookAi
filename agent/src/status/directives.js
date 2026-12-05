import { validateStatusDirective } from "../../../shared/contracts/statusConversation.js";
import { assertStatusWorkflowState } from "./state.js";

export function buildStatusDirective(state) {
  const parsed = assertStatusWorkflowState(state);
  const directive = {
    workflowId: parsed.workflowId,
    conversationId: parsed.conversationId,
    status: parsed.status,
    action: parsed.nextAction,
    version: parsed.version,
    ...(parsed.status === "completed" && parsed.result?.found === true ? { result: parsed.result } : {}),
    ...(parsed.safeErrorCode ? { errorCode: parsed.safeErrorCode } : {}),
  };
  return Object.freeze(validateStatusDirective(directive));
}
