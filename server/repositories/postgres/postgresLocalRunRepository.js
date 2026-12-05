import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  deriveLocalRunIdempotencyKey,
  validateLocalRunAbortCommand,
  validateLocalRunCompleteCommand,
  validateLocalRunFailureCommand,
  validateLocalRunRecord,
  validateLocalRunStartCommand,
} from "../../../shared/contracts/localRun.js";
import {
  createLegacyUnknownAgentVersionMetadata,
  serializeAgentVersionMetadata,
  validateAgentVersionMetadata,
  validateNewAgentVersionMetadata,
} from "../../../shared/contracts/agentVersionMetadata.js";
import { repositoryConflict, repositoryNotFound, repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { optionalUuid, requiredUuid, timestamp } from "./messagingValidation.js";

const COLUMNS = [
  "run_id", "conversation_id", "source_turn_id", "processing_batch_id", "invocation_id",
  "response_request_id", "response_id", "outbox_message_id", "idempotency_key", "channel",
  "workflow_type", "workflow_id", "workflow_version", "route", "directive", "status",
  "started_at", "completed_at", "duration_ms", "outcome_code", "error_code", "error_category",
  "retryable", "policy_codes", "node_path", "version_metadata", "created_at", "updated_at",
].join(", ");

const IDEMPOTENCY_PATTERN = /^local-run-v1:(response|request|batch|invocation):[0-9a-f-]{36}$/;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function uuidOrNull(value, field) {
  return value === undefined || value === null || value === "" ? null : requiredUuid(value, field);
}

function idempotencyKey(value) {
  if (typeof value !== "string" || !IDEMPOTENCY_PATTERN.test(value)) throw repositoryValidationError("Local run idempotency key is invalid.");
  return value;
}

function arrayValue(value, field, max) {
  if (!Array.isArray(value) || value.length > max || value.some((entry) => typeof entry !== "string")) {
    throw repositoryValidationError(`${field} is invalid.`);
  }
  return value;
}

function duration(startedAt, completedAt) {
  const value = new Date(completedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_592_000_000) {
    throw repositoryConflict("The local run clock moved backwards or exceeded the bounded duration.");
  }
  return value;
}

function rowToDomain(row) {
  if (!row?.run_id) throw repositoryValidationError("Stored local run row is invalid.");
  return validateLocalRunRecord({
    schemaVersion: "local-run-record-v1",
    runId: row.run_id,
    conversationId: row.conversation_id,
    sourceTurnId: row.source_turn_id || null,
    processingBatchId: row.processing_batch_id || null,
    invocationId: row.invocation_id || null,
    responseRequestId: row.response_request_id || null,
    responseId: row.response_id || null,
    outboxMessageId: row.outbox_message_id || null,
    idempotencyKey: row.idempotency_key,
    channel: row.channel,
    workflowType: row.workflow_type,
    workflowId: row.workflow_id,
    workflowVersion: Number(row.workflow_version),
    route: row.route,
    directive: row.directive,
    status: row.status,
    startedAt: timestamp(row.started_at, "local_run.started_at"),
    completedAt: row.completed_at ? timestamp(row.completed_at, "local_run.completed_at") : null,
    durationMs: row.duration_ms === null || row.duration_ms === undefined ? null : Number(row.duration_ms),
    outcomeCode: row.outcome_code || null,
    errorCode: row.error_code || null,
    errorCategory: row.error_category || null,
    retryable: row.retryable === null || row.retryable === undefined ? null : Boolean(row.retryable),
    policyCodes: Array.isArray(row.policy_codes) ? [...row.policy_codes] : [],
    nodePath: Array.isArray(row.node_path) ? [...row.node_path] : [],
    versionMetadata: row.version_metadata
      ? validateAgentVersionMetadata(row.version_metadata)
      : createLegacyUnknownAgentVersionMetadata(),
    createdAt: timestamp(row.created_at, "local_run.created_at"),
    updatedAt: timestamp(row.updated_at, "local_run.updated_at"),
  });
}

function startValues(input, startedAt) {
  const { runId: suppliedRunId, startedAt: _startedAt, ...commandInput } = input;
  const command = validateLocalRunStartCommand(commandInput);
  const at = timestamp(startedAt, "local run startedAt");
  return {
    runId: requiredUuid(suppliedRunId || randomUUID(), "runId"),
    conversationId: command.conversationId,
    sourceTurnId: uuidOrNull(command.sourceTurnId, "sourceTurnId"),
    processingBatchId: uuidOrNull(command.processingBatchId, "processingBatchId"),
    invocationId: uuidOrNull(command.invocationId, "invocationId"),
    responseRequestId: uuidOrNull(command.responseRequestId, "responseRequestId"),
    responseId: uuidOrNull(command.responseId, "responseId"),
    outboxMessageId: uuidOrNull(command.outboxMessageId, "outboxMessageId"),
    idempotencyKey: idempotencyKey(deriveLocalRunIdempotencyKey(command)),
    channel: command.channel,
    workflowType: command.workflowType,
    workflowId: command.workflowId,
    workflowVersion: command.workflowVersion,
    route: command.route,
    directive: command.directive,
    policyCodes: arrayValue(command.policyCodes, "policyCodes", 16),
    nodePath: arrayValue(command.nodePath, "nodePath", 32),
    versionMetadata: validateNewAgentVersionMetadata(command.versionMetadata),
    startedAt: at,
  };
}

function comparableStart(run, values) {
  return run.conversationId === values.conversationId
    && run.sourceTurnId === values.sourceTurnId
    && run.processingBatchId === values.processingBatchId
    && run.invocationId === values.invocationId
    && run.responseRequestId === values.responseRequestId
    && run.responseId === values.responseId
    && run.outboxMessageId === values.outboxMessageId
    && run.idempotencyKey === values.idempotencyKey
    && run.channel === values.channel
    && run.workflowType === values.workflowType
    && run.workflowId === values.workflowId
    && run.workflowVersion === values.workflowVersion
    && run.route === values.route
    && run.directive === values.directive
    && serializeAgentVersionMetadata(run.versionMetadata) === serializeAgentVersionMetadata(values.versionMetadata);
}

function responseLinkValues(input) {
  const responseId = optionalUuid(input.responseId, "responseId");
  const outboxMessageId = optionalUuid(input.outboxMessageId, "outboxMessageId");
  const responseRequestId = optionalUuid(input.responseRequestId, "responseRequestId");
  if ((responseId === null) !== (outboxMessageId === null)) throw repositoryValidationError("Response and Outbox linkage must be supplied together.");
  return { responseId, outboxMessageId, responseRequestId };
}

async function selectById(queryExecutor, runId, { forUpdate = false } = {}) {
  const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM local_agent_runs WHERE run_id = $1${forUpdate ? " FOR UPDATE" : ""}`, [runId]);
  return result.rows[0] ? rowToDomain(result.rows[0]) : undefined;
}

async function selectByIdempotencyKey(queryExecutor, key) {
  const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM local_agent_runs WHERE idempotency_key = $1`, [key]);
  return result.rows[0] ? rowToDomain(result.rows[0]) : undefined;
}

