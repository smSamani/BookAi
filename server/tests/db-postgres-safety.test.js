import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, after, before, it, test } from "node:test";
import { createIsolatedTestDatabase, openExistingTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { withProtectedRuntimeStorage } from "../db/testStorage.js";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const availability = await probeTestDatabase();

if (isStrictPostgresTests() && !availability.available) {
  test("strict PostgreSQL mode requires a reachable safe test target", () => {
    throw new Error(`REQUIRE_POSTGRES_TESTS=true but the safe PostgreSQL target is unavailable (${availability.reason}).`);
  });
}

function bookingInput(overrides = {}) {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase();
  const id = randomUUID();
  return {
    id,
    reference: `ATA-20260802-${suffix}`,
    customer: { name: "Fictional Test Customer", phone: `fixture-${suffix}`, email: `${suffix.toLowerCase()}@example.test` },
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
    issues: [{ id: "screen", name: "Screen Replacement", description: "Fixture display issue." }],
    serviceMethod: "pickup",
    serviceArea: { postcode: "34000", serviceAvailable: true, serviceMethod: "pickup", provinceCode: "34", province: "Istanbul", hubCode: "IST-EU" },
    appointment: { date: "2026-08-05", slot: "Afternoon" },
    estimate: {
      currency: "TRY",
      minPrice: 1200.25,
      maxPrice: 1800.5,
      timeEstimate: "1.5 Hours",
      estimatedMinutes: 90,
      partsAvailability: "in_stock",
      issues: [{ id: "screen", name: "Screen Replacement" }],
      warnings: [],
      assumptions: ["Fixture estimate."],
      version: "fixture-pricing-v1",
      validUntil: "2026-08-03T00:00:00.000Z",
      manualAssessmentRequired: false,
    },
    intake: { description: "Fixture description.", voiceSummary: null, photoIds: [] },
    statusHistory: [{ status: "submitted", note: "Booking received.", at: "2026-08-02T12:00:00.000Z", actor: "system" }],
    ...overrides,
  };
}

const integrationEnabled = availability.available;

describe("isolated PostgreSQL integration safety", { skip: integrationEnabled ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;

  before(async () => {
    database = await createIsolatedTestDatabase();
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("uses a generated non-public schema and keeps runtime JSON unchanged", async () => {
    assert.match(database.schema, /^ifixnow_test_[a-f0-9]{32}$/);
    assert.notEqual(database.schema, "public");
    const result = await database.pool.query("SELECT current_schema() AS schema_name");
    assert.equal(result.rows[0].schema_name, database.schema);
    await withProtectedRuntimeStorage(async () => {
      await database.pool.query("SELECT count(*) FROM bookings");
    });
  });

  it("does not lose distinct concurrent bookings or status history", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const inputs = Array.from({ length: 24 }, () => bookingInput());
    const created = await Promise.all(inputs.map((input) => repositories.bookingRepository.createBooking(input)));
    assert.equal(new Set(created.map((booking) => booking.reference)).size, inputs.length);
    const count = await database.pool.query("SELECT count(*)::integer AS count FROM bookings");
    assert.ok(count.rows[0].count >= inputs.length);

    const target = created[0];
    await Promise.all(Array.from({ length: 8 }, (_, index) => repositories.bookingRepository.appendStatusHistory({
      bookingId: target.id,
      fromStatus: target.status,
      toStatus: index % 2 ? "diagnosing" : "confirmed",
      note: `Fixture concurrent history ${index}`,
      actor: "system",
    })));
    const history = await repositories.bookingRepository.getStatusHistory(target.id);
    assert.ok(history.length >= 9);
  });

  it("uses database uniqueness for concurrent idempotency reservations", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const key = `fixture-concurrent-${randomUUID()}`;
    const fingerprint = "a".repeat(64);
    const results = await Promise.all(Array.from({ length: 12 }, () => repositories.idempotencyRepository.reserve({ key, fingerprint })));
    assert.equal(results.filter((result) => result.status === "reserved").length, 1);
    assert.equal(results.filter((result) => result.status === "in_progress").length, 11);
    assert.equal((await repositories.idempotencyRepository.reserve({ key, fingerprint: "b".repeat(64) })).status, "conflict");
  });

  it("keeps a successful transaction when an independent transaction fails", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const failedInput = bookingInput();
    await assert.rejects(withTransaction(database.pool, async (client) => {
      const scoped = createPostgresRepositories({ client });
      await scoped.bookingRepository.createBooking(failedInput);
      throw new Error("fixture transaction failure");
    }), /fixture transaction failure/);

    const successful = await repositories.bookingRepository.createBooking(bookingInput());
    assert.equal(await repositories.bookingRepository.findBookingById(failedInput.id), undefined);
    assert.equal((await repositories.bookingRepository.findBookingById(successful.id)).id, successful.id);
  });

  it("preserves bookings, messages, settings, and idempotency across pool recreation", async () => {
    const repositories = createPostgresRepositories({ pool: database.pool });
    const booking = await repositories.bookingRepository.createBooking(bookingInput());
    const message = await repositories.messageRepository.createMessage({
      id: randomUUID(),
      bookingId: booking.id,
      channel: "website",
      direction: "inbound",
      senderRole: "customer",
      body: "Fixture restart message.",
      dedupeKey: `fixture-restart-${randomUUID()}`,
    });
    await repositories.settingsRepository.upsertSetting({ key: `fixture.restart.${randomUUID()}`, value: { enabled: true } });
    const key = `fixture-restart-idempotency-${randomUUID()}`;
    const fingerprint = "c".repeat(64);
    await repositories.idempotencyRepository.reserve({ key, fingerprint });
    await repositories.idempotencyRepository.markCompleted({
      key,
      fingerprint,
      response: { booking: { reference: booking.reference } },
      bookingId: booking.id,
      bookingReference: booking.reference,
    });
    const schema = database.schema;
    await database.close({ dropSchema: false });
    database = await openExistingTestDatabase({ schema });
    const reopened = createPostgresRepositories({ pool: database.pool });
    assert.equal((await reopened.bookingRepository.findBookingByReference(booking.reference)).id, booking.id);
    assert.equal((await reopened.messageRepository.findMessageById(message.id)).body, "Fixture restart message.");
    assert.equal((await reopened.idempotencyRepository.findByKey(key)).status, "completed");
    assert.ok((await reopened.settingsRepository.listSettings()).some((setting) => setting.value?.enabled === true));
  });
});
