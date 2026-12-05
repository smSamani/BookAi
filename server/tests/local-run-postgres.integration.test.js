import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createIsolatedTestDatabase, openExistingTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createCustomerResponseOutboxService } from "../services/customerResponseOutboxService.js";
import { CUSTOMER_LANGUAGE_POLICY_VERSION } from "../../shared/contracts/customerLanguage.js";
import { createDeterministicCustomerResponseVersionMetadata } from "../../shared/contracts/agentVersionMetadata.js";

const availability = await probeTestDatabase();
const FIXED_START = "2026-08-11T10:00:00.000Z";
const FIXED_END = "2026-08-11T10:00:00.125Z";
const VERSION_METADATA_CONFIG = Object.freeze({ releaseVersion: "test-fixture" });
const VERSION_METADATA = createDeterministicCustomerResponseVersionMetadata({
  releaseVersion: VERSION_METADATA_CONFIG.releaseVersion,
  templateKey: "booking.created",
  templateVersion: "v1",
  responseFlowVersion: "customer-response-flow-v1",
  languagePolicyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
});

function startInput(conversationId, overrides = {}) {
  return {
    conversationId,
    invocationId: randomUUID(),
    channel: "whatsapp",
    workflowType: "booking",
    workflowId: randomUUID(),
    workflowVersion: 1,
    route: "agent_graph",
    directive: "FOUNDATION",
    policyCodes: ["LOCAL_RUN_CONTRACT_ENFORCED"],
    nodePath: ["agent_graph"],
    versionMetadata: VERSION_METADATA,
    startedAt: FIXED_START,
    ...overrides,
  };
}

async function createConversation(repositories, label = "local-run") {
  const identity = await repositories.channelIdentityRepository.createOrResolveChannelIdentity({
    id: randomUUID(),
    customerId: null,
    channel: "whatsapp",
    externalUserId: `${label}-${randomUUID()}`,
    channelMetadata: { fixture: true, source: "local-run-test" },
    createdAt: FIXED_START,
    lastSeenAt: FIXED_START,
  });
  return repositories.conversationRepository.createConversation({
    id: randomUUID(),
    customerId: null,
    channelIdentityId: identity.identity.id,
    createdAt: FIXED_START,
    updatedAt: FIXED_START,
  });
}

function responseCommand(conversationId, workflowId = randomUUID()) {
  return {
    responseId: randomUUID(),
    responseRequestId: randomUUID(),
    conversationId,
    idempotencyKey: `customer-response-v1:${"a".repeat(64)}`,
    channel: "whatsapp",
    content: { type: "text", text: "Safe fixture response" },
    provenance: {
      workflowType: "booking",
      workflowId,
      workflowVersion: 4,
      directive: "BOOKING_CREATED",
      templateKey: "booking.created",
      templateVersion: "v1",
      locale: "en",
      languagePolicyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
      responseFlowVersion: "customer-response-flow-v1",
    },
  };
}