async function selectByResponseId(queryExecutor, responseId) {
  const result = await queryExecutor.query(`SELECT ${COLUMNS} FROM local_agent_runs WHERE response_id = $1`, [responseId]);
  return result.rows[0] ? rowToDomain(result.rows[0]) : undefined;
}

async function assertResponseLink(queryExecutor, { run, responseId, responseRequestId, outboxMessageId }) {
  const result = await queryExecutor.query(
    `SELECT outbox.id, outbox.conversation_id, outbox.channel, outbox.message_id,
            message.conversation_id AS message_conversation_id,
            message.channel AS message_channel,
            message.metadata_json->>'responseId' AS response_id,
            message.metadata_json->>'responseRequestId' AS response_request_id
     FROM outbox_messages outbox
     LEFT JOIN messages message ON message.id = outbox.message_id
     WHERE outbox.id = $1`,
    [outboxMessageId],
  );
  const row = result.rows[0];
  if (!row
    || row.conversation_id !== run.conversationId
    || row.channel !== run.channel
    || row.message_conversation_id !== run.conversationId
    || row.message_channel !== run.channel
    || row.response_id !== responseId
    || (responseRequestId && row.response_request_id !== responseRequestId)) {
    throw repositoryConflict("The local run response linkage is invalid.");
  }
}

