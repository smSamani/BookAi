export const repositoryMethodNames = Object.freeze({
  booking: Object.freeze([
    "createBooking",
    "findBookingById",
    "findBookingByReference",
    "listBookings",
    "updateBookingStatus",
    "appendStatusHistory",
    "getStatusHistory",
    "assignBooking",
    "addRepairChatMessage",
    "getRepairChatMessages",
  ]),
  message: Object.freeze([
    "createMessage",
    "findMessageById",
    "listMessagesForBooking",
    "findByExternalMessageId",
    "findByDeduplicationKey",
    "updateMessageStatus",
    "createInboundMessageIdempotent",
    "listMessagesForConversation",
    "updateMessageDeliveryStatus",
  ]),
  channelIdentity: Object.freeze([
    "createOrResolveChannelIdentity",
    "findChannelIdentityByExternalId",
    "findChannelIdentityById",
    "updateChannelIdentityLastSeen",
    "updateProtectedRecipientTarget",
    "getProtectedRecipientTarget",
    "associateChannelIdentityCustomer",
  ]),
  conversation: Object.freeze([
    "createConversation",
    "findOrCreateActiveConversation",
    "findActiveConversationByIdentity",
    "findConversationById",
    "updateConversationStatus",
    "updateConversationActivity",
    "updateConversationLanguage",
    "listConversationsForCustomer",
  ]),
  inboundEvent: Object.freeze([
    "createInboundEvent",
    "findInboundEventById",
    "findInboundEventByExternalId",
    "updateInboundEventProcessingStatus",
    "listPendingInboundEvents",
  ]),
  conversationProcessing: Object.freeze([
    "listEligibleConversationIds",
    "listUnbatchedMessages",
    "hasEligibleWork",
    "recoverStaleBatches",
    "findBatchById",
    "listBatchMessages",
    "claimOrCreateBatch",
    "completeBatch",
    "failBatch",
    "getMetrics",
  ]),
  normalizedTurn: Object.freeze([
    "findById",
    "findCollectingByConversation",
    "findTurnForMessage",
    "turnContainsMessage",
    "attachMessage",
    "loadContext",
    "recordPresence",
    "finalizeIfEligible",
    "listDue",
    "listUnassignedInbound",
    "listParts",
    "getMetrics",
  ]),
  bookingDraft: Object.freeze([
    "createOrGet",
    "findById",
    "findForConversation",
    "findForResume",
    "updateVersioned",
    "applyLifecycle",
    "expireIfDue",
    "findExpired",
  ]),
  conversationWorkflowContext: Object.freeze([
    "getContext",
    "registerPrimary",
    "switchToTemporary",
    "updateTemporary",
    "returnToPrimary",
  ]),
  escalationTicket: Object.freeze([
    "createTicket",
    "getTicketForConversation",
    "listTicketsForConversation",
    "listActiveTicketsForTimePolicy",
    "findAcceptedAnswerById",
    "listAcceptedAnswersForDelivery",
    "transitionTicket",
    "acceptAdminAnswer",
  ]),
  escalationTicketNotification: Object.freeze([
    "createOrGetNotification",
    "createOrGetReminder",
    "listForTicket",
    "findById",
    "claimNotification",
    "markSent",
    "releaseForRetry",
    "markFailed",
  ]),
  escalationQueue: Object.freeze([
    "listQueue",
  ]),
  localRun: Object.freeze([
    "startRun",
    "findById",
    "findByResponseId",
    "completeRun",
    "failRun",
    "abortRun",
  ]),
  outbox: Object.freeze([
    "createOutboxMessage",
    "findOutboxMessageById",
    "findOutboxMessageByIdempotencyKey",
    "findOutboxDeliveryContext",
    "listAvailableOutbox",
    "claimAvailableOutbox",
    "claimOutboxMessage",
    "markOutboxSubmissionStarted",
    "completeOutboxAccepted",
    "rescheduleOutboxTransient",
    "markOutboxOutcomeUnknown",
    "recoverExpiredOutboxLeases",
    "updateOutboxStatus",
    "markOutboxSent",
    "markOutboxDelivered",
    "markOutboxFailed",
    "markOutboxDeadLetter",
  ]),
  settings: Object.freeze([
    "getSetting",
    "listSettings",
    "upsertSetting",
    "deleteSetting",
  ]),
  idempotency: Object.freeze([
    "reserve",
    "findByKey",
    "markCompleted",
    "markFailed",
    "reconcileCompletedBooking",
    "deleteExpired",
  ]),
  knowledgeEntry: Object.freeze([
    "create",
    "findById",
    "findByKeyLocale",
    "findAnyByKey",
    "list",
    "updateLifecycle",
  ]),
  knowledgeVersion: Object.freeze([
    "create",
    "findById",
    "listForEntry",
    "updateDraft",
    "transition",
    "findEligiblePublished",
  ]),
  auditEvent: Object.freeze([
    "create",
    "listForResource",
  ]),
});

