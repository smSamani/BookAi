import { repositoryError } from "../repositoryErrors.js";

function unavailable() {
  throw repositoryError("repository_unavailable", "Channel-neutral messaging persistence requires PostgreSQL.");
}

function stub(methodNames) {
  return Object.freeze(Object.fromEntries(methodNames.map((methodName) => [methodName, async () => unavailable()])));
}

export function createJsonChannelIdentityRepository() {
  return stub([
    "createOrResolveChannelIdentity",
    "findChannelIdentityByExternalId",
    "findChannelIdentityById",
    "updateChannelIdentityLastSeen",
    "updateProtectedRecipientTarget",
    "getProtectedRecipientTarget",
    "associateChannelIdentityCustomer",
  ]);
}

export function createJsonConversationRepository() {
  return stub([
    "createConversation",
    "findOrCreateActiveConversation",
    "findActiveConversationByIdentity",
    "findConversationById",
    "updateConversationStatus",
    "updateConversationActivity",
    "updateConversationLanguage",
    "listConversationsForCustomer",
  ]);
}

export function createJsonInboundEventRepository() {
  return stub([
    "createInboundEvent",
    "findInboundEventById",
    "findInboundEventByExternalId",
    "updateInboundEventProcessingStatus",
    "listPendingInboundEvents",
  ]);
}

export function createJsonOutboxRepository() {
  return stub([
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
  ]);
}
