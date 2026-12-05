import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { getDatabaseConfig } from "../db/config.js";
import { createIsolatedTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { withTransaction } from "../db/transaction.js";
import { createJsonRepositories } from "../repositories/json/index.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import {
  assertBookingRepository,
  assertIdempotencyRepository,
  assertMessageRepository,
  assertSettingsRepository,
  RepositoryInterfaceError,
} from "../repositories/interfaces.js";
import { mapPostgresError, repositoryError } from "../repositories/repositoryErrors.js";
import { bookingInputToRow } from "../repositories/postgres/mappers/bookingMapper.js";

function safeTestEnvironment() {
  try {
    getDatabaseConfig({ purpose: "test", env: process.env });
    return true;
  } catch {
    return isStrictPostgresTests(process.env);
  }
}

function makeBookingInput(overrides = {}) {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  return {
    id: randomUUID(),
    reference: `ATA-20260802-${suffix}`,
    customer: {
      name: "Fictional Repository Customer",
      phone: "fixture-phone",
      email: "repository@example.test",
    },
    device: {
      id: "apple-iphone-15",
      brand: "Apple",
      model: "iPhone 15",
      category: "smartphone",
      series: "iPhone",
      releaseYear: 2023,
      turkeyMarketStatus: "recent",
      aliases: [],
      repairTier: "standard",
      partsProfile: "stocked",
      custom: false,
    },
    issues: [{ id: "screen", name: "Screen Replacement", description: "Cracked display." }],
    serviceMethod: "pickup",
    serviceArea: {
      postcode: "34000",
      validFormat: true,
      serviceAvailable: true,
      serviceMethod: "pickup",
      provinceCode: "34",
      province: "Istanbul",
      hubCode: "IST-EU",
      supportedMethods: ["pickup", "technician", "dropoff", "post"],
      inputType: "postcode",
      matchedBy: "postcode_prefix",
      reason: "Fixture service area.",
    },
    appointment: { date: "2026-08-05", slot: "Afternoon" },
    estimate: {
      currency: "TRY",
      minPrice: 1250.25,
      maxPrice: 1800.5,
      timeEstimate: "1.5 Hours",
      estimatedMinutes: 90,
      partsAvailability: "in_stock",
      issues: [{ id: "screen", name: "Screen Replacement" }],
      warnings: [],
      assumptions: ["Fixture estimate."],
      version: "pricing-v1-fixture",
      validUntil: "2026-08-02T13:00:00.000Z",
      manualAssessmentRequired: false,
    },
    intake: { description: "Fixture description.", voiceSummary: null, photoIds: [] },
    statusHistory: [{ status: "submitted", note: "Booking received.", at: "2026-08-02T12:00:00.000Z", actor: "system" }],
    ...overrides,
  };
}

function makeJsonStores() {
  const booking = makeBookingInput();
  const storedBooking = {
    ...booking,
    status: "submitted",
    statusHistory: [{ status: "submitted", note: "Booking received.", at: "2026-08-02T12:00:00.000Z", actor: "system" }],
    messages: [],
    createdAt: "2026-08-02T12:00:00.000Z",
    updatedAt: "2026-08-02T12:00:00.000Z",
  };
  const settings = {
    coverage: { areas: [] },
    pricing: { repairIssues: [], customDevices: [], devicePricing: [] },
    ai: { provider: "gemini", geminiApiKey: "fixture-value", openaiApiKey: "" },
    api_key: "fixture-value",
  };
  let records = [];
  return {
    bookingStore: {
      createBooking: async (input) => input,
      getBooking: async (identifier) => identifier === "booking_fixture" || identifier === storedBooking.id || identifier === storedBooking.reference ? storedBooking : undefined,
      listBookings: async () => [storedBooking],
      updateBookingStatus: async () => storedBooking,
      assignBooking: async () => storedBooking,
      addBookingMessage: async (_identifier, input) => ({ ...storedBooking, messages: [{ id: randomUUID(), ...input, at: "2026-08-02T12:00:00.000Z" }] }),
    },
    settingsStore: {
      readAdminSettings: () => settings,
      writeAdminSettings: (next) => Object.assign(settings, next),
    },
    idempotencyStore: {
      reserveBookingIdempotency: async (input) => ({ status: "reserved", record: { ...input, status: "processing" } }),
      findBookingIdempotency: async () => undefined,
      completeBookingIdempotency: async (input) => ({ ...input, key: input.key, status: "completed", storedResponse: input.response }),
      failBookingIdempotency: async (input) => ({ ...input, key: input.key, status: "failed" }),
      attachBookingToIdempotency: async (input) => ({ ...input, key: input.key, status: "processing" }),
      deleteExpiredBookingIdempotency: async () => 0,
    },
    get records() { return records; },
    set records(value) { records = value; },
  };
}

