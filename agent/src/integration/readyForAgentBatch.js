import { FoundationGraphError } from "../graph/errors.js";
import { assertInternalUuid } from "../graph/threadIdentity.js";

function isSameUuid(left, right) {
  return String(left).toLowerCase() === String(right).toLowerCase();
}

export function createReadyForAgentBatchAdapter({ conversationRepository, conversationProcessingRepository } = {}) {
  if (!conversationRepository || typeof conversationRepository.findConversationById !== "function") {
    throw new TypeError("A conversation repository is required.");
  }
  if (!conversationProcessingRepository
    || typeof conversationProcessingRepository.findBatchById !== "function"
    || typeof conversationProcessingRepository.listBatchMessages !== "function") {
    throw new TypeError("A conversation processing repository is required.");
  }

  return Object.freeze({
    async readReadyForAgentBatch({ conversationId, processingBatchId } = {}) {
      const conversation = assertInternalUuid(conversationId, "conversationId");
      const batchId = assertInternalUuid(processingBatchId, "processingBatchId");
      const storedConversation = await conversationRepository.findConversationById(conversation);
      if (!storedConversation) throw new FoundationGraphError("AGENT_GRAPH_BATCH_NOT_FOUND", "Conversation was not found.");

      const batch = await conversationProcessingRepository.findBatchById(batchId);
      if (!batch) throw new FoundationGraphError("AGENT_GRAPH_BATCH_NOT_FOUND", "Processing batch was not found.");
      if (!isSameUuid(batch.conversationId, conversation)) {
        throw new FoundationGraphError("AGENT_GRAPH_SCOPE_MISMATCH", "Processing batch belongs to another conversation.");
      }
      if (batch.status !== "ready_for_agent") {
        throw new FoundationGraphError("AGENT_GRAPH_BATCH_NOT_READY", "Processing batch is not ready for the Agent boundary.");
      }

      const messages = await conversationProcessingRepository.listBatchMessages(batchId);
      if (!Array.isArray(messages) || messages.length === 0 || messages.length !== batch.messageCount) {
        throw new FoundationGraphError("AGENT_GRAPH_MEMBERSHIP_MISSING", "Processing batch membership is incomplete.");
      }
      const messageIds = messages.map((message) => assertInternalUuid(message?.messageId, "messageId"));
      if (new Set(messageIds).size !== messageIds.length) {
        throw new FoundationGraphError("AGENT_GRAPH_MEMBERSHIP_MISSING", "Processing batch membership is not unique.");
      }
      const firstMessageAt = String(messages[0]?.receivedAt || "");
      const lastMessageAt = String(messages.at(-1)?.receivedAt || "");
      if (!Number.isFinite(Date.parse(firstMessageAt)) || !Number.isFinite(Date.parse(lastMessageAt))) {
        throw new FoundationGraphError("AGENT_GRAPH_MEMBERSHIP_MISSING", "Processing batch timestamps are invalid.");
      }

      return Object.freeze({
        conversationId: conversation,
        processingBatchId: batchId,
        status: "ready_for_agent",
        messageIds: Object.freeze(messageIds),
        safeBatchProjection: Object.freeze({
          messageCount: messageIds.length,
          firstMessageAt: new Date(firstMessageAt).toISOString(),
          lastMessageAt: new Date(lastMessageAt).toISOString(),
        }),
      });
    },
  });
}
