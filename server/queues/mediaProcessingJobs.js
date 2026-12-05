import { QUEUE_NAMES } from "./names.js";

const JOB_NAME = "process-media";

function validUuid(value, field) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new TypeError(`${field} must be a UUID.`);
  return value.toLowerCase();
}

export async function enqueueMediaProcessingJob({ queueRuntime, jobId, delay = 0 } = {}) {
  if (!queueRuntime || typeof queueRuntime.addJob !== "function") throw new TypeError("A queue runtime is required.");
  const mediaProcessingJobId = validUuid(jobId, "mediaProcessingJobId");
  const stableJobId = `media-processing-${mediaProcessingJobId}`;
  return queueRuntime.addJob(
    QUEUE_NAMES.mediaProcessing,
    JOB_NAME,
    { mediaProcessingJobId },
    { attempts: 1, jobId: stableJobId, ...(delay ? { delay } : {}) },
  );
}

export function parseMediaProcessingJobData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 1) return undefined;
  return typeof data.mediaProcessingJobId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.mediaProcessingJobId)
    ? data.mediaProcessingJobId.toLowerCase()
    : undefined;
}

export { JOB_NAME as MEDIA_PROCESSING_JOB_NAME };
