import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { createRuntime } from "../createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { isStrictPostgresTests } from "../db/testSafety.js";
import { assertRuntimeStorageUnchanged, snapshotRuntimeStorage } from "../db/testStorage.js";

const availability = await probeTestDatabase();
const enabled = availability.available;

if (isStrictPostgresTests() && !enabled) {
  throw new Error("REQUIRE_POSTGRES_TESTS=true but the safe PostgreSQL test database is unavailable.");
}

function runtimeEnvironment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
    CORS_ORIGIN: "*",
  };
}

function bookingPayload(index = "001") {
  return {
    customer: {
      name: `Runtime Fixture ${index}`,
      phone: `fixture-runtime-phone-${index}`,
      email: `runtime-${index}@example.test`,
    },
    deviceId: "apple-iphone-15",
    issueIds: ["screen"],
    serviceMethod: "pickup",
    postcode: "34000",
    description: `Fixture runtime booking ${index}`,
  };
}

describe("PostgreSQL runtime API composition", { skip: enabled ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let runtime;
  let server;
  let baseUrl;
  let staffCookie;
  let storageBefore;

  async function start() {
    runtime = await createRuntime({ env: runtimeEnvironment(), pool: database.pool, ownPool: false });
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    if (!staffCookie) {
      await runtime.services.staffAuth.createUser({
        email: "runtime-admin@example.test",
        displayName: "Runtime Admin",
        password: "Fixture Admin Password 2026!",
        roleIds: ["admin"],
      });
      const login = await fetch(`${baseUrl}/api/staff/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "runtime-admin@example.test", password: "Fixture Admin Password 2026!" }),
      });
      assert.equal(login.status, 200);
      staffCookie = (login.headers.get("set-cookie") || "").split(";", 1)[0];
      assert.match(staffCookie, /^ifixnow_staff_session=/);
    }
  }

  async function stop() {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = undefined;
    if (runtime) await runtime.close();
    runtime = undefined;
  }

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(staffCookie ? { Cookie: staffCookie } : {}), ...(options.headers || {}) },
    });
    const body = response.status === 204 ? {} : await response.json();
    return { response, body };
  }

  before(async () => {
    storageBefore = await snapshotRuntimeStorage();
    database = await createIsolatedTestDatabase({ env: runtimeEnvironment() });
    await start();
  });

  after(async () => {
    await stop();
    if (database) await database.cleanup();
    assertRuntimeStorageUnchanged(storageBefore, await snapshotRuntimeStorage());
  });

  it("starts only after migration readiness and reports redacted persistence health", async () => {
    const live = await request("/api/health/live");
    assert.equal(live.response.status, 200);
    const ready = await request("/api/health/ready");
    assert.equal(ready.response.status, 200);
    assert.equal(ready.body.persistence.driver, "postgres");
    assert.equal(ready.body.readiness, "ready");
    assert.doesNotMatch(JSON.stringify(ready.body), /postgresql:|password|127\.0\.0\.1|ifixnow_test/i);
  });

  it("reports database outages without falling back to JSON", async () => {
    const originalConnect = database.pool.connect;
    database.pool.connect = async () => {
      throw new Error("fixture database outage");
    };
    try {
      const ready = await request("/api/health/ready");
      assert.equal(ready.response.status, 503);
      assert.deepEqual(ready.body.persistence, { driver: "postgres", status: "unavailable" });
      assert.equal(ready.body.readiness, "not_ready");
      assert.doesNotMatch(JSON.stringify(ready.body), /fixture database outage|postgresql:|password/i);

      const tracking = await request("/api/bookings/ATA-20990101-ABC123/status");
      assert.equal(tracking.response.status, 503);
      assert.equal(tracking.body.error.code, "persistence_unavailable");
      assert.equal(runtime.driver, "postgres");
    } finally {
      database.pool.connect = originalConnect;
    }
  });

  it("persists booking, initial history, tracking, staff views, and transactional status history", async () => {
    const created = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "runtime-api-001" },
      body: JSON.stringify(bookingPayload("001")),
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.booking.status, "submitted");
    assert.equal(created.body.booking.statusHistory.length, 1);

    const reference = created.body.booking.reference;
    const tracking = await request(`/api/bookings/${reference}/status`);
    assert.equal(tracking.response.status, 200);
    assert.equal(tracking.body.reference, reference);
    assert.equal("customer" in tracking.body, false);

    const staffList = await request("/api/technician/bookings");
    assert.equal(staffList.response.status, 200);
    assert.ok(staffList.body.items.some((booking) => booking.reference === reference));
    assert.equal(staffList.body.items.find((booking) => booking.reference === reference).customer.name, "Runtime Fixture 001");

    const status = await request(`/api/technician/bookings/${reference}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "diagnosing", note: "Fixture diagnosis" }),
    });
    assert.equal(status.response.status, 200);
    assert.equal(status.body.booking.status, "diagnosing");
    assert.equal(status.body.booking.statusHistory.at(-1).status, "diagnosing");
  });

  it("uses message and settings repositories in PostgreSQL mode", async () => {
    const created = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "runtime-api-002" },
      body: JSON.stringify(bookingPayload("002")),
    });
    const reference = created.body.booking.reference;
    const message = await request(`/api/bookings/${reference}/messages`, {
      method: "POST",
      body: JSON.stringify({ body: "Fixture customer message" }),
    });
    assert.equal(message.response.status, 201);
    assert.equal(message.body.booking.messages.at(-1).body, "Fixture customer message");

    const settings = await request("/api/admin/settings/coverage", {
      method: "PATCH",
      body: JSON.stringify({ areas: [{ provinceCode: "34", province: "Istanbul", hubCode: "IST-EU", supports: ["pickup"], technicianCapacityPerDay: 1, pickupCapacityPerDay: 1 }] }),
    });
    assert.equal(settings.response.status, 200);
    const settingsRead = await request("/api/admin/settings");
    assert.equal(settingsRead.response.status, 200);
    assert.equal(settingsRead.body.coverage.areas[0].provinceCode, "34");
  });

  it("replays the same idempotent booking and rejects a conflicting fingerprint", async () => {
    const payload = bookingPayload("003");
    const first = await request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": "runtime-api-003" }, body: JSON.stringify(payload) });
    const replay = await request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": "runtime-api-003" }, body: JSON.stringify(payload) });
    assert.equal(first.response.status, 201);
    assert.equal(replay.response.status, 201);
    assert.equal(replay.body.booking.reference, first.body.booking.reference);
    assert.equal(replay.response.headers.get("idempotency-replayed"), "true");

    const conflict = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "runtime-api-003" },
      body: JSON.stringify({ ...payload, description: "Different fixture request" }),
    });
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error.code, "idempotency_key_conflict");
  });

  it("handles concurrent distinct and same-key submissions without lost writes", async () => {
    const distinct = await Promise.all(Array.from({ length: 8 }, (_, index) => request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": `runtime-concurrent-${index}` },
      body: JSON.stringify(bookingPayload(`C${index}`)),
    })));
    assert.equal(distinct.filter(({ response }) => response.status === 201).length, 8);
    assert.equal(new Set(distinct.map(({ body }) => body.booking.reference)).size, 8);

    const samePayload = bookingPayload("same");
    const same = await Promise.all(Array.from({ length: 4 }, () => request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "runtime-concurrent-same" },
      body: JSON.stringify(samePayload),
    })));
    assert.equal(same.filter(({ response }) => response.status === 201).length, 4);
    assert.equal(new Set(same.map(({ body }) => body.booking.reference)).size, 1);
  });

  it("retains booking, messages, settings, and idempotency after a full composition restart", async () => {
    const payload = bookingPayload("restart");
    const created = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "runtime-restart-001" },
      body: JSON.stringify(payload),
    });
    const reference = created.body.booking.reference;
    await request(`/api/bookings/${reference}/messages`, { method: "POST", body: JSON.stringify({ body: "Restart fixture message" }) });
    await stop();
    await start();

    const tracking = await request(`/api/bookings/${reference}/status`);
    assert.equal(tracking.response.status, 200);
    assert.equal(tracking.body.messages.at(-1).body, "Restart fixture message");
    const replay = await request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": "runtime-restart-001" }, body: JSON.stringify(payload) });
    assert.equal(replay.response.status, 201);
    assert.equal(replay.body.booking.reference, reference);
  });
});