describe("repository interfaces and compatibility", () => {
  it("exposes all required methods for PostgreSQL and JSON repository bundles", () => {
    const fakeClient = { query: async () => ({ rows: [] }), release() {} };
    const postgres = createPostgresRepositories({ client: fakeClient });
    const stores = makeJsonStores();
    const json = createJsonRepositories(stores);
    for (const bundle of [postgres, json]) {
      assertBookingRepository(bundle.bookingRepository);
      assertMessageRepository(bundle.messageRepository);
      assertSettingsRepository(bundle.settingsRepository);
      assertIdempotencyRepository(bundle.idempotencyRepository);
    }
  });

  it("rejects incomplete repository implementations", () => {
    assert.throws(() => assertBookingRepository({}), RepositoryInterfaceError);
    assert.throws(() => assertMessageRepository({ createMessage() {} }), /findMessageById/);
    assert.throws(() => assertSettingsRepository({ getSetting() {} }), /listSettings/);
    assert.throws(() => assertIdempotencyRepository({ reserve() {} }), /findByKey/);
  });

  it("keeps JSON compatibility on the existing storage boundary", async () => {
    const stores = makeJsonStores();
    const repositories = createJsonRepositories(stores);
    const booking = await repositories.bookingRepository.findBookingByReference("ATA-20260802-" + "A".repeat(6));
    assert.equal(booking, undefined);
    const setting = await repositories.settingsRepository.getSetting("ai");
    assert.equal("geminiApiKey" in setting.value, false);
    assert.equal((await repositories.settingsRepository.getSetting("api_key")).value, null);
    await assert.rejects(
      repositories.settingsRepository.upsertSetting({ key: "provider.apikey", value: "fixture" }),
      /Plaintext secret values/,
    );
    await assert.rejects(
      repositories.settingsRepository.upsertSetting({ key: "safe.__proto__.polluted", value: true }),
      /approved lowercase identifier/,
    );
    assert.equal({}.polluted, undefined);
    const message = await repositories.messageRepository.createMessage({
      bookingId: "booking_fixture",
      role: "customer",
      body: "Fixture message.",
    });
    assert.equal(message.channel, "website");
    assert.equal(message.direction, "inbound");
  });
});

describe("repository mapping and SQL safety", () => {
  it("maps booking input into explicit PostgreSQL fields without losing precision", () => {
    const row = bookingInputToRow(makeBookingInput());
    assert.equal(row.estimateMinPrice, 1250.25);
    assert.equal(row.estimateMaxPrice, 1800.5);
    assert.equal(row.deviceId, "apple-iphone-15");
    assert.deepEqual(row.issueIds, ["screen"]);
    assert.equal(row.historyRows.length, 1);
    assert.equal(row.historyRows[0].source, "system");
  });

  it("keeps SQL parameterised and excludes generic or logging escape hatches", async () => {
    const directories = [
      join(process.cwd(), "server/repositories/postgres"),
      join(process.cwd(), "server/db/transaction.js"),
    ];
    const files = [];
    async function collect(directory) {
      const entries = await readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) await collect(path);
        else if (entry.name.endsWith(".js")) files.push(path);
      }
    }
    for (const directory of directories) {
      if (directory.endsWith("transaction.js")) files.push(directory);
      else await collect(directory);
    }
    for (const file of files) {
      const source = await readFile(file, "utf8");
      assert.doesNotMatch(source, /SELECT\s+\*/i, file);
      assert.doesNotMatch(source, /console\.(?:log|error|warn)/, file);
      assert.doesNotMatch(source, /DATABASE_URL|TEST_DATABASE_URL/, file);
      assert.doesNotMatch(source, /\$\{(?:key|fingerprint|channel|status|body|identifier|idempotencyKey|requestFingerprint)\}/, file);
    }
  });

  it("maps database failures to stable internal repository errors without credentials", () => {
    const mapped = mapPostgresError({ code: "23505", message: "database constraint failure" }, "fixture write");
    assert.equal(mapped.code, "repository_conflict");
    assert.doesNotMatch(mapped.message, /postgresql|password|host/);
    assert.equal(repositoryError("repository_not_found", "Missing fixture.").code, "repository_not_found");
  });
});

