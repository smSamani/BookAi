import {
  assertBookingRepository,
  assertIdempotencyRepository,
  assertMessageRepository,
  assertSettingsRepository,
  assertChannelIdentityRepository,
  assertConversationRepository,
  assertInboundEventRepository,
  assertConversationProcessingRepository,
  assertNormalizedTurnRepository,
  assertBookingDraftRepository,
  assertConversationWorkflowContextRepository,
  assertEscalationTicketRepository,
  assertEscalationTicketNotificationRepository,
  assertEscalationQueueRepository,
  assertLocalRunRepository,
  assertOutboxRepository,
  assertKnowledgeEntryRepository,
  assertKnowledgeVersionRepository,
  assertAuditEventRepository,
} from "../interfaces.js";
import { createPostgresBookingRepository } from "./postgresBookingRepository.js";
import { createPostgresIdempotencyRepository } from "./postgresIdempotencyRepository.js";
import { createPostgresMessageRepository } from "./postgresMessageRepository.js";
import { createPostgresSettingsRepository } from "./postgresSettingsRepository.js";
import { createPostgresStaffSessionRepository } from "./postgresStaffSessionRepository.js";
import { createPostgresStaffUserRepository } from "./postgresStaffUserRepository.js";
import { createPostgresServiceIdentityRepository } from "./postgresServiceIdentityRepository.js";
import { createPostgresChannelIdentityRepository } from "./postgresChannelIdentityRepository.js";
import { createPostgresConversationRepository } from "./postgresConversationRepository.js";
import { createPostgresInboundEventRepository } from "./postgresInboundEventRepository.js";
import { createPostgresOutboxRepository } from "./postgresOutboxRepository.js";
import { createPostgresConversationProcessingRepository } from "./postgresConversationProcessingRepository.js";
import { createPostgresKnowledgeEntryRepository } from "./postgresKnowledgeEntryRepository.js";
import { createPostgresKnowledgeVersionRepository } from "./postgresKnowledgeVersionRepository.js";
import { createPostgresAuditEventRepository } from "./postgresAuditEventRepository.js";
import { createPostgresMediaAssetRepository } from "./postgresMediaAssetRepository.js";
import { createPostgresMediaProcessingJobRepository } from "./postgresMediaProcessingJobRepository.js";
import { createPostgresMediaProcessingResultRepository } from "./postgresMediaProcessingResultRepository.js";
import { createPostgresNormalizedTurnRepository } from "./postgresNormalizedTurnRepository.js";
import { createPostgresBookingDraftRepository } from "./postgresBookingDraftRepository.js";
import { createPostgresConversationWorkflowContextRepository } from "./postgresConversationWorkflowContextRepository.js";
import { createPostgresEscalationTicketRepository } from "./postgresEscalationTicketRepository.js";
import { createPostgresEscalationTicketNotificationRepository } from "./postgresEscalationTicketNotificationRepository.js";
import { createPostgresEscalationQueueRepository } from "./postgresEscalationQueueRepository.js";
import { createPostgresLocalRunRepository } from "./postgresLocalRunRepository.js";

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL pool or transaction client is required.");
}

