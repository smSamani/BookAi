import { QUEUE_NAMES } from "./names.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOB_NAME = "finalize-turn";

function uuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) throw new TypeError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

export function turnAssemblyJobId(normalizedTurnId) {
  return `turn-finalize-${uuid(normalizedTurnId, "normalizedTurnId")}`;
}

export async function enqueueTurnFinalization({ queueRuntime, normalizedTurnId, delay = 0 } = {}) {
  if (!queueRuntime || typeof queueRuntime.addJob !== "function") throw new TypeError("A queue runtime is required.");
  const id = uuid(normalizedTurnId, "normalizedTurnId");
  const boundedDelay = Number(delay);
  if (!Number.isInteger(boundedDelay) || boundedDelay < 0 || boundedDelay > 300_000) throw new TypeError("Turn finalization delay is invalid.");
  const jobId = turnAssemblyJobId(id);
  const queue = typeof queueRuntime.getQueue === "function" ? queueRuntime.getQueue(QUEUE_NAMES.turnAssembly) : null;
  const existing = await queue?.getJob?.(jobId);
  if (existing) {
    const state = await existing.getState?.().catch(() => "unknown");
    if (["waiting", "active", "paused", "prioritized"].includes(state)) return existing;
    await existing.remove?.().catch((error) => {
      if (error?.code === "JobNotInQueue" || /active|locked/i.test(String(error?.message || ""))) return undefined;
      throw error;
    });
  }
  return queueRuntime.addJob(
    QUEUE_NAMES.turnAssembly,
    JOB_NAME,
    { normalizedTurnId: id },
    { attempts: 1, jobId, ...(boundedDelay > 0 ? { delay: boundedDelay } : {}) },
  );
}

export function parseTurnAssemblyJobData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 1) return undefined;
  return typeof data.normalizedTurnId === "string" && UUID_PATTERN.test(data.normalizedTurnId)
    ? data.normalizedTurnId.toLowerCase()
    : undefined;
}

export { JOB_NAME as TURN_ASSEMBLY_JOB_NAME };
