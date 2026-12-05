import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  BOOKING_DRAFT_SCHEMA_VERSION,
  buildBookingDraftState,
  serializeBookingDraftState,
  validateBookingDraftState,
  validateBookingDraftRecord,
} from "../../../shared/contracts/bookingDraft.js";
import {
  appendBookingDraftLifecycleEvent,
  bookingDraftLifecycleCommandSchema,
  bookingDraftLifecycleEventSchema,
  lifecycleTargetFor,
} from "../../../shared/contracts/bookingDraftLifecycle.js";
import { bookingDraftLifecycleCommandFingerprint } from "../../services/bookingDraftLifecycleFingerprint.js";
import {
  repositoryConflict,
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";
import { requiredUuid, timestamp } from "./messagingValidation.js";

const COLUMNS = [
  "id", "conversation_id", "workflow_id", "workflow_type", "status", "draft_schema_version", "workflow_version",
  "draft_version", "create_idempotency_key", "last_normalized_turn_id", "last_extraction_version",
  "required_field_evaluation_version", "state_json", "created_at", "updated_at", "last_activity_at", "expires_at",
  "completed_at", "cancelled_at", "restarted_from_draft_id",
].join(", ");

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function boundedVersion(value, field) {
  const version = Number(value);
  if (!Number.isInteger(version) || version < 1) throw repositoryValidationError(`${field} must be a positive integer.`);
  return version;
}

function nullableVersion(value, field) {
  if (value === undefined || value === null) return null;
  return boundedVersion(value, field);
}

function nullableVersionString(value, field) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9._:-]{0,63}$/.test(value)) throw repositoryValidationError(`${field} is invalid.`);
  return value;
}

function key(value) {
  if (typeof value !== "string" || !/^booking-draft:[a-f0-9]{64}$/.test(value)) throw repositoryValidationError("The booking draft idempotency key is invalid.");
  return value;
}

function stateJson(value, maxStateBytes) {
  try {
    return JSON.parse(serializeBookingDraftState(value, { maxBytes: maxStateBytes }));
  } catch (error) {
    throw repositoryValidationError(error?.message || "The booking draft state is invalid.");
  }
}

function rowToDomain(row, { maxStateBytes = 262_144 } = {}) {
  if (!row?.id) throw repositoryValidationError("Stored booking draft row is invalid.");
  if (row.draft_schema_version !== BOOKING_DRAFT_SCHEMA_VERSION) {
    throw repositoryValidationError("Stored booking draft schema version is unsupported.", { details: { reason: "schema_unsupported" } });
  }
  const state = stateJson(row.state_json, maxStateBytes);
  try {
    return validateBookingDraftRecord({
      draftId: row.id,
      conversationId: row.conversation_id,
      workflowId: row.workflow_id,
      workflowType: row.workflow_type,
      status: row.status,
      draftSchemaVersion: row.draft_schema_version,
      workflowVersion: row.workflow_version,
      draftVersion: Number(row.draft_version),
      fieldState: state.fieldState,
      authorityState: state.authorityState,
      reviewState: state.reviewState,
      confirmationState: state.confirmationState,
      lifecycleState: state.lifecycleState,
      correctionState: state.correctionState,
      workflowState: state.workflowState,
      lastNormalizedTurnId: row.last_normalized_turn_id,
      lastExtractionVersion: row.last_extraction_version,
      requiredFieldEvaluationVersion: row.required_field_evaluation_version === null ? null : Number(row.required_field_evaluation_version),
      createdAt: timestamp(row.created_at, "draft.createdAt"),
      updatedAt: timestamp(row.updated_at, "draft.updatedAt"),
      lastActivityAt: timestamp(row.last_activity_at, "draft.lastActivityAt"),
      expiresAt: timestamp(row.expires_at, "draft.expiresAt"),
      completedAt: row.completed_at ? timestamp(row.completed_at, "draft.completedAt") : null,
      cancelledAt: row.cancelled_at ? timestamp(row.cancelled_at, "draft.cancelledAt") : null,
      restartedFromDraftId: row.restarted_from_draft_id || null,
    });
  } catch (error) {
    throw repositoryValidationError("Stored booking draft state is invalid.", { cause: error });
  }
}

