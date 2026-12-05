import {
  assertBookingRepository,
  assertIdempotencyRepository,
  assertMessageRepository,
  assertSettingsRepository,
  assertChannelIdentityRepository,
  assertConversationRepository,
  assertInboundEventRepository,
  assertOutboxRepository,
} from "../interfaces.js";
import { createJsonBookingRepository } from "./jsonBookingRepository.js";
import { createJsonIdempotencyRepository } from "./jsonIdempotencyRepository.js";
import { createJsonMessageRepository } from "./jsonMessageRepository.js";
import { createJsonSettingsRepository } from "./jsonSettingsRepository.js";
import {
  createJsonChannelIdentityRepository,
  createJsonConversationRepository,
  createJsonInboundEventRepository,
  createJsonOutboxRepository,
} from "./jsonMessagingRepositories.js";

export function createJsonRepositories({ bookingStore, idempotencyStore, settingsStore } = {}) {
  const bookingRepository = createJsonBookingRepository({ store: bookingStore });
  const messageRepository = createJsonMessageRepository({ bookingStore: bookingStore });
  const settingsRepository = createJsonSettingsRepository({ store: settingsStore });
  const idempotencyRepository = createJsonIdempotencyRepository({ store: idempotencyStore });
  const channelIdentityRepository = createJsonChannelIdentityRepository();
  const conversationRepository = createJsonConversationRepository();
  const inboundEventRepository = createJsonInboundEventRepository();
  const outboxRepository = createJsonOutboxRepository();
  assertBookingRepository(bookingRepository);
  assertMessageRepository(messageRepository);
  assertSettingsRepository(settingsRepository);
  assertIdempotencyRepository(idempotencyRepository);
  assertChannelIdentityRepository(channelIdentityRepository);
  assertConversationRepository(conversationRepository);
  assertInboundEventRepository(inboundEventRepository);
  assertOutboxRepository(outboxRepository);
  return Object.freeze({
    bookingRepository,
    messageRepository,
    settingsRepository,
    idempotencyRepository,
    channelIdentityRepository,
    conversationRepository,
    inboundEventRepository,
    outboxRepository,
    booking: bookingRepository,
    message: messageRepository,
    settings: settingsRepository,
    idempotency: idempotencyRepository,
    channelIdentity: channelIdentityRepository,
    channelIdentities: channelIdentityRepository,
    conversation: conversationRepository,
    conversations: conversationRepository,
    inboundEvent: inboundEventRepository,
    inboundEvents: inboundEventRepository,
    outbox: outboxRepository,
    outboxMessages: outboxRepository,
  });
}

export {
  createJsonBookingRepository,
  createJsonMessageRepository,
  createJsonSettingsRepository,
  createJsonIdempotencyRepository,
  createJsonChannelIdentityRepository,
  createJsonConversationRepository,
  createJsonInboundEventRepository,
  createJsonOutboxRepository,
};
