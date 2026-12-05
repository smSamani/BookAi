import { QUEUE_NAMES } from "./names.js";
import { isUuid } from "../repositories/postgres/messagingValidation.js";

const ACTIVE_STATES = new Set(["waiting", "active", "delayed", "prioritized", "paused"]);

export function conversationJobId(conversationId) {
  if (!isUuid(conversationId)) throw new TypeError("Conversation job IDs must be UUIDs.");
  return `conversation-${conversationId}`;
}

function assertQueueRuntime(queueRuntime) {
  if (!queueRuntime || typeof queueRuntime.addJob !== "function" || typeof queueRuntime.getQueue !== "function") {
    throw new TypeError("A queue runtime is required for conversation processing jobs.");
  }
}

export async function enqueueConversationJob({ queueRuntime, config, conversationId, delay = 0 } = {}) {
  assertQueueRuntime(queueRuntime);
  if (!config?.queueName) throw new TypeError("Conversation processing queue configuration is required.");
  if (!isUuid(conversationId)) throw new TypeError("Conversation job payload IDs must be UUIDs.");
  const jobId = conversationJobId(conversationId);
  const queue = queueRuntime.getQueue(config.queueName || QUEUE_NAMES.conversationProcessing);
  const existing = await queue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (ACTIVE_STATES.has(state)) return { enqueued: false, duplicate: true, state, jobId };
    await existing.remove().catch((error) => {
      if (error?.code === "JobNotInQueue" || /active|locked/i.test(String(error?.message || ""))) return undefined;
      throw error;
    });
  }
  try {
    const job = await queueRuntime.addJob(
      config.queueName || QUEUE_NAMES.conversationProcessing,
      "process-conversation",
      { conversationId },
      { jobId, attempts: 1, ...(delay > 0 ? { delay } : {}) },
    );
    return { enqueued: true, duplicate: false, state: "waiting", jobId, job };
  } catch (error) {
    // A concurrent scanner may win the stable-ID race. Re-read the job and
    // treat an active copy as a safe deduplicated wake-up.
    const raced = await queue.getJob(jobId).catch(() => undefined);
    if (raced) {
      const state = await raced.getState().catch(() => "unknown");
      if (ACTIVE_STATES.has(state)) return { enqueued: false, duplicate: true, state, jobId };
    }
    throw error;
  }
}
