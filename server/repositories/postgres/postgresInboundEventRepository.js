import { randomUUID } from "node:crypto";
import { repositoryConflict, repositoryNotFound, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { inboundEventRowToDomain } from "./mappers/messagingMapper.js";
import {
  CHANNELS,
  INBOUND_EVENT_STATUSES,
  hashPayload,
  nullableString,
  optionalUuid,
  requiredChoice,
  requiredString,
  requiredUuid,
  timestamp,
  validateHash,
  sanitizeFailure,
} from "./messagingValidation.js";

const COLUMNS = [
  "id",
  "channel",
  "external_event_id",
  "payload_hash",
  "payload_protected",
  "signature_valid",
  "processing_status",
  "message_id",
  "received_at",
  "processed_at",
  "failure_code",
].join(", ");

const TRANSITIONS = Object.freeze({
  pending: new Set(["processing", "failed", "dead_letter"]),
  processing: new Set(["processed", "failed", "dead_letter"]),
  failed: new Set(["pending", "processing", "dead_letter"]),
  processed: new Set(),
  dead_letter: new Set(),
});

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function boundedLimit(value, defaultValue = 100) {
  const limit = value === undefined || value === null ? defaultValue : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Inbound event list limit must be between 1 and 500.");
  return limit;
}

function eventValues(input = {}) {
  const channel = requiredChoice(input.channel, CHANNELS, "channel");
  const externalEventId = nullableString(input.externalEventId, "externalEventId", 512);
  const payloadHash = input.payloadHash === undefined ? hashPayload(input.payload) : validateHash(input.payloadHash, "payloadHash");
  const id = requiredUuid(input.id || randomUUID(), "inbound event id");
  const receivedAt = timestamp(input.receivedAt, "receivedAt");
  const status = requiredChoice(input.processingStatus || "pending", INBOUND_EVENT_STATUSES, "processingStatus");
  if (status !== "pending") throw repositoryValidationError("New inbound events must start in pending status.");
  return {
    id,
    channel,
    externalEventId,
    payloadHash,
    payloadProtected: nullableString(input.payloadProtected, "payloadProtected", 65_536),
    signatureValid: Boolean(input.signatureValid),
    processingStatus: status,
    messageId: optionalUuid(input.messageId, "messageId"),
    receivedAt,
  };
}

function assertTransition(current, next) {
  if (!INBOUND_EVENT_STATUSES.has(next)) throw repositoryValidationError("Inbound event processing status is unsupported.");
  if (!TRANSITIONS[current]?.has(next)) throw repositoryConflict(`Inbound event cannot transition from ${current} to ${next}.`);
}

export function createPostgresInboundEventRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  async function selectById(id, { forUpdate = false } = {}) {
    const result = await executor.query(
      `SELECT ${COLUMNS} FROM inbound_events WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`,
      [id],
    );
    return result.rows[0] ? inboundEventRowToDomain(result.rows[0]) : undefined;
  }

  async function selectByExternalId(channel, externalEventId) {
    const result = await executor.query(
      `SELECT ${COLUMNS} FROM inbound_events WHERE channel = $1 AND external_event_id = $2`,
      [channel, externalEventId],
    );
    return result.rows[0] ? inboundEventRowToDomain(result.rows[0]) : undefined;
  }

  return Object.freeze({
    async createInboundEvent(input) {
      const values = eventValues(input);
      return run("inbound event creation", async () => {
        const inserted = await executor.query(
          `INSERT INTO inbound_events (
             id, channel, external_event_id, payload_hash, payload_protected, signature_valid,
             processing_status, message_id, received_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (channel, external_event_id) WHERE external_event_id IS NOT NULL DO NOTHING
           RETURNING ${COLUMNS}`,
          [values.id, values.channel, values.externalEventId, values.payloadHash, values.payloadProtected,
            values.signatureValid, values.processingStatus, values.messageId, values.receivedAt],
        );
        if (inserted.rows[0]) return { created: true, event: inboundEventRowToDomain(inserted.rows[0]) };
        const existing = await selectByExternalId(values.channel, values.externalEventId);
        if (!existing) throw repositoryConflict("The inbound event could not be resolved after a concurrent insert.");
        return { created: false, event: existing };
      });
    },

    async findInboundEventById(id) {
      const eventId = requiredUuid(id, "inbound event id");
      return run("inbound event lookup", async () => selectById(eventId));
    },

    async findInboundEventByExternalId(channel, externalEventId) {
      const normalizedChannel = requiredChoice(channel, CHANNELS, "channel");
      const externalId = requiredString(externalEventId, "externalEventId", 512);
      return run("external inbound event lookup", async () => selectByExternalId(normalizedChannel, externalId));
    },

    async updateInboundEventProcessingStatus(id, processingStatus, { failureCode, messageId, processedAt } = {}) {
      const eventId = requiredUuid(id, "inbound event id");
      const nextStatus = requiredChoice(processingStatus, INBOUND_EVENT_STATUSES, "processingStatus");
      return run("inbound event status update", async () => {
        const currentResult = await executor.query(`SELECT ${COLUMNS} FROM inbound_events WHERE id = $1 FOR UPDATE`, [eventId]);
        if (!currentResult.rows[0]) throw repositoryNotFound("Inbound event");
        const current = currentResult.rows[0];
        assertTransition(current.processing_status, nextStatus);
        const nextFailureCode = nextStatus === "failed" || nextStatus === "dead_letter"
          ? sanitizeFailure(failureCode) || current.failure_code || "processing_failed"
          : null;
        const nextProcessedAt = nextStatus === "processed" || nextStatus === "dead_letter"
          ? timestamp(processedAt, "processedAt")
          : null;
        const nextMessageId = messageId === undefined ? current.message_id : optionalUuid(messageId, "messageId");
        const result = await executor.query(
          `UPDATE inbound_events
           SET processing_status = $2, failure_code = $3, message_id = $4, processed_at = $5
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [eventId, nextStatus, nextFailureCode, nextMessageId, nextProcessedAt],
        );
        return inboundEventRowToDomain(result.rows[0]);
      });
    },

    async listPendingInboundEvents({ limit } = {}) {
      const bounded = boundedLimit(limit);
      return run("pending inbound event listing", async () => {
        const result = await executor.query(
          `SELECT ${COLUMNS} FROM inbound_events
           WHERE processing_status IN ('pending', 'failed')
           ORDER BY received_at ASC, id ASC LIMIT $1`,
          [bounded],
        );
        return result.rows.map(inboundEventRowToDomain);
      });
    },
  });
}