function draftValues(input, { maxStateBytes = 262_144 } = {}) {
  const workflowState = input.workflowState;
  const state = input.state || buildBookingDraftState(workflowState);
  const serializedState = stateJson(state, maxStateBytes);
  const now = timestamp(input.now, "draft timestamp");
  const createdAt = timestamp(input.createdAt, "draft.createdAt", new Date(now));
  const updatedAt = timestamp(input.updatedAt, "draft.updatedAt", new Date(now));
  const lastActivityAt = timestamp(input.lastActivityAt, "draft.lastActivityAt", new Date(now));
  const expiresAt = timestamp(input.expiresAt, "draft.expiresAt");
  const status = String(input.status || "active");
  if (!["active", "paused", "expired", "completed", "cancelled"].includes(status)) throw repositoryValidationError("The booking draft status is unsupported.");
  if (["active", "paused"].includes(status) && new Date(expiresAt) <= new Date(lastActivityAt)) throw repositoryValidationError("Resumable booking drafts must expire after activity.");
  return {
    id: requiredUuid(input.draftId || randomUUID(), "draftId"),
    conversationId: requiredUuid(input.conversationId, "conversationId"),
    workflowId: requiredUuid(workflowState.workflowId, "workflowId"),
    workflowType: "booking",
    status,
    draftSchemaVersion: "booking-draft-v1",
    workflowVersion: String(workflowState.flowVersion),
    draftVersion: boundedVersion(input.draftVersion || 1, "draftVersion"),
    createIdempotencyKey: key(input.createIdempotencyKey),
    lastNormalizedTurnId: input.lastNormalizedTurnId ? requiredUuid(input.lastNormalizedTurnId, "lastNormalizedTurnId") : null,
    lastExtractionVersion: nullableVersionString(input.lastExtractionVersion, "lastExtractionVersion"),
    requiredFieldEvaluationVersion: nullableVersion(input.requiredFieldEvaluationVersion, "requiredFieldEvaluationVersion"),
    state: serializedState,
    createdAt,
    updatedAt,
    lastActivityAt,
    expiresAt,
    completedAt: input.completedAt ? timestamp(input.completedAt, "completedAt") : null,
    cancelledAt: input.cancelledAt ? timestamp(input.cancelledAt, "cancelledAt") : null,
    restartedFromDraftId: input.restartedFromDraftId ? requiredUuid(input.restartedFromDraftId, "restartedFromDraftId") : null,
  };
}

function stateFromRecord(record) {
  return validateBookingDraftState({
    workflowState: record.workflowState,
    fieldState: record.fieldState,
    authorityState: record.authorityState,
    reviewState: record.reviewState,
    confirmationState: record.confirmationState,
    lifecycleState: record.lifecycleState,
    correctionState: record.correctionState,
  });
}

function lifecycleStateFor(record, event) {
  return appendBookingDraftLifecycleEvent(
    stateFromRecord(record).lifecycleState,
    bookingDraftLifecycleEventSchema.parse(event),
  );
}

