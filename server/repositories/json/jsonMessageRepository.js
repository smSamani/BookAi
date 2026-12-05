import * as defaultBookingStore from "../../services/bookingStore.js";
import { repositoryError, repositoryValidationError } from "../repositoryErrors.js";

function legacyMessageToDomain(message, bookingId) {
  return {
    id: message.id,
    bookingId,
    conversationId: null,
    channel: "website",
    direction: message.role === "customer" ? "inbound" : "outbound",
    messageType: "text",
    senderRole: message.role,
    senderIdentityRef: null,
    recipientIdentityRef: null,
    senderLabel: message.author,
    body: message.body,
    externalMessageId: null,
    status: "received",
    dedupeKey: null,
    replyToMessageId: null,
    sentAt: null,
    deliveredAt: null,
    createdAt: message.at,
    updatedAt: message.at,
  };
}

function identifier(input) {
  return input?.bookingId || input?.bookingReference;
}

export function createJsonMessageRepository({ bookingStore = defaultBookingStore } = {}) {
  return Object.freeze({
    async createMessage(input = {}) {
      if (input.channel && input.channel !== "website") {
        throw repositoryValidationError("The JSON message bridge supports website messages only.");
      }
      if (input.externalMessageId || input.dedupeKey || input.deduplicationKey) {
        throw repositoryValidationError("The JSON message bridge cannot persist channel deduplication metadata.");
      }
      if (typeof input.body !== "string" || input.body.length < 1 || input.body.length > 10_000) {
        throw repositoryValidationError("Message body must be between 1 and 10000 characters.");
      }
      const bookingIdentifier = identifier(input);
      if (!bookingIdentifier) throw repositoryValidationError("A booking id or reference is required for JSON messages.");
      const booking = await bookingStore.addBookingMessage(bookingIdentifier, {
        role: input.senderRole || input.role || "customer",
        author: input.senderLabel || input.author || "Customer",
        body: input.body,
      });
      if (!booking) return undefined;
      const message = booking.messages?.at(-1);
      return message ? legacyMessageToDomain(message, booking.id) : undefined;
    },

    async createInboundMessageIdempotent() {
      throw repositoryError("repository_unavailable", "Channel-neutral inbound message persistence requires PostgreSQL.");
    },

    async findMessageById(id) {
      const bookings = await bookingStore.listBookings({});
      for (const booking of bookings) {
        const message = (booking.messages || []).find((entry) => entry.id === id);
        if (message) return legacyMessageToDomain(message, booking.id);
      }
      return undefined;
    },

    async listMessagesForBooking(bookingId) {
      const booking = await bookingStore.getBooking(bookingId);
      return booking ? (booking.messages || []).map((message) => legacyMessageToDomain(message, booking.id)) : undefined;
    },

    async listMessagesForConversation() {
      throw repositoryError("repository_unavailable", "Channel-neutral message persistence requires PostgreSQL.");
    },

    async findByExternalMessageId() {
      return undefined;
    },

    async findByDeduplicationKey() {
      return undefined;
    },

    async updateMessageStatus() {
      throw repositoryError("repository_unavailable", "The JSON message bridge cannot persist channel-neutral message status.");
    },

    async updateMessageDeliveryStatus() {
      throw repositoryError("repository_unavailable", "The JSON message bridge cannot persist channel-neutral message delivery status.");
    },
  });
}
