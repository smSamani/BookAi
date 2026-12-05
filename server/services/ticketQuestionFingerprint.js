import { createHash } from "node:crypto";
import { ESCALATION_TICKET_CATEGORIES } from "../../shared/contracts/escalationTicket.js";
import {
  TICKET_QUESTION_FINGERPRINT_VERSION,
  normalizeTicketQuestionText,
} from "../../shared/contracts/ticketDeduplication.js";

export function createTicketQuestionFingerprint({ question, category, language = null } = {}) {
  if (!ESCALATION_TICKET_CATEGORIES.includes(category)) throw new TypeError("The ticket category is invalid.");
  const normalized = normalizeTicketQuestionText(question, { language });
  return createHash("sha256")
    .update([TICKET_QUESTION_FINGERPRINT_VERSION, category, language || "none", normalized].join("\0"), "utf8")
    .digest("hex");
}