describe("P8-T01 PostgreSQL local run logging", {
  skip: availability.available ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}`,
}, () => {
  let database;

  beforeEach(async () => {
    database = await createIsolatedTestDatabase();
  });

  afterEach(async () => {
    if (database) await database.cleanup();
    database = undefined;
  });

  it("creates the additive local run table and bounded indexes", async () => {
    const result = await database.pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'local_agent_runs'`,
    );
    assert.deepEqual(result.rows, [{ table_name: "local_agent_runs" }]);
    const indexes = await database.pool.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()
       AND indexname = ANY($1::text[]) ORDER BY indexname`,
      [["local_agent_runs_outbox_unique", "local_agent_runs_response_request_unique", "local_agent_runs_response_unique"]],
    );
    assert.deepEqual(indexes.rows.map((row) => row.indexname), [
      "local_agent_runs_outbox_unique",
      "local_agent_runs_response_request_unique",
      "local_agent_runs_response_unique",
    ]);
    const columns = await database.pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'local_agent_runs' AND column_name = 'version_metadata'`,
    );
    assert.deepEqual(columns.rows, [{ column_name: "version_metadata" }]);
  });

  it("survives connection/service restart with the full bounded lifecycle record", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "restart");
    const input = startInput(conversation.id);
    const created = await repositories.localRunRepository.startRun(input);
    const completed = await repositories.localRunRepository.completeRun({
      runId: created.run.runId,
      outcomeCode: "NO_RESPONSE",
      completedAt: FIXED_END,
    });
    assert.equal(completed.run.durationMs, 125);

    const schema = database.schema;
    await database.close();
    database = await openExistingTestDatabase({ schema });
    const restartedRepositories = createPostgresRepositories({ pool: database.pool });
    const found = await restartedRepositories.localRunRepository.findById(created.run.runId);
    assert.equal(found.status, "completed");
    assert.equal(found.conversationId, conversation.id);
    assert.equal(found.workflowId, input.workflowId);
    assert.equal(found.invocationId, input.invocationId);
    assert.equal(found.outcomeCode, "NO_RESPONSE");
    assert.equal(found.durationMs, 125);
    assert.equal(found.versionMetadata.releaseVersion, "test-fixture");
    assert.equal(found.versionMetadata.responseTemplate.key, "booking.created");
  });

  it("preserves the original version snapshot across replay, deployment change, and restart", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "version-transition");
    const input = startInput(conversation.id, { invocationId: randomUUID() });
    const created = await repositories.localRunRepository.startRun(input);
    const replay = await repositories.localRunRepository.startRun(input);
    assert.equal(replay.created, false);
    assert.equal(replay.run.versionMetadata.releaseVersion, "test-fixture");

    const changedRelease = createDeterministicCustomerResponseVersionMetadata({
      releaseVersion: "git-deployed-release-b",
      templateKey: "booking.created",
      templateVersion: "v1",
      responseFlowVersion: "customer-response-flow-v1",
      languagePolicyVersion: CUSTOMER_LANGUAGE_POLICY_VERSION,
    });
    await assert.rejects(
      repositories.localRunRepository.startRun({ ...input, versionMetadata: changedRelease }),
      (error) => error.code === "repository_conflict",
    );

    const schema = database.schema;
    await database.close();
    database = await openExistingTestDatabase({ schema });
    const restartedRepositories = createPostgresRepositories({ pool: database.pool });
    const found = await restartedRepositories.localRunRepository.findById(created.run.runId);
    assert.equal(found.versionMetadata.releaseVersion, "test-fixture");
    assert.equal(found.versionMetadata.responseFlowVersion, "customer-response-flow-v1");
  });

  it("projects a historical null snapshot as explicit legacy evidence", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "legacy-version");
    const created = await repositories.localRunRepository.startRun(startInput(conversation.id));
    await database.pool.query("UPDATE local_agent_runs SET version_metadata = NULL WHERE run_id = $1", [created.run.runId]);
    const found = await repositories.localRunRepository.findById(created.run.runId);
    assert.equal(found.versionMetadata.releaseVersion, "legacy_unknown");
    assert.equal(found.versionMetadata.graph.usage, "legacy_unknown");
  });

  it("makes concurrent starts idempotent and rejects a contradictory replay", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "concurrent");
    const input = startInput(conversation.id);
    const results = await Promise.all(Array.from({ length: 8 }, () => repositories.localRunRepository.startRun(input)));
    assert.equal(results.filter((result) => result.created).length, 1);
    assert.equal(new Set(results.map((result) => result.run.runId)).size, 1);
    await assert.rejects(
      repositories.localRunRepository.startRun({ ...input, workflowId: randomUUID() }),
      (error) => error.code === "repository_conflict",
    );
  });

  it("finalizes exactly once and keeps failure/abort states terminal", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "terminal");
    const completedStart = await repositories.localRunRepository.startRun(startInput(conversation.id));
    const first = await repositories.localRunRepository.completeRun({ runId: completedStart.run.runId, outcomeCode: "NO_RESPONSE", completedAt: FIXED_END });
    const replay = await repositories.localRunRepository.completeRun({ runId: completedStart.run.runId, outcomeCode: "NO_RESPONSE", completedAt: FIXED_END });
    assert.equal(first.created, true);
    assert.equal(replay.created, false);

    const failedStart = await repositories.localRunRepository.startRun(startInput(conversation.id));
    const failed = await repositories.localRunRepository.failRun({
      runId: failedStart.run.runId,
      errorCode: "LOCAL_RUN_UNEXPECTED_FAILURE",
      errorCategory: "dependency",
      retryable: true,
      completedAt: FIXED_END,
    });
    assert.equal(failed.run.status, "failed");
    await assert.rejects(
      repositories.localRunRepository.completeRun({ runId: failedStart.run.runId, outcomeCode: "NO_RESPONSE", completedAt: FIXED_END }),
      (error) => error.code === "repository_conflict",
    );

    const abortedStart = await repositories.localRunRepository.startRun(startInput(conversation.id));
    const aborted = await repositories.localRunRepository.abortRun({ runId: abortedStart.run.runId, completedAt: FIXED_END });
    assert.equal(aborted.run.status, "aborted");
    assert.equal((await repositories.localRunRepository.abortRun({ runId: abortedStart.run.runId, completedAt: FIXED_END })).created, false);
  });

  it("links one response, Outbox row, and local run without copying response content", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "response");
    const command = responseCommand(conversation.id);
    const service = createCustomerResponseOutboxService({
      pool: database.pool,
      repositories,
      clock: () => FIXED_START,
      versionMetadataConfig: VERSION_METADATA_CONFIG,
    });
    const first = await service.enqueue(command);
    const replay = await service.enqueue(command);
    assert.equal(first.status, "queued");
    assert.equal(replay.status, "existing");
    assert.equal(first.outboxMessageId, replay.outboxMessageId);

    const localRun = await repositories.localRunRepository.findByResponseId(command.responseId);
    assert.equal(localRun.status, "completed");
    assert.equal(localRun.conversationId, conversation.id);
    assert.equal(localRun.responseId, command.responseId);
    assert.equal(localRun.outboxMessageId, first.outboxMessageId);
    assert.equal(localRun.outcomeCode, "RESPONSE_QUEUED");

    const counts = await database.pool.query(
      `SELECT
        (SELECT COUNT(*)::int FROM local_agent_runs WHERE response_id = $1) AS runs,
        (SELECT COUNT(*)::int FROM outbox_messages WHERE id = $2) AS outbox_rows,
        (SELECT COUNT(*)::int FROM messages WHERE conversation_id = $3 AND direction = 'outbound') AS outbound_messages`,
      [command.responseId, first.outboxMessageId, conversation.id],
    );
    assert.deepEqual(counts.rows[0], { runs: 1, outbox_rows: 1, outbound_messages: 1 });
    const serialized = await database.pool.query("SELECT row_to_json(local_agent_runs) AS record FROM local_agent_runs WHERE run_id = $1", [localRun.runId]);
    assert.doesNotMatch(JSON.stringify(serialized.rows[0].record), /Safe fixture response|response content|phone|email|token|secret/i);
  });

  it("rolls back a response run whose Outbox belongs to another conversation", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const firstConversation = await createConversation(repositories, "owner-a");
    const secondConversation = await createConversation(repositories, "owner-b");
    const command = responseCommand(secondConversation.id);
    const responseService = createCustomerResponseOutboxService({
      pool: database.pool,
      repositories,
      clock: () => FIXED_START,
      versionMetadataConfig: VERSION_METADATA_CONFIG,
    });
    const queued = await responseService.enqueue(command);
    const invalidInput = startInput(firstConversation.id, {
      responseRequestId: command.responseRequestId,
      responseId: command.responseId,
      outboxMessageId: queued.outboxMessageId,
      invocationId: null,
      route: "customer_response",
      directive: command.provenance.directive,
      workflowType: command.provenance.workflowType,
      workflowId: command.provenance.workflowId,
      workflowVersion: command.provenance.workflowVersion,
    });
    await assert.rejects(
      repositories.localRunRepository.startRun(invalidInput),
      (error) => error.code === "repository_conflict",
    );
    const rows = await database.pool.query("SELECT COUNT(*)::int AS count FROM local_agent_runs WHERE conversation_id = $1", [firstConversation.id]);
    assert.equal(rows.rows[0].count, 0);
  });

  it("does not mask contradictory local-run evidence as an idempotent response replay", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const conversation = await createConversation(repositories, "contradiction");
    const otherConversation = await createConversation(repositories, "contradiction-other");
    const command = responseCommand(conversation.id);
    const responseService = createCustomerResponseOutboxService({
      pool: database.pool,
      repositories,
      clock: () => FIXED_START,
      versionMetadataConfig: VERSION_METADATA_CONFIG,
    });
    await responseService.enqueue(command);

    await database.pool.query(
      "UPDATE local_agent_runs SET conversation_id = $2 WHERE response_id = $1",
      [command.responseId, otherConversation.id],
    );

    await assert.rejects(
      responseService.enqueue(command),
      (error) => error.code === "repository_conflict",
    );
  });
});