describe("transaction helper", () => {
  function fakePool({ commitError = null } = {}) {
    const calls = [];
    let releaseCount = 0;
    const client = {
      async query(text, values) {
        calls.push({ text, values });
        if (text === "COMMIT" && commitError) throw commitError;
        return { rows: [] };
      },
      release() {
        releaseCount += 1;
      },
    };
    return {
      pool: { connect: async () => client },
      client,
      calls,
      get releaseCount() { return releaseCount; },
    };
  }

  it("commits successful work on one checked-out client", async () => {
    const fixture = fakePool();
    const result = await withTransaction(fixture.pool, async (client) => {
      assert.equal(client, fixture.client);
      await client.query("SELECT $1", ["fixture"]);
      return "committed";
    });
    assert.equal(result, "committed");
    assert.deepEqual(fixture.calls.map(({ text }) => text), ["BEGIN", "SELECT $1", "COMMIT"]);
    assert.equal(fixture.releaseCount, 1);
  });

  it("rolls back failed work, releases the client, and preserves the original error", async () => {
    const fixture = fakePool();
    const failure = new Error("fixture callback failure");
    await assert.rejects(
      withTransaction(fixture.pool, async () => { throw failure; }),
      (error) => error === failure,
    );
    assert.deepEqual(fixture.calls.map(({ text }) => text), ["BEGIN", "ROLLBACK"]);
    assert.equal(fixture.releaseCount, 1);
  });

  it("does not commit after callback failure and rejects invalid callback usage", async () => {
    const fixture = fakePool();
    await assert.rejects(withTransaction(fixture.pool, async (client) => {
      await client.query("SELECT 1");
      throw new Error("failed");
    }));
    assert.equal(fixture.calls.some(({ text }) => text === "COMMIT"), false);
    await assert.rejects(withTransaction(fixture.pool, null), /transaction callback/);
    assert.equal(fixture.releaseCount, 1);
  });

  it("does not expose connection details when checkout fails", async () => {
    const pool = { connect: async () => { throw new Error("database connection unavailable"); } };
    await assert.rejects(withTransaction(pool, async () => undefined), (error) => {
      assert.equal(error.code, "repository_connection_error");
      return !error.message.includes("password") && !error.message.includes("postgresql");
    });
  });
});

describe("runtime boundary", () => {
  it("keeps active API selection in the composition root without automatic switching", async () => {
    const appSource = await readFile(join(process.cwd(), "server/app.js"), "utf8");
    const runtimeSource = await readFile(join(process.cwd(), "server/createRuntime.js"), "utf8");
    assert.match(appSource, /runtime\.services\.persistence/);
    assert.doesNotMatch(appSource, /createDatabasePool|withTransaction|TEST_DATABASE_URL/);
    assert.match(runtimeSource, /createJsonRuntime|createPostgresRepositories/);
    assert.match(runtimeSource, /verifyPostgresReadiness/);
  });
});

const integrationAvailable = safeTestEnvironment();

