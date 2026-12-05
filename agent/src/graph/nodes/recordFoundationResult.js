import { addPolicyCode } from "../state.js";
import { FOUNDATION_POLICY_CODES } from "../version.js";

export function recordFoundationResult(state) {
  return {
    inputStatus: "foundation_complete",
    policyCodes: addPolicyCode(state.policyCodes, FOUNDATION_POLICY_CODES.FOUNDATION_COMPLETE),
  };
}
