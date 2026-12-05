import { createHash } from "node:crypto";
import {
  registerPrimaryWorkflowCommandSchema,
  resumePrimaryWorkflowCommandSchema,
  temporaryIntentSwitchCommandSchema,
  updateTemporaryWorkflowCommandSchema,
} from "../../shared/contracts/conversationWorkflowContext.js";

function fingerprint(schema, command) {
  const parsed = schema.parse(command);
  return createHash("sha256")
    .update(JSON.stringify(parsed), "utf8")
    .digest("hex");
}

export function registerPrimaryWorkflowCommandFingerprint(command) {
  return fingerprint(registerPrimaryWorkflowCommandSchema, command);
}

export function temporaryIntentSwitchCommandFingerprint(command) {
  return fingerprint(temporaryIntentSwitchCommandSchema, command);
}

export function updateTemporaryWorkflowCommandFingerprint(command) {
  return fingerprint(updateTemporaryWorkflowCommandSchema, command);
}

export function resumePrimaryWorkflowCommandFingerprint(command) {
  return fingerprint(resumePrimaryWorkflowCommandSchema, command);
}
