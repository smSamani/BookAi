import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  conversationWorkflowContextSchema,
  conversationWorkflowContextResultSchema,
  registerPrimaryWorkflowCommandSchema,
  resumePrimaryWorkflowCommandSchema,
  temporaryIntentSwitchCommandSchema,
  updateTemporaryWorkflowCommandSchema,
  isTemporaryWorkflowTerminal,
} from "../../../shared/contracts/conversationWorkflowContext.js";
import {
  repositoryConflict,
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";
import { requiredUuid } from "./messagingValidation.js";

const CONTEXT_COLUMNS = [
  "conversation_id",
  "context_version",
  "primary_workflow_type",
  "primary_workflow_id",
  "primary_draft_id",
  "temporary_workflow_type",
  "temporary_workflow_id",
  "temporary_status",
  "temporary_started_at",
  "created_at",
  "updated_at",
].join(", ");

const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function fingerprint(value) {
  if (typeof value !== "string" || !FINGERPRINT_PATTERN.test(value)) throw repositoryValidationError("The workflow context command fingerprint is invalid.");
  return value;
}

function contextRowToDomain(row) {
  if (!row?.conversation_id) throw repositoryValidationError("Stored conversation workflow context is invalid.");
  return conversationWorkflowContextSchema.parse({
    version: "conversation-workflow-context-v1",
    conversationId: row.conversation_id,
    primaryWorkflow: row.primary_workflow_id
      ? { type: row.primary_workflow_type, workflowId: row.primary_workflow_id, draftId: row.primary_draft_id }
      : null,
    temporaryWorkflow: row.temporary_workflow_id
      ? { type: row.temporary_workflow_type, workflowId: row.temporary_workflow_id, status: row.temporary_status, startedAt: new Date(row.temporary_started_at).toISOString() }
      : null,
    contextVersion: Number(row.context_version),
    updatedAt: new Date(row.updated_at).toISOString(),
  });
}

function resultFromEvent(row) {
  try {
    return conversationWorkflowContextResultSchema.parse(row.result_json);
  } catch (cause) {
    throw repositoryValidationError("Stored workflow context event result is invalid.", { cause });
  }
}

function duplicateResult(result) {
  return conversationWorkflowContextResultSchema.parse({
    ...result,
    changed: false,
    duplicate: true,
  });
}

function baseResult(action, context, { changed, duplicate, primaryDraftStatus = null } = {}) {
  return conversationWorkflowContextResultSchema.parse({
    action,
    conversationId: context.conversationId,
    context,
    contextVersion: context.contextVersion,
    changed: Boolean(changed),
    duplicate: Boolean(duplicate),
    primaryPreserved: Boolean(context.primaryWorkflow),
    primaryDraftStatus,
    nextCustomerField: null,
    nextSystemAction: "none",
  });
}

function assertExpectedVersion(context, expected) {
  const current = context ? context.contextVersion : 0;
  if (current !== expected) throw repositoryConflict("The conversation workflow context version is stale.", { details: { reason: "version_conflict" } });
}

async function findContext(database, conversationId, { forUpdate = false } = {}) {
  const result = await database.query(
    `SELECT ${CONTEXT_COLUMNS} FROM conversation_workflow_contexts WHERE conversation_id = $1${forUpdate ? " FOR UPDATE" : ""}`,
    [conversationId],
  );
  return result.rows[0] ? contextRowToDomain(result.rows[0]) : null;
}

async function findEvent(database, conversationId, normalizedTurnId, commandFingerprint) {
  const result = await database.query(
    `SELECT command_fingerprint, result_json
     FROM conversation_workflow_context_events
     WHERE conversation_id = $1 AND normalized_turn_id = $2`,
    [conversationId, normalizedTurnId],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.command_fingerprint !== commandFingerprint) {
    throw repositoryConflict("The normalized turn was already applied to another workflow-context action.", { details: { reason: "turn_conflict" } });
  }
  return resultFromEvent(row);
}

async function insertEvent(database, { conversationId, normalizedTurnId, action, commandFingerprint, result }) {
  await database.query(
    `INSERT INTO conversation_workflow_context_events (
       id, conversation_id, normalized_turn_id, action, command_fingerprint,
       context_version, changed, result_json, created_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [
      randomUUID(),
      conversationId,
      normalizedTurnId,
      action,
      commandFingerprint,
      result.contextVersion,
      result.changed,
      JSON.stringify(result),
      result.context.updatedAt,
    ],
  );
}

async function loadAndValidateDraft(database, { conversationId, draftId, workflowId, now }) {
  const result = await database.query(
    `SELECT id, conversation_id, workflow_id, status, expires_at
     FROM booking_drafts
     WHERE id = $1 AND conversation_id = $2
     FOR UPDATE`,
    [draftId, conversationId],
  );
  const row = result.rows[0];
  if (!row) throw repositoryNotFound("Booking draft");
  if (row.workflow_id !== workflowId) throw repositoryConflict("The booking workflow does not match the draft.", { details: { reason: "ownership" } });
  if (!['active', 'paused'].includes(row.status) || new Date(row.expires_at).getTime() <= new Date(now).getTime()) {
    throw repositoryConflict("The primary booking draft is not resumable.", { details: { reason: "primary_not_resumable" } });
  }
  return row;
}

async function loadPrimaryForContext(database, context, now) {
  if (!context?.primaryWorkflow) throw repositoryConflict("The primary booking workflow does not exist.", { details: { reason: "primary_not_found" } });
  return loadAndValidateDraft(database, {
    conversationId: context.conversationId,
    draftId: context.primaryWorkflow.draftId,
    workflowId: context.primaryWorkflow.workflowId,
    now,
  });
}

function contextInsertValues(context) {
  return [
    context.conversationId,
    context.contextVersion,
    context.primaryWorkflow?.type || null,
    context.primaryWorkflow?.workflowId || null,
    context.primaryWorkflow?.draftId || null,
    context.temporaryWorkflow?.type || null,
    context.temporaryWorkflow?.workflowId || null,
    context.temporaryWorkflow?.status || null,
    context.temporaryWorkflow?.startedAt || null,
    context.updatedAt,
    context.updatedAt,
  ];
}

async function insertContext(database, context) {
  const result = await database.query(
    `INSERT INTO conversation_workflow_contexts (
       conversation_id, context_version, primary_workflow_type, primary_workflow_id, primary_draft_id,
       temporary_workflow_type, temporary_workflow_id, temporary_status, temporary_started_at,
       created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING ${CONTEXT_COLUMNS}`,
    contextInsertValues(context),
  );
  return contextRowToDomain(result.rows[0]);
}

async function updateContext(database, context) {
  const result = await database.query(
    `UPDATE conversation_workflow_contexts SET
       context_version = $2,
       primary_workflow_type = $3,
       primary_workflow_id = $4,
       primary_draft_id = $5,
       temporary_workflow_type = $6,
       temporary_workflow_id = $7,
       temporary_status = $8,
       temporary_started_at = $9,
       updated_at = $10
     WHERE conversation_id = $1
     RETURNING ${CONTEXT_COLUMNS}`,
    [
      context.conversationId,
      context.contextVersion,
      context.primaryWorkflow?.type || null,
      context.primaryWorkflow?.workflowId || null,
      context.primaryWorkflow?.draftId || null,
      context.temporaryWorkflow?.type || null,
      context.temporaryWorkflow?.workflowId || null,
      context.temporaryWorkflow?.status || null,
      context.temporaryWorkflow?.startedAt || null,
      context.updatedAt,
    ],
  );
  if (!result.rows[0]) throw repositoryNotFound("Conversation workflow context");
  return contextRowToDomain(result.rows[0]);
}

function normalizedCommand(command, schema) {
  try {
    return schema.parse(command);
  } catch (cause) {
    throw repositoryValidationError("The workflow context command is invalid.", { cause });
  }
}

export function createPostgresConversationWorkflowContextRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required for workflow context writes.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : withTransaction(pool, callback)));

  return Object.freeze({
    async getContext(conversationId) {
      const id = requiredUuid(conversationId, "conversationId");
      return run("conversation workflow context lookup", () => findContext(executor, id));
    },

    async registerPrimary(input = {}) {
      const command = normalizedCommand(input.command || input, registerPrimaryWorkflowCommandSchema);
      const commandFingerprint = fingerprint(input.commandFingerprint);
      return atomic("primary workflow context registration", async (database) => {
        // An absent context row cannot be locked. Serialize initial context
        // creation on the existing owning conversation before checking CAS.
        const owner=await database.query("SELECT id FROM conversations WHERE id=$1 FOR NO KEY UPDATE",[command.conversationId]);
        if(!owner.rowCount)throw repositoryNotFound("Conversation");
        const existing = await findContext(database, command.conversationId, { forUpdate: true });
        const replay = existing ? await findEvent(database, command.conversationId, command.normalizedTurnId, commandFingerprint) : null;
        if (replay) return { outcome: "duplicate", result: duplicateResult(replay) };
        assertExpectedVersion(existing, command.expectedContextVersion);
        const draft = await loadAndValidateDraft(database, {
          conversationId: command.conversationId,
          draftId: command.draftId,
          workflowId: command.primaryWorkflowId,
          now: command.now,
        });
        if (existing?.primaryWorkflow && (
          existing.primaryWorkflow.workflowId !== command.primaryWorkflowId
          || existing.primaryWorkflow.draftId !== command.draftId
        )) {
          if (existing.temporaryWorkflow) {
            throw repositoryConflict("A primary booking cannot be replaced while a temporary workflow context is present.", { details: { reason: "temporary_context_present" } });
          }
          const previous = await database.query("SELECT status FROM booking_drafts WHERE id = $1 AND conversation_id = $2", [existing.primaryWorkflow.draftId, command.conversationId]);
          if (["active", "paused"].includes(previous.rows[0]?.status)) {
            throw repositoryConflict("A different resumable primary booking already exists.", { details: { reason: "primary_already_exists" } });
          }
        }
        const changed = !existing || !existing.primaryWorkflow
          || existing.primaryWorkflow.workflowId !== command.primaryWorkflowId
          || existing.primaryWorkflow.draftId !== command.draftId;
        const next = existing
          ? await updateContext(database, {
            ...existing,
            primaryWorkflow: { type: "booking", workflowId: command.primaryWorkflowId, draftId: command.draftId },
            contextVersion: changed ? existing.contextVersion + 1 : existing.contextVersion,
            updatedAt: changed ? command.now : existing.updatedAt,
          })
          : await insertContext(database, {
            version: "conversation-workflow-context-v1",
            conversationId: command.conversationId,
            primaryWorkflow: { type: "booking", workflowId: command.primaryWorkflowId, draftId: command.draftId },
            temporaryWorkflow: null,
            contextVersion: 1,
            updatedAt: command.now,
          });
        const result = baseResult("register_primary", next, { changed, primaryDraftStatus: draft.status });
        await insertEvent(database, { conversationId: command.conversationId, normalizedTurnId: command.normalizedTurnId, action: "register_primary", commandFingerprint, result });
        return { outcome: changed ? "updated" : "unchanged", result };
      });
    },

    async switchToTemporary(input = {}) {
      const command = normalizedCommand(input.command || input, temporaryIntentSwitchCommandSchema);
      const commandFingerprint = fingerprint(input.commandFingerprint);
      const temporaryWorkflowId = requiredUuid(input.temporaryWorkflowId, "temporaryWorkflowId");
      return atomic("temporary status workflow switch", async (database) => {
        // An absent context row cannot be locked. Serialize initial context
        // creation on the existing owning conversation before checking CAS.
        const owner=await database.query("SELECT id FROM conversations WHERE id=$1 FOR NO KEY UPDATE",[command.conversationId]);
        if(!owner.rowCount)throw repositoryNotFound("Conversation");
        const existing = await findContext(database, command.conversationId, { forUpdate: true });
        const replay = existing ? await findEvent(database, command.conversationId, command.normalizedTurnId, commandFingerprint) : null;
        if (replay) return { outcome: "duplicate", result: duplicateResult(replay) };
        assertExpectedVersion(existing, command.expectedContextVersion);
        const draft = await loadAndValidateDraft(database, {
          conversationId: command.conversationId,
          draftId: command.sourceDraftId,
          workflowId: command.sourceWorkflowId,
          now: command.now,
        });
        if (existing?.primaryWorkflow && (
          existing.primaryWorkflow.workflowId !== command.sourceWorkflowId
          || existing.primaryWorkflow.draftId !== command.sourceDraftId
        )) {
          throw repositoryConflict("The requested primary booking is not the conversation-owned primary workflow.", { details: { reason: "primary_mismatch" } });
        }
        if (existing?.temporaryWorkflow && !isTemporaryWorkflowTerminal(existing.temporaryWorkflow.status)) {
          throw repositoryConflict("A temporary status workflow is already active.", { details: { reason: "temporary_already_active" } });
        }
        const next = existing
          ? await updateContext(database, {
            ...existing,
            primaryWorkflow: existing.primaryWorkflow || { type: "booking", workflowId: command.sourceWorkflowId, draftId: command.sourceDraftId },
            temporaryWorkflow: { type: "status", workflowId: temporaryWorkflowId, status: "active", startedAt: command.now },
            contextVersion: existing.contextVersion + 1,
            updatedAt: command.now,
          })
          : await insertContext(database, {
            version: "conversation-workflow-context-v1",
            conversationId: command.conversationId,
            primaryWorkflow: { type: "booking", workflowId: command.sourceWorkflowId, draftId: command.sourceDraftId },
            temporaryWorkflow: { type: "status", workflowId: temporaryWorkflowId, status: "active", startedAt: command.now },
            contextVersion: 1,
            updatedAt: command.now,
          });
        const result = baseResult("switch_to_status", next, { changed: true, primaryDraftStatus: draft.status });
        await insertEvent(database, { conversationId: command.conversationId, normalizedTurnId: command.normalizedTurnId, action: "switch_to_status", commandFingerprint, result });
        return { outcome: "updated", result };
      });
    },

    async updateTemporary(input = {}) {
      const command = normalizedCommand(input.command || input, updateTemporaryWorkflowCommandSchema);
      const commandFingerprint = fingerprint(input.commandFingerprint);
      return atomic("temporary workflow status update", async (database) => {
        const existing = await findContext(database, command.conversationId, { forUpdate: true });
        if (!existing) throw repositoryNotFound("Conversation workflow context");
        const replay = await findEvent(database, command.conversationId, command.normalizedTurnId, commandFingerprint);
        if (replay) return { outcome: "duplicate", result: duplicateResult(replay) };
        assertExpectedVersion(existing, command.expectedContextVersion);
        if (!existing.temporaryWorkflow || existing.temporaryWorkflow.workflowId !== command.temporaryWorkflowId) {
          throw repositoryConflict("The temporary workflow does not belong to this conversation.", { details: { reason: "temporary_ownership" } });
        }
        if (isTemporaryWorkflowTerminal(existing.temporaryWorkflow.status) && existing.temporaryWorkflow.status !== command.status) {
          throw repositoryConflict("A terminal temporary workflow cannot change status.", { details: { reason: "temporary_terminal" } });
        }
        const changed = existing.temporaryWorkflow.status !== command.status;
        const next = changed
          ? await updateContext(database, {
            ...existing,
            temporaryWorkflow: { ...existing.temporaryWorkflow, status: command.status },
            contextVersion: existing.contextVersion + 1,
            updatedAt: command.now,
          })
          : existing;
        const result = baseResult("update_temporary", next, { changed });
        await insertEvent(database, { conversationId: command.conversationId, normalizedTurnId: command.normalizedTurnId, action: "update_temporary", commandFingerprint, result });
        return { outcome: changed ? "updated" : "unchanged", result };
      });
    },

    async returnToPrimary(input = {}) {
      const command = normalizedCommand(input.command || input, resumePrimaryWorkflowCommandSchema);
      const commandFingerprint = fingerprint(input.commandFingerprint);
      return atomic("temporary workflow return to booking", async (database) => {
        const existing = await findContext(database, command.conversationId, { forUpdate: true });
        if (!existing) throw repositoryNotFound("Conversation workflow context");
        const replay = await findEvent(database, command.conversationId, command.normalizedTurnId, commandFingerprint);
        if (replay) return { outcome: "duplicate", result: duplicateResult(replay) };
        assertExpectedVersion(existing, command.expectedContextVersion);
        if (!existing.temporaryWorkflow || existing.temporaryWorkflow.workflowId !== command.temporaryWorkflowId) {
          throw repositoryConflict("The temporary workflow does not belong to this conversation.", { details: { reason: "temporary_ownership" } });
        }
        const draft = await loadPrimaryForContext(database, existing, command.now);
        const next = await updateContext(database, {
          ...existing,
          temporaryWorkflow: null,
          contextVersion: existing.contextVersion + 1,
          updatedAt: command.now,
        });
        const result = baseResult("return_to_booking", next, { changed: true, primaryDraftStatus: draft.status });
        await insertEvent(database, { conversationId: command.conversationId, normalizedTurnId: command.normalizedTurnId, action: "return_to_booking", commandFingerprint, result });
        return { outcome: "updated", result };
      });
    },
  });
}
