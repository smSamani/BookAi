import { addFinding } from "./importReport.js";
import {
  MESSAGE_ROLES,
  MESSAGE_STATUSES,
  isPlainObject,
  isUuid,
  sha256,
  stableStringify,
  timestampToIso,
} from "./importUtils.js";

const MESSAGE_TYPES = new Set(["text", "media", "voice", "system"]);

function messageLabel(booking, index) {
  return `${booking.sourceLabel}/message-${index + 1}`;
}

export function transformMessages({ bookings, report, source = "bookings.json" } = {}) {
  const messages = [];
  const byId = new Map();
  for (const booking of bookings || []) {
    const rawMessages = booking.input.messages;
    if (rawMessages === undefined) continue;
    if (!Array.isArray(rawMessages)) {
      addFinding(report, { category: "invalid", code: "invalid_booking_messages", source, recordLabel: booking.sourceLabel, message: "Embedded booking messages must be an array.", blocking: true });
      continue;
    }
    for (let index = 0; index < rawMessages.length; index += 1) {
      const raw = rawMessages[index];
      const label = messageLabel(booking, index);
      if (!isPlainObject(raw) || !isUuid(raw.id)) {
        addFinding(report, { category: "invalid", code: "invalid_message_id", source, recordLabel: label, message: "A website Repair Chat message must preserve a UUID id.", blocking: true });
        continue;
      }
      const role = typeof raw.role === "string" ? raw.role.trim().toLowerCase() : "";
      if (!MESSAGE_ROLES.has(role)) {
        addFinding(report, { category: "skipped", code: "unsupported_message_role", source, recordLabel: label, message: "A message with an unsupported role was skipped." });
        continue;
      }
      if (typeof raw.body !== "string" || raw.body.length < 1 || raw.body.length > 10_000) {
        addFinding(report, { category: "invalid", code: "invalid_message_body", source, recordLabel: label, message: "A message body must be between 1 and 10000 characters.", blocking: true });
        continue;
      }
      const createdAt = timestampToIso(raw.at);
      if (!createdAt) {
        addFinding(report, { category: "invalid", code: "invalid_message_timestamp", source, recordLabel: label, message: "A message timestamp is invalid.", blocking: true });
        continue;
      }
      const messageType = typeof raw.type === "string" && MESSAGE_TYPES.has(raw.type) ? raw.type : "text";
      if (raw.type !== undefined && messageType !== raw.type) {
        addFinding(report, { category: "warning", code: "message_type_normalized", source, recordLabel: label, message: "An unsupported message type was normalized to text." });
      }
      const status = typeof raw.status === "string" && MESSAGE_STATUSES.has(raw.status)
        ? raw.status
        : role === "customer" ? "received" : "sent";
      if (raw.status !== undefined && status !== raw.status) {
        addFinding(report, { category: "warning", code: "message_status_normalized", source, recordLabel: label, message: "An unsupported message status was normalized to a safe default." });
      }
      const replyToMessageId = raw.replyToMessageId === undefined || raw.replyToMessageId === null || raw.replyToMessageId === ""
        ? null
        : isUuid(raw.replyToMessageId) ? raw.replyToMessageId : null;
      if (raw.replyToMessageId !== undefined && raw.replyToMessageId !== null && raw.replyToMessageId !== "" && !replyToMessageId) {
        addFinding(report, { category: "skipped", code: "invalid_message_reply_reference", source, recordLabel: label, message: "An invalid reply reference was omitted from the imported message." });
      }
      const normalized = {
        id: raw.id,
        bookingId: booking.input.id || null,
        conversationId: isUuid(raw.conversationId) ? raw.conversationId : null,
        channel: "website",
        direction: role === "customer" ? "inbound" : "outbound",
        messageType,
        senderRole: role,
        senderLabel: typeof raw.author === "string" && raw.author.trim() ? raw.author.trim() : null,
        body: raw.body,
        externalMessageId: typeof raw.externalMessageId === "string" && raw.externalMessageId.trim() ? raw.externalMessageId.trim() : null,
        status,
        dedupeKey: `json-import-message:${raw.id}`,
        replyToMessageId,
        createdAt,
        updatedAt: timestampToIso(raw.updatedAt) || createdAt,
      };
      const fingerprint = sha256(stableStringify(normalized));
      const previous = byId.get(normalized.id);
      if (previous) {
        if (previous.fingerprint === fingerprint) {
          addFinding(report, { category: "duplicate", code: "duplicate_message_identical", source, recordLabel: label, message: "An exact duplicate message was ignored." });
        } else {
          addFinding(report, { category: "conflict", code: "duplicate_message_conflict", source, recordLabel: label, message: "The same message id has materially different source content.", blocking: true });
        }
        continue;
      }
      byId.set(normalized.id, { fingerprint });
      messages.push({ input: normalized, sourceLabel: label, sourceFingerprint: fingerprint, bookingSource: booking });
      addFinding(report, { category: "valid", code: "valid_website_message", source, recordLabel: label, message: "Website Repair Chat message passed import validation." });
    }
  }
  return { records: messages };
}