export class RepositoryInterfaceError extends TypeError {
  constructor(repositoryName, method) {
    super(`${repositoryName} must implement ${method}().`);
    this.name = "RepositoryInterfaceError";
    this.repositoryName = repositoryName;
    this.method = method;
  }
}

export function assertRepository(repository, methodNames, repositoryName) {
  if (!repository || typeof repository !== "object") {
    throw new RepositoryInterfaceError(repositoryName, methodNames[0]);
  }
  for (const methodName of methodNames) {
    if (typeof repository[methodName] !== "function") {
      throw new RepositoryInterfaceError(repositoryName, methodName);
    }
  }
  return repository;
}

export function assertBookingRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.booking, "BookingRepository");
}

export function assertMessageRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.message, "MessageRepository");
}

export function assertChannelIdentityRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.channelIdentity, "ChannelIdentityRepository");
}

export function assertConversationRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.conversation, "ConversationRepository");
}

export function assertInboundEventRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.inboundEvent, "InboundEventRepository");
}

export function assertConversationProcessingRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.conversationProcessing, "ConversationProcessingRepository");
}

export function assertNormalizedTurnRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.normalizedTurn, "NormalizedTurnRepository");
}

export function assertBookingDraftRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.bookingDraft, "BookingDraftRepository");
}

export function assertConversationWorkflowContextRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.conversationWorkflowContext, "ConversationWorkflowContextRepository");
}

export function assertEscalationTicketRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.escalationTicket, "EscalationTicketRepository");
}

export function assertEscalationTicketNotificationRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.escalationTicketNotification, "EscalationTicketNotificationRepository");
}

export function assertEscalationQueueRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.escalationQueue, "EscalationQueueRepository");
}

export function assertLocalRunRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.localRun, "LocalRunRepository");
}

export function assertOutboxRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.outbox, "OutboxRepository");
}

export function assertMessagingRepositoryBundle(bundle) {
  if (!bundle || typeof bundle !== "object") throw new TypeError("A messaging repository bundle is required.");
  assertChannelIdentityRepository(bundle.channelIdentityRepository || bundle.channelIdentity || bundle.channelIdentities);
  assertConversationRepository(bundle.conversationRepository || bundle.conversation || bundle.conversations);
  assertInboundEventRepository(bundle.inboundEventRepository || bundle.inboundEvent || bundle.inboundEvents);
  assertOutboxRepository(bundle.outboxRepository || bundle.outbox || bundle.outboxMessages);
  return bundle;
}

export function assertSettingsRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.settings, "SettingsRepository");
}

export function assertIdempotencyRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.idempotency, "IdempotencyRepository");
}

export function assertKnowledgeEntryRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.knowledgeEntry, "KnowledgeEntryRepository");
}

export function assertKnowledgeVersionRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.knowledgeVersion, "KnowledgeVersionRepository");
}

export function assertAuditEventRepository(repository) {
  return assertRepository(repository, repositoryMethodNames.auditEvent, "AuditEventRepository");
}

export function assertRepositoryBundle(bundle) {
  if (!bundle || typeof bundle !== "object") throw new TypeError("A repository bundle is required.");
  assertBookingRepository(bundle.bookingRepository || bundle.booking);
  assertMessageRepository(bundle.messageRepository || bundle.message);
  assertSettingsRepository(bundle.settingsRepository || bundle.settings);
  assertIdempotencyRepository(bundle.idempotencyRepository || bundle.idempotency);
  return bundle;
}
