export const QUEUE_NAMES = Object.freeze({
  conversationProcessing: "conversation-processing",
  turnAssembly: "turn-assembly",
  mediaProcessing: "media-processing",
  outboundDispatch: "outbound-dispatch",
  telegramNotification: "telegram-notification",
  customerAnswerDelivery: "customer-answer-delivery",
  maintenance: "maintenance",
  deadLetter: "dead-letter",
});

const APPROVED_NAMES = new Set(Object.values(QUEUE_NAMES));

export class QueueNameError extends Error {
  constructor(message) {
    super(message);
    this.name = "QueueNameError";
    this.code = "queue_name_invalid";
  }
}

export function assertApprovedQueueName(name) {
  if (typeof name !== "string" || !APPROVED_NAMES.has(name)) {
    throw new QueueNameError("The queue name is not approved by the central registry.");
  }
  return name;
}

export function qualifiedQueueName(name, namespace) {
  assertApprovedQueueName(name);
  if (typeof namespace !== "string" || !namespace.trim()) throw new QueueNameError("A queue namespace is required.");
  return `${namespace}:${name}`;
}

export function isApprovedQueueName(name) {
  return typeof name === "string" && APPROVED_NAMES.has(name);
}

export const APPROVED_QUEUE_NAMES = Object.freeze([...APPROVED_NAMES]);
