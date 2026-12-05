import { FoundationGraphError } from "../errors.js";
import { assertFoundationState, addPolicyCode } from "../state.js";
import { assertDerivedThreadId } from "../threadIdentity.js";
import { FOUNDATION_GRAPH_VERSION, FOUNDATION_POLICY_CODES } from "../version.js";

export function createValidateInvocationNode() {
  return async function validateInvocation(state) {
    const parsed = assertFoundationState(state);
    if (parsed.graphVersion !== FOUNDATION_GRAPH_VERSION) {
      throw new FoundationGraphError("AGENT_GRAPH_VERSION_UNSUPPORTED", "Foundation graph version is unsupported.");
    }
    assertDerivedThreadId(parsed.threadId, parsed.conversationId);
    if (parsed.inboundMessageIds.length > 500) {
      throw new FoundationGraphError("AGENT_GRAPH_INPUT_INVALID", "Foundation graph message membership is too large.");
    }
    return {
      inputStatus: "validated",
      policyCodes: addPolicyCode(parsed.policyCodes, FOUNDATION_POLICY_CODES.INVOCATION_VALIDATED),
    };
  };
}