describe("PostgreSQL repository integration", { skip: integrationAvailable ? false : "TEST_DATABASE_URL is unavailable or unsafe" }, () => {
  let pool;
  let schemaPool;
  let database;

  async function withRepositoryClient(callback) {
    const client = await pool.connect();
    try {
      return await callback(client, createPostgresRepositories({ client }));
    } finally {
      client.release();
    }
  }

  before(async () => {
    database = await createIsolatedTestDatabase();
    ({ pool } = database);
    schemaPool = pool;
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("creates, reads, lists, and preserves booking data", async () => {
    const input = makeBookingInput();
    const booking = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.createBooking(input));
    assert.equal(booking.id, input.id);
    assert.equal(booking.reference, input.reference);
    assert.equal(booking.estimate.minPrice, 1250.25);
    assert.equal(booking.device.custom, false);
    assert.equal(booking.statusHistory.length, 1);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.bookingRepository.findBookingById(input.id))).reference, input.reference);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.bookingRepository.findBookingByReference(input.reference))).id, input.id);
    const listed = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.listBookings({ limit: 10 }));
    assert.ok(listed.some((entry) => entry.id === input.id));
  });

  it("updates status, appends history, and assigns technicians", async () => {
    const input = makeBookingInput();
    const booking = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.createBooking(input));
    const updated = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.updateBookingStatus(booking.id, {
      status: "diagnosing",
      note: "Fixture status change.",
      actor: "technician",
    }));
    assert.equal(updated.status, "diagnosing");
    assert.equal(updated.statusHistory.at(-1).status, "diagnosing");
    const assigned = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.assignBooking(booking.id, {
      technician: "Fixture Technician",
    }));
    assert.equal(assigned.assignedTechnician, "Fixture Technician");
    const history = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.getStatusHistory(booking.id));
    assert.ok(history.length >= 3);
  });

  it("supports custom-device and custom-issue snapshots", async () => {
    const input = makeBookingInput({
      device: {
        id: "adhoc:fixture-device",
        brand: "Fixture Brand",
        model: "Unknown Device",
        category: "smartphone",
        series: "Fixture Brand",
        releaseYear: 2026,
        turkeyMarketStatus: "uncatalogued",
        aliases: [],
        repairTier: "standard",
        partsProfile: "special-order",
        custom: true,
      },
      issues: [{ id: "diagnostics", name: "General Diagnostics", description: "Fixture custom issue." }],
      customIssueContext: "Fixture custom context.",
    });
    const booking = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.createBooking(input));
    assert.equal(booking.device.custom, true);
    assert.equal(booking.device.id, "adhoc:fixture-device");
    assert.equal(booking.issues[0].id, "diagnostics");
  });

  it("persists channel-neutral messages, deduplication, and status", async () => {
    const input = makeBookingInput();
    const booking = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.createBooking(input));
    const message = await withRepositoryClient((_client, repositories) => repositories.messageRepository.createMessage({
      id: randomUUID(),
      bookingId: booking.id,
      channel: "website",
      direction: "inbound",
      messageType: "text",
      senderRole: "customer",
      senderLabel: "Fixture Customer",
      body: "Fixture message.",
      externalMessageId: `fixture-external-${randomUUID()}`,
      dedupeKey: `fixture-dedupe-${randomUUID()}`,
    }));
    assert.equal(message.bookingId, booking.id);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.messageRepository.findMessageById(message.id))).body, "Fixture message.");
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.messageRepository.listMessagesForBooking(booking.id))).length, 1);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.messageRepository.updateMessageStatus(message.id, "sent"))).status, "sent");
    const bookingMessage = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.addRepairChatMessage(booking.id, {
      role: "technician",
      author: "Fixture Technician",
      body: "Fixture reply.",
    }));
    assert.equal(bookingMessage.messages.at(-1).body, "Fixture reply.");
    await assert.rejects(
      withRepositoryClient((_client, repositories) => repositories.messageRepository.createMessage({
        bookingId: booking.id,
        channel: "website",
        direction: "inbound",
        body: "Duplicate fixture.",
        externalMessageId: message.externalMessageId,
      })),
      (error) => error.code === "repository_conflict",
    );
  });

  it("upserts, lists, protects, and deletes settings", async () => {
    const key = `fixture.setting.${randomUUID().slice(0, 8)}`;
    const setting = await withRepositoryClient((_client, repositories) => repositories.settingsRepository.upsertSetting({
      key,
      value: { enabled: true },
    }));
    assert.equal(setting.value.enabled, true);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.settingsRepository.getSetting(key))).key, key);
    assert.ok((await withRepositoryClient((_client, repositories) => repositories.settingsRepository.listSettings())).some((entry) => entry.key === key));
    await assert.rejects(
      withRepositoryClient((_client, repositories) => repositories.settingsRepository.upsertSetting({ key: "ai.apiKey", value: "plaintext" })),
      (error) => error.code === "repository_validation_error",
    );
    const secretReferenceSetting = await withRepositoryClient((_client, repositories) => repositories.settingsRepository.upsertSetting({
      key: "fixture.secret.reference",
      value: {},
      isSecretReference: true,
      secretReference: "fixture-provider-reference",
    }));
    assert.equal(secretReferenceSetting.isSecretReference, true);
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.settingsRepository.deleteSetting(key))).key, key);
  });

  it("supports reservation, replay, conflicts, failure, and expiry cleanup", async () => {
    const key = `fixture-idempotency-${randomUUID()}`;
    const fingerprint = "a".repeat(64);
    const reservation = await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.reserve({ key, fingerprint }));
    assert.equal(reservation.status, "reserved");
    const booking = await withRepositoryClient((_client, repositories) => repositories.bookingRepository.createBooking(makeBookingInput()));
    const completed = await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.markCompleted({
      key,
      fingerprint,
      response: { booking: { reference: "ATA-20260802-ABC123" } },
      bookingId: booking.id,
      bookingReference: booking.reference,
    }));
    assert.equal(completed.status, "completed");
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.reserve({ key, fingerprint }))).status, "replay");
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.reserve({ key, fingerprint: "b".repeat(64) }))).status, "conflict");
    const failedKey = `fixture-failed-${randomUUID()}`;
    await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.reserve({ key: failedKey, fingerprint }));
    assert.equal((await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.markFailed({ key: failedKey, fingerprint }))).status, "failed");
    const expiredKey = `fixture-expired-${randomUUID()}`;
    await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.reserve({ key: expiredKey, fingerprint, expiresAt: new Date(Date.now() - 1_000) }));
    assert.ok(await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.deleteExpired({ before: new Date() })) > 0);
  });

  it("permanently fences a reviewed key and refuses concurrent uncommitted Core evidence",async()=>{
    const key=`fixture-core-fence-${randomUUID()}`,fingerprint="d".repeat(64);
    const core=await schemaPool.connect();
    try{
      await core.query("BEGIN");
      const coreRepos=createPostgresRepositories({client:core});
      assert.equal((await coreRepos.idempotencyRepository.reserve({key,fingerprint})).status,"reserved");
      // A real uncommitted reservation must not look like absence.
      await assert.rejects(withTransaction(schemaPool,async client=>{
        await client.query("SET LOCAL lock_timeout='100ms'");
        return createPostgresRepositories({client}).idempotencyRepository.fenceUncreatedBooking({key});
      }),error=>error.cause?.code==="55P03");
      await core.query("ROLLBACK");
      const fence=await withTransaction(schemaPool,client=>createPostgresRepositories({client}).idempotencyRepository.fenceUncreatedBooking({key}));
      assert.equal(fence.status,"fenced");
      assert.equal(fence.record.expiresAt,null);
      assert.equal((await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.reserve({key,fingerprint}))).status,"conflict");
      assert.equal((await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.reserve({key,fingerprint:fence.record.fingerprint}))).status,"conflict");
      await assert.rejects(schemaPool.query("UPDATE booking_idempotency_records SET status='failed' WHERE id=$1",[fence.record.id]),{code:"23514"});
      await assert.rejects(schemaPool.query("DELETE FROM booking_idempotency_records WHERE id=$1",[fence.record.id]),{code:"23514"});
      assert.equal((await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.fenceUncreatedBooking({key}))).record.id,fence.record.id);
    }finally{await core.query("ROLLBACK").catch(()=>{});core.release();}
  });

  it("never converts committed booking or ambiguous evidence into a negative fence",async()=>{
    const key=`fixture-core-positive-${randomUUID()}`,fingerprint="e".repeat(64);
    await withTransaction(schemaPool,async client=>{
      const repos=createPostgresRepositories({client});
      await repos.idempotencyRepository.reserve({key,fingerprint});
      const booking=await repos.bookingRepository.createBooking(makeBookingInput());
      await repos.idempotencyRepository.markCompleted({key,fingerprint,bookingId:booking.id,bookingReference:booking.reference,response:{booking:{reference:booking.reference}}});
    });
    const result=await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.fenceUncreatedBooking({key}));
    assert.equal(result.status,"conflict");
    const prior=`fixture-core-ambiguous-${randomUUID()}`;
    await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.reserve({key:prior,fingerprint}));
    await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.markFailed({key:prior,fingerprint}));
    assert.equal((await withRepositoryClient((_client,repos)=>repos.idempotencyRepository.fenceUncreatedBooking({key:prior}))).status,"conflict");
  });

  it("rolls back a multi-repository booking and idempotency transaction", async () => {
    const input = makeBookingInput();
    const key = `fixture-transaction-${randomUUID()}`;
    await assert.rejects(
      withTransaction(schemaPool, async (_client) => {
        const repositories = createPostgresRepositories({ client: _client });
        await repositories.bookingRepository.createBooking(input);
        await repositories.idempotencyRepository.reserve({ key, fingerprint: "c".repeat(64) });
        throw new Error("fixture rollback");
      }),
      /fixture rollback/,
    );
    assert.equal(await withRepositoryClient((_client, repositories) => repositories.bookingRepository.findBookingById(input.id)), undefined);
    assert.equal(await withRepositoryClient((_client, repositories) => repositories.idempotencyRepository.findByKey(key)), undefined);
  });
});
