import { createHash } from "node:crypto";
import { bookingDraftLifecycleCommandSchema } from "../../shared/contracts/bookingDraftLifecycle.js";

export function bookingDraftLifecycleCommandFingerprint(command) {
  const parsed = bookingDraftLifecycleCommandSchema.parse(command);
  return createHash("sha256")
    .update(JSON.stringify({
      action: parsed.action,
      conversationId: parsed.conversationId,
      draftId: parsed.draftId,
      normalizedTurnId: parsed.normalizedTurnId,
    }), "utf8")
    .digest("hex");
}