export function createPostgresRepositories({ pool, client } = {}) {
  const executor = client || pool;
  assertExecutor(executor);
  if (client && typeof client.release !== "function") throw new TypeError("A PostgreSQL transaction client is required.");
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required.");

  const bookingRepository = createPostgresBookingRepository({ executor, pool, client });
  const messageRepository = createPostgresMessageRepository({ executor, pool, client });
  const settingsRepository = createPostgresSettingsRepository({ executor });
  const idempotencyRepository = createPostgresIdempotencyRepository({ executor });
  const staffUserRepository = createPostgresStaffUserRepository({ executor, pool, client });
  const staffSessionRepository = createPostgresStaffSessionRepository({ executor });
  const serviceIdentityRepository = createPostgresServiceIdentityRepository({ executor, pool, client });
  const channelIdentityRepository = createPostgresChannelIdentityRepository({ executor });
  const conversationRepository = createPostgresConversationRepository({ executor });
  const inboundEventRepository = createPostgresInboundEventRepository({ executor });
  const outboxRepository = createPostgresOutboxRepository({ executor, pool, client });
  const conversationProcessingRepository = createPostgresConversationProcessingRepository({ executor, pool, client });
  const knowledgeEntryRepository = createPostgresKnowledgeEntryRepository({ executor });
  const knowledgeVersionRepository = createPostgresKnowledgeVersionRepository({ executor });
  const auditEventRepository = createPostgresAuditEventRepository({ executor });
  const mediaAssetRepository = createPostgresMediaAssetRepository({ executor, pool, client });
  const mediaProcessingJobRepository = createPostgresMediaProcessingJobRepository({ executor, pool, client });
  const mediaProcessingResultRepository = createPostgresMediaProcessingResultRepository({ executor });
  const normalizedTurnRepository = createPostgresNormalizedTurnRepository({ executor, pool, client });
  const bookingDraftRepository = createPostgresBookingDraftRepository({ executor, pool, client });
  const conversationWorkflowContextRepository = createPostgresConversationWorkflowContextRepository({ executor, pool, client });
  const escalationTicketRepository = createPostgresEscalationTicketRepository({ executor, pool, client });
  const escalationTicketNotificationRepository = createPostgresEscalationTicketNotificationRepository({ executor, pool, client });
  const escalationQueueRepository = createPostgresEscalationQueueRepository({ executor });
  const localRunRepository = createPostgresLocalRunRepository({ executor, pool, client });
  assertBookingRepository(bookingRepository);
  assertMessageRepository(messageRepository);
  assertSettingsRepository(settingsRepository);
  assertIdempotencyRepository(idempotencyRepository);
  assertChannelIdentityRepository(channelIdentityRepository);
  assertConversationRepository(conversationRepository);
  assertInboundEventRepository(inboundEventRepository);
  assertOutboxRepository(outboxRepository);
  assertConversationProcessingRepository(conversationProcessingRepository);
  assertNormalizedTurnRepository(normalizedTurnRepository);
  assertKnowledgeEntryRepository(knowledgeEntryRepository);
  assertKnowledgeVersionRepository(knowledgeVersionRepository);
  assertAuditEventRepository(auditEventRepository);
  assertBookingDraftRepository(bookingDraftRepository);
  assertConversationWorkflowContextRepository(conversationWorkflowContextRepository);
  assertEscalationTicketRepository(escalationTicketRepository);
  assertEscalationTicketNotificationRepository(escalationTicketNotificationRepository);
  assertEscalationQueueRepository(escalationQueueRepository);
  assertLocalRunRepository(localRunRepository);
  return Object.freeze({
    bookingRepository,
    messageRepository,
    settingsRepository,
    idempotencyRepository,
    staffUserRepository,
    staffSessionRepository,
    serviceIdentityRepository,
    channelIdentityRepository,
    conversationRepository,
    inboundEventRepository,
    outboxRepository,
    conversationProcessingRepository,
    knowledgeEntryRepository,
    knowledgeVersionRepository,
    auditEventRepository,
    booking: bookingRepository,
    message: messageRepository,
    settings: settingsRepository,
    idempotency: idempotencyRepository,
    staffUsers: staffUserRepository,
    staffSessions: staffSessionRepository,
    serviceIdentities: serviceIdentityRepository,
    channelIdentity: channelIdentityRepository,
    channelIdentities: channelIdentityRepository,
    conversation: conversationRepository,
    conversations: conversationRepository,
    inboundEvent: inboundEventRepository,
    inboundEvents: inboundEventRepository,
    outbox: outboxRepository,
    outboxMessages: outboxRepository,
    conversationProcessing: conversationProcessingRepository,
    knowledgeEntries: knowledgeEntryRepository,
    knowledgeVersions: knowledgeVersionRepository,
    auditEvents: auditEventRepository,
    mediaAssetRepository,
    mediaProcessingJobRepository,
    mediaProcessingResultRepository,
    normalizedTurnRepository,
    mediaAssets: mediaAssetRepository,
    mediaProcessingJobs: mediaProcessingJobRepository,
    mediaProcessingResults: mediaProcessingResultRepository,
    normalizedTurns: normalizedTurnRepository,
    bookingDraftRepository,
    bookingDrafts: bookingDraftRepository,
    bookingDraft: bookingDraftRepository,
    conversationWorkflowContextRepository,
    conversationWorkflowContext: conversationWorkflowContextRepository,
    escalationTicketRepository,
    escalationTickets: escalationTicketRepository,
    escalationTicket: escalationTicketRepository,
    escalationTicketNotificationRepository,
    escalationTicketNotifications: escalationTicketNotificationRepository,
    escalationTicketNotification: escalationTicketNotificationRepository,
    escalationQueueRepository,
    localRunRepository,
    escalationQueue: escalationQueueRepository,
    localRuns: localRunRepository,
  });
}

export {
  createPostgresBookingRepository,
  createPostgresMessageRepository,
  createPostgresSettingsRepository,
  createPostgresIdempotencyRepository,
  createPostgresStaffUserRepository,
  createPostgresStaffSessionRepository,
  createPostgresServiceIdentityRepository,
  createPostgresChannelIdentityRepository,
  createPostgresConversationRepository,
  createPostgresInboundEventRepository,
  createPostgresOutboxRepository,
  createPostgresConversationProcessingRepository,
  createPostgresKnowledgeEntryRepository,
  createPostgresKnowledgeVersionRepository,
  createPostgresAuditEventRepository,
  createPostgresMediaAssetRepository,
  createPostgresMediaProcessingJobRepository,
  createPostgresMediaProcessingResultRepository,
  createPostgresNormalizedTurnRepository,
  createPostgresBookingDraftRepository,
  createPostgresConversationWorkflowContextRepository,
  createPostgresEscalationTicketRepository,
  createPostgresEscalationTicketNotificationRepository,
  createPostgresEscalationQueueRepository,
  createPostgresLocalRunRepository,
};