export function createPostgresBookingDraftRepository({ executor, pool, client, maxStateBytes = 262_144 } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for standalone booking draft writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : withTransaction(pool, callback)));

  async function findById(database, draftId, { forUpdate = false } = {}) {
    const result = await database.query(`SELECT ${COLUMNS} FROM booking_drafts WHERE id = $1${forUpdate ? " FOR UPDATE" : ""}`, [draftId]);
    return result.rows[0] ? rowToDomain(result.rows[0], { maxStateBytes }) : undefined;
  }

  return Object.freeze({
    async createOrGet(input = {}) {
      const values = draftValues(input, { maxStateBytes });
      return atomic("booking draft creation", async (database) => {
        const inserted = await database.query(
          `INSERT INTO booking_drafts (
             id, conversation_id, workflow_id, workflow_type, status, draft_schema_version, workflow_version,
             draft_version, create_idempotency_key, last_normalized_turn_id, last_extraction_version,
             required_field_evaluation_version, state_json, created_at, updated_at, last_activity_at, expires_at,
             completed_at, cancelled_at, restarted_from_draft_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
           ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
          [values.id, values.conversationId, values.workflowId, values.workflowType, values.status, values.draftSchemaVersion,
            values.workflowVersion, values.draftVersion, values.createIdempotencyKey, values.lastNormalizedTurnId,
            values.lastExtractionVersion, values.requiredFieldEvaluationVersion, values.state, values.createdAt, values.updatedAt,
            values.lastActivityAt, values.expiresAt, values.completedAt, values.cancelledAt, values.restartedFromDraftId],
        );
        if (inserted.rows[0]) return { created: true, draft: rowToDomain(inserted.rows[0], { maxStateBytes }) };
        const byKey = await database.query(`SELECT ${COLUMNS} FROM booking_drafts WHERE create_idempotency_key = $1`, [values.createIdempotencyKey]);
        const existing = byKey.rows[0] ? byKey.rows[0] : await database.query(
          `SELECT ${COLUMNS} FROM booking_drafts WHERE conversation_id = $1 AND status IN ('active', 'paused') ORDER BY updated_at DESC, id ASC LIMIT 1`,
          [values.conversationId],
        ).then((result) => result.rows[0]);
        if (!existing) throw repositoryConflict("The active booking draft could not be resolved after a concurrent insert.", { details: { reason: "create_conflict" } });
        return { created: false, draft: rowToDomain(existing, { maxStateBytes }) };
      });
    },

    async findById(draftId) {
      const id = requiredUuid(draftId, "draftId");
      return run("booking draft lookup", () => findById(queryExecutor, id));
    },

    async findForConversation(draftId, conversationId) {
      const id = requiredUuid(draftId, "draftId");
      const owner = requiredUuid(conversationId, "conversationId");
      return run("conversation-scoped booking draft lookup", async () => {
        const draft = await findById(queryExecutor, id);
        if (draft && draft.conversationId !== owner) throw repositoryConflict("The booking draft belongs to another conversation.", { details: { reason: "ownership" } });
        return draft;
      });
    },

    async findForResume(conversationId, { now = new Date() } = {}) {
      const owner = requiredUuid(conversationId, "conversationId");
      const at = timestamp(now, "resume time");
      return atomic("booking draft resume lookup", async (database) => {
        const result = await database.query(
          `SELECT ${COLUMNS} FROM booking_drafts
           WHERE conversation_id = $1
           ORDER BY CASE WHEN status IN ('active', 'paused') THEN 0 ELSE 1 END, updated_at DESC, id ASC
           LIMIT 1 FOR UPDATE`,
          [owner],
        );
        if (!result.rows[0]) return undefined;
        let row = result.rows[0];
        if (["active", "paused"].includes(row.status) && new Date(row.expires_at).getTime() <= new Date(at).getTime()) {
          const current = rowToDomain(row, { maxStateBytes });
          const lifecycleState = lifecycleStateFor(current, {
            commandFingerprint: null,
            normalizedTurnId: null,
            action: "expire",
            statusBefore: row.status,
            statusAfter: "expired",
            appliedAt: at,
            replacementDraftId: null,
          });
          const state = stateJson({ ...stateFromRecord(current), lifecycleState }, maxStateBytes);
          const expired = await database.query(
            `UPDATE booking_drafts SET status = 'expired', draft_version = draft_version + 1, state_json = $2, updated_at = $3
             WHERE id = $1 AND status IN ('active', 'paused') RETURNING ${COLUMNS}`,
            [row.id, state, at],
          );
          row = expired.rows[0] || row;
        }
        return rowToDomain(row, { maxStateBytes });
      });
    },

    async updateVersioned(input = {}) {
      const values = draftValues(input, { maxStateBytes });
      const expected = boundedVersion(input.expectedDraftVersion, "expectedDraftVersion");
      return atomic("booking draft versioned update", async (database) => {
        const current = await findById(database, values.id, { forUpdate: true });
        if (!current) throw repositoryNotFound("Booking draft");
        if (current.conversationId !== values.conversationId) throw repositoryConflict("The booking draft belongs to another conversation.", { details: { reason: "ownership" } });
        if (current.workflowId !== values.workflowId) throw repositoryConflict("The booking workflow does not match the draft.", { details: { reason: "workflow_mismatch" } });
        if (current.status === "expired") throw repositoryConflict("The booking draft has expired.", { details: { reason: "expired" } });
        if (current.status === "paused") throw repositoryConflict("The booking draft is paused.", { details: { reason: "paused" } });
        if (["completed", "cancelled"].includes(current.status)) throw repositoryConflict("The booking draft is terminal.", { details: { reason: "terminal" } });
        if (current.lastNormalizedTurnId && current.lastNormalizedTurnId === values.lastNormalizedTurnId) return { outcome: "duplicate", draft: current };
        if (new Date(current.expiresAt).getTime() <= new Date(values.updatedAt).getTime()) {
          const lifecycleState = lifecycleStateFor(current, {
            commandFingerprint: null,
            normalizedTurnId: null,
            action: "expire",
            statusBefore: "active",
            statusAfter: "expired",
            appliedAt: values.updatedAt,
            replacementDraftId: null,
          });
          const expiredState = stateJson({ ...stateFromRecord(current), lifecycleState }, maxStateBytes);
          const expired = await database.query(`UPDATE booking_drafts SET status = 'expired', draft_version = draft_version + 1, state_json = $2, updated_at = $3 WHERE id = $1 AND status = 'active' RETURNING ${COLUMNS}`, [values.id, expiredState, values.updatedAt]);
          return { outcome: "expired", draft: rowToDomain(expired.rows[0] || current, { maxStateBytes }) };
        }
        if (current.draftVersion !== expected) throw repositoryConflict("The booking draft version is stale.", { details: { reason: "version_conflict" } });
        const nextState = stateJson({
          ...values.state,
          lifecycleState: current.lifecycleState,
        }, maxStateBytes);
        const next = await database.query(
          `UPDATE booking_drafts SET
             status = $2, draft_version = draft_version + 1, workflow_version = $3, state_json = $4,
             last_normalized_turn_id = $5, last_extraction_version = $6, required_field_evaluation_version = $7,
             updated_at = $8, last_activity_at = $9, expires_at = $10, completed_at = $11, cancelled_at = $12
           WHERE id = $1 AND conversation_id = $13 AND draft_version = $14 AND status = 'active'
           RETURNING ${COLUMNS}`,
          [values.id, values.status, values.workflowVersion, nextState, values.lastNormalizedTurnId, values.lastExtractionVersion,
            values.requiredFieldEvaluationVersion, values.updatedAt, input.refreshActivity === false ? current.lastActivityAt : values.lastActivityAt,
            input.refreshActivity === false ? current.expiresAt : values.expiresAt, values.completedAt, values.cancelledAt,
            values.conversationId, expected],
        );
        if (!next.rows[0]) throw repositoryConflict("The booking draft version is stale.", { details: { reason: "version_conflict" } });
        return { outcome: "updated", draft: rowToDomain(next.rows[0], { maxStateBytes }) };
      });
    },

    async applyLifecycle(input = {}) {
      const command = bookingDraftLifecycleCommandSchema.parse(input.command || input);
      const fingerprint = String(input.commandFingerprint || "");
      if (!/^[a-f0-9]{64}$/.test(fingerprint)) throw repositoryValidationError("The booking lifecycle command fingerprint is invalid.");
      if (bookingDraftLifecycleCommandFingerprint(command) !== fingerprint) throw repositoryValidationError("The booking lifecycle command fingerprint does not match the command.");
      const expected = boundedVersion(command.expectedDraftVersion, "expectedDraftVersion");
      const nextStatus = input.nextStatus ? String(input.nextStatus) : null;
      const nextLastActivityAt = input.nextLastActivityAt ? timestamp(input.nextLastActivityAt, "lifecycle activity time") : null;
      const nextExpiresAt = input.nextExpiresAt ? timestamp(input.nextExpiresAt, "lifecycle expiry time") : null;
      const nextState = input.nextState ? stateJson(input.nextState, maxStateBytes) : null;
      const restartCancelledState = input.restartCancelledState ? stateJson(input.restartCancelledState, maxStateBytes) : null;
      const restartExpiredState = input.restartExpiredState ? stateJson(input.restartExpiredState, maxStateBytes) : null;
      return atomic("booking draft lifecycle transition", async (database) => {
        const current = await findById(database, command.draftId, { forUpdate: true });
        if (!current) throw repositoryNotFound("Booking draft");
        if (current.conversationId !== command.conversationId) throw repositoryConflict("The booking draft belongs to another conversation.", { details: { reason: "ownership" } });

        const replay = current.lifecycleState.applied.find((event) => event.commandFingerprint === fingerprint);
        if (replay) {
          const replacementDraft = replay.replacementDraftId ? await findById(database, replay.replacementDraftId) : null;
          return { outcome: "duplicate", draft: current, replacementDraft };
        }

        if (command.action !== "restart" && ["active", "paused"].includes(current.status) && new Date(current.expiresAt).getTime() <= new Date(command.now).getTime()) {
          const lifecycleState = lifecycleStateFor(current, {
            commandFingerprint: null,
            normalizedTurnId: null,
            action: "expire",
            statusBefore: current.status,
            statusAfter: "expired",
            appliedAt: command.now,
            replacementDraftId: null,
          });
          const expiredState = stateJson({ ...stateFromRecord(current), lifecycleState }, maxStateBytes);
          const expired = await database.query(
            `UPDATE booking_drafts SET status = 'expired', draft_version = draft_version + 1, state_json = $2, updated_at = $3
             WHERE id = $1 AND status IN ('active', 'paused') RETURNING ${COLUMNS}`,
            [current.draftId, expiredState, command.now],
          );
          return { outcome: "expired", draft: rowToDomain(expired.rows[0] || current, { maxStateBytes }) };
        }

        if (current.draftVersion !== expected) throw repositoryConflict("The booking draft version is stale.", { details: { reason: "version_conflict" } });

        if (command.action === "restart") {
          if (current.status === "completed") throw repositoryConflict("The completed booking draft cannot be restarted.", { details: { reason: "terminal" } });
          if (!["active", "paused", "expired", "cancelled"].includes(current.status)) throw repositoryConflict("The booking draft cannot be restarted from its current state.", { details: { reason: "lifecycle_transition" } });
          if (!restartCancelledState || !restartExpiredState || !input.restartDraftValues) throw repositoryValidationError("Restart state is incomplete.");

          const effectiveStatus = ["active", "paused"].includes(current.status) && new Date(current.expiresAt).getTime() <= new Date(command.now).getTime()
            ? "expired"
            : current.status;
          const sourceStatus = ["active", "paused"].includes(effectiveStatus) ? "cancelled" : effectiveStatus;
          const sourceState = sourceStatus === "cancelled" ? restartCancelledState : restartExpiredState;
          const sourceLastActivityAt = sourceStatus === "cancelled" && current.status !== "cancelled" ? command.now : current.lastActivityAt;
          const sourceCancelledAt = sourceStatus === "cancelled" ? current.cancelledAt || command.now : null;
          if (sourceState.workflowState.workflowId !== current.workflowId || sourceState.workflowState.conversationId !== current.conversationId) {
            throw repositoryConflict("The restarted source state does not belong to the current workflow.", { details: { reason: "workflow_mismatch" } });
          }
          const restartValues = draftValues({
            ...input.restartDraftValues,
            conversationId: command.conversationId,
            status: "active",
            restartedFromDraftId: current.draftId,
          }, { maxStateBytes });
          if (restartValues.conversationId !== current.conversationId) throw repositoryConflict("The restarted draft belongs to another conversation.", { details: { reason: "ownership" } });
          if (restartValues.workflowId === current.workflowId) throw repositoryValidationError("A restarted draft must use a new workflow identity.");

          const updatedSource = await database.query(
            `UPDATE booking_drafts SET
               status = $2, draft_version = draft_version + 1, workflow_version = $3, state_json = $4,
               last_normalized_turn_id = $5, updated_at = $6, last_activity_at = $7, expires_at = $8,
               completed_at = NULL, cancelled_at = $9
             WHERE id = $1 AND conversation_id = $10 AND draft_version = $11
             RETURNING ${COLUMNS}`,
            [current.draftId, sourceStatus, sourceState.workflowState.flowVersion, sourceState,
              command.normalizedTurnId, command.now,
              sourceLastActivityAt,
              current.expiresAt, sourceCancelledAt,
              current.conversationId, expected],
          );
          if (!updatedSource.rows[0]) throw repositoryConflict("The booking draft version is stale.", { details: { reason: "version_conflict" } });

          const inserted = await database.query(
            `INSERT INTO booking_drafts (
               id, conversation_id, workflow_id, workflow_type, status, draft_schema_version, workflow_version,
               draft_version, create_idempotency_key, last_normalized_turn_id, last_extraction_version,
               required_field_evaluation_version, state_json, created_at, updated_at, last_activity_at, expires_at,
               completed_at, cancelled_at, restarted_from_draft_id
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
             RETURNING ${COLUMNS}`,
            [restartValues.id, restartValues.conversationId, restartValues.workflowId, restartValues.workflowType, restartValues.status,
              restartValues.draftSchemaVersion, restartValues.workflowVersion, restartValues.draftVersion, restartValues.createIdempotencyKey,
              restartValues.lastNormalizedTurnId, restartValues.lastExtractionVersion, restartValues.requiredFieldEvaluationVersion,
              restartValues.state, restartValues.createdAt, restartValues.updatedAt, restartValues.lastActivityAt, restartValues.expiresAt,
              restartValues.completedAt, restartValues.cancelledAt, restartValues.restartedFromDraftId],
          );
          return {
            outcome: "updated",
            draft: rowToDomain(updatedSource.rows[0], { maxStateBytes }),
            replacementDraft: rowToDomain(inserted.rows[0], { maxStateBytes }),
          };
        }

        if (!["pause", "resume", "cancel"].includes(command.action) || !nextState || !nextStatus || !nextLastActivityAt || !nextExpiresAt) {
          throw repositoryValidationError("The booking lifecycle transition is incomplete.");
        }
        if (lifecycleTargetFor(current.status, command.action) !== nextStatus) {
          throw repositoryConflict("The booking lifecycle transition is not allowed.", { details: { reason: "lifecycle_transition" } });
        }
        const parsedNextState = nextState;
        if (parsedNextState.workflowState.workflowId !== current.workflowId) throw repositoryConflict("The booking workflow does not match the draft.", { details: { reason: "workflow_mismatch" } });
        if (command.action === "cancel" && parsedNextState.workflowState.status !== "cancelled") throw repositoryValidationError("Cancelled drafts require a cancelled workflow state.");
        const next = await database.query(
          `UPDATE booking_drafts SET
             status = $2, draft_version = draft_version + 1, workflow_version = $3, state_json = $4,
             last_normalized_turn_id = $5, updated_at = $6, last_activity_at = $7, expires_at = $8,
             completed_at = NULL, cancelled_at = $9
           WHERE id = $1 AND conversation_id = $10 AND draft_version = $11 AND status IN ('active', 'paused')
           RETURNING ${COLUMNS}`,
          [current.draftId, nextStatus, parsedNextState.workflowState.flowVersion, nextState, command.normalizedTurnId,
            command.now, nextLastActivityAt, nextExpiresAt, nextStatus === "cancelled" ? command.now : null,
            current.conversationId, expected],
        );
        if (!next.rows[0]) throw repositoryConflict("The booking draft version is stale.", { details: { reason: "version_conflict" } });
        return { outcome: "updated", draft: rowToDomain(next.rows[0], { maxStateBytes }), replacementDraft: null };
      });
    },

    async expireIfDue(input = {}) {
      const id = requiredUuid(input.draftId, "draftId");
      const owner = requiredUuid(input.conversationId, "conversationId");
      const at = timestamp(input.now, "expiry time");
      return atomic("booking draft expiry", async (database) => {
        const current = await findById(database, id, { forUpdate: true });
        if (!current) throw repositoryNotFound("Booking draft");
        if (current.conversationId !== owner) throw repositoryConflict("The booking draft belongs to another conversation.", { details: { reason: "ownership" } });
        if (!["active", "paused"].includes(current.status) || new Date(current.expiresAt).getTime() > new Date(at).getTime()) return { changed: false, draft: current };
        const lifecycleState = lifecycleStateFor(current, {
          commandFingerprint: null,
          normalizedTurnId: null,
          action: "expire",
          statusBefore: current.status,
          statusAfter: "expired",
          appliedAt: at,
          replacementDraftId: null,
        });
        const expiredState = stateJson({ ...stateFromRecord(current), lifecycleState }, maxStateBytes);
        const result = await database.query(`UPDATE booking_drafts SET status = 'expired', draft_version = draft_version + 1, state_json = $2, updated_at = $3 WHERE id = $1 AND status IN ('active', 'paused') RETURNING ${COLUMNS}`, [id, expiredState, at]);
        return { changed: Boolean(result.rows[0]), draft: rowToDomain(result.rows[0] || current, { maxStateBytes }) };
      });
    },

    async findExpired({ now = new Date(), limit = 100 } = {}) {
      const at = timestamp(now, "expiry listing time");
      const bounded = Number(limit);
      if (!Number.isInteger(bounded) || bounded < 1 || bounded > 500) throw repositoryValidationError("Booking draft expiry limit is invalid.");
      return run("expired booking draft listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${COLUMNS} FROM booking_drafts WHERE status IN ('active', 'paused') AND expires_at <= $1 ORDER BY expires_at ASC, id ASC LIMIT $2`,
          [at, bounded],
        );
        return result.rows.map((row) => rowToDomain(row, { maxStateBytes }));
      });
    },
  });
}