export function createPostgresLocalRunRepository({ executor, pool, client } = {}) {
  assertExecutor(executor);
  if (client && typeof client.release !== "function") throw new TypeError("A PostgreSQL transaction client is required.");
  if (!client && (!pool || typeof pool.connect !== "function")) throw new TypeError("A PostgreSQL pool is required.");
  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(executor) : pool ? withTransaction(pool, callback) : callback(executor)));

  return Object.freeze({
    async startRun(input = {}) {
      const values = startValues(input, input.startedAt || new Date());
      return atomic("local run creation", async (queryExecutor) => {
        const inserted = await queryExecutor.query(
          `INSERT INTO local_agent_runs (
             run_id, conversation_id, source_turn_id, processing_batch_id, invocation_id,
             response_request_id, response_id, outbox_message_id, idempotency_key, channel, workflow_type,
             workflow_id, workflow_version, route, directive, status, started_at,
             policy_codes, node_path, version_metadata, created_at, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'running', $16, $17, $18, $19, $16, $16)
           ON CONFLICT (idempotency_key) DO NOTHING
           RETURNING ${COLUMNS}`,
          [values.runId, values.conversationId, values.sourceTurnId, values.processingBatchId, values.invocationId,
            values.responseRequestId, values.responseId, values.outboxMessageId, values.idempotencyKey, values.channel,
            values.workflowType, values.workflowId, values.workflowVersion, values.route, values.directive,
            values.startedAt, values.policyCodes, values.nodePath, values.versionMetadata],
        );
        if (inserted.rows[0]) {
          const createdRun = rowToDomain(inserted.rows[0]);
          if (values.responseId) {
            await assertResponseLink(queryExecutor, {
              run: createdRun,
              responseId: values.responseId,
              responseRequestId: values.responseRequestId,
              outboxMessageId: values.outboxMessageId,
            });
          }
          return { created: true, run: createdRun };
        }
        const existing = await selectByIdempotencyKey(queryExecutor, values.idempotencyKey);
        if (!existing) throw repositoryConflict("The local run could not be resolved after a concurrent insert.");
        if (!comparableStart(existing, values)) throw repositoryConflict("The local run idempotency key is bound to different execution data.");
        return { created: false, run: existing };
      });
    },

    async findById(runId) {
      const id = requiredUuid(runId, "runId");
      return run("local run lookup", async () => selectById(executor, id));
    },

    async findByResponseId(responseId) {
      const id = requiredUuid(responseId, "responseId");
      return run("local run response lookup", async () => selectByResponseId(executor, id));
    },

    async completeRun(input = {}) {
      const { completedAt: suppliedCompletedAt, ...commandInput } = input;
      const command = validateLocalRunCompleteCommand(commandInput);
      const completedAt = timestamp(suppliedCompletedAt || new Date(), "local run completedAt");
      return atomic("local run completion", async (queryExecutor) => {
        const current = await selectById(queryExecutor, command.runId, { forUpdate: true });
        if (!current) throw repositoryNotFound("Local run");
        const links = responseLinkValues(command);
        if (current.status !== "running") {
          if (current.status === "completed"
            && current.outcomeCode === command.outcomeCode
            && current.responseId === links.responseId
            && current.outboxMessageId === links.outboxMessageId) return { created: false, run: current };
          throw repositoryConflict("The local run is already terminal.");
        }
        if (command.outcomeCode === "NO_RESPONSE" && (links.responseId || links.outboxMessageId)) {
          throw repositoryValidationError("NO_RESPONSE cannot contain response linkage.");
        }
        if (command.outcomeCode !== "NO_RESPONSE" && (!links.responseId || !links.outboxMessageId)) {
          throw repositoryValidationError("A response outcome requires response and Outbox linkage.");
        }
        if (links.responseId && links.responseId !== current.responseId) throw repositoryConflict("The response does not belong to this local run.");
        if (links.responseRequestId && current.responseRequestId && links.responseRequestId !== current.responseRequestId) throw repositoryConflict("The response request does not belong to this local run.");
        if (links.responseId) await assertResponseLink(queryExecutor, { run: current, ...links });
        const elapsed = duration(current.startedAt, completedAt);
        const result = await queryExecutor.query(
          `UPDATE local_agent_runs
           SET response_request_id = COALESCE(response_request_id, $2),
               response_id = COALESCE(response_id, $3),
               outbox_message_id = COALESCE(outbox_message_id, $4),
               status = 'completed', completed_at = $5, duration_ms = $6,
               outcome_code = $7, updated_at = $5
           WHERE run_id = $1 AND status = 'running'
           RETURNING ${COLUMNS}`,
          [current.runId, links.responseRequestId, links.responseId, links.outboxMessageId, completedAt, elapsed, command.outcomeCode],
        );
        if (!result.rows[0]) throw repositoryConflict("The local run changed while it was being completed.");
        return { created: true, run: rowToDomain(result.rows[0]) };
      });
    },

    async failRun(input = {}) {
      const { completedAt: suppliedCompletedAt, ...commandInput } = input;
      const command = validateLocalRunFailureCommand(commandInput);
      const completedAt = timestamp(suppliedCompletedAt || new Date(), "local run failedAt");
      return atomic("local run failure", async (queryExecutor) => {
        const current = await selectById(queryExecutor, command.runId, { forUpdate: true });
        if (!current) throw repositoryNotFound("Local run");
        if (current.status === "failed"
          && current.errorCode === command.errorCode
          && current.errorCategory === command.errorCategory
          && current.retryable === command.retryable) return { created: false, run: current };
        if (current.status !== "running") throw repositoryConflict("The local run is already terminal.");
        const elapsed = duration(current.startedAt, completedAt);
        const result = await queryExecutor.query(
          `UPDATE local_agent_runs
           SET status = 'failed', completed_at = $2, duration_ms = $3,
               error_code = $4, error_category = $5, retryable = $6, updated_at = $2
           WHERE run_id = $1 AND status = 'running'
           RETURNING ${COLUMNS}`,
          [current.runId, completedAt, elapsed, command.errorCode, command.errorCategory, command.retryable],
        );
        if (!result.rows[0]) throw repositoryConflict("The local run changed while it was being failed.");
        return { created: true, run: rowToDomain(result.rows[0]) };
      });
    },

    async abortRun(input = {}) {
      const { completedAt: suppliedCompletedAt, ...commandInput } = input;
      const command = validateLocalRunAbortCommand(commandInput);
      const completedAt = timestamp(suppliedCompletedAt || new Date(), "local run abortedAt");
      return atomic("local run abortion", async (queryExecutor) => {
        const current = await selectById(queryExecutor, command.runId, { forUpdate: true });
        if (!current) throw repositoryNotFound("Local run");
        if (current.status === "aborted") return { created: false, run: current };
        if (current.status !== "running") throw repositoryConflict("The local run is already terminal.");
        const elapsed = duration(current.startedAt, completedAt);
        const result = await queryExecutor.query(
          `UPDATE local_agent_runs
           SET status = 'aborted', completed_at = $2, duration_ms = $3,
               outcome_code = 'RUN_ABORTED', updated_at = $2
           WHERE run_id = $1 AND status = 'running'
           RETURNING ${COLUMNS}`,
          [current.runId, completedAt, elapsed],
        );
        if (!result.rows[0]) throw repositoryConflict("The local run changed while it was being aborted.");
        return { created: true, run: rowToDomain(result.rows[0]) };
      });
    },
  });
}
