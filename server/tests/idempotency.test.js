import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../app.js";
import { createJsonRuntime } from "../createRuntime.js";
import { resolveRepairSelection } from "../services/repairIssueService.js";
import { fingerprintBookingRequest } from "../services/bookingFingerprint.js";
import {
  listBookings,
  resetBookingStoragePath,
  setBookingStoragePathForTests,
} from "../services/bookingStore.js";
import {
  failBookingIdempotency,
  reserveBookingIdempotency,
  resetBookingIdempotencyStoragePath,
  setBookingIdempotencyStoragePathForTests,
} from "../services/bookingIdempotencyStore.js";

let server;
let baseUrl;
let temporaryDirectory;

const basePayload = () => ({
  customer: { name: "Fictional Customer", phone: "+90 555 000 0000", email: "customer@example.test" },
  deviceId: "apple-iphone-15",
  issueIds: ["screen", "battery"],
  serviceMethod: "pickup",
  postcode: "34000",
  appointment: { date: "2026-08-15", slot: "Afternoon (12:00 - 16:00)" },
  description: "The display is cracked and the battery drains quickly.",
  voiceSummary: { attached: false },
  photoIds: ["photo-fixture-1"],
  estimate: { minPrice: 1, maxPrice: 1, currency: "USD" },
});

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = response.status === 204 ? {} : await response.json();
  return { response, body };
}

async function bookingCount() {
  return (await listBookings()).length;
}

describe("idempotent booking creation", () => {
  before(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), "ifixnow-idempotency-"));
    setBookingStoragePathForTests(join(temporaryDirectory, "bookings.json"));
    setBookingIdempotencyStoragePathForTests(join(temporaryDirectory, "booking-idempotency.json"));
    server = createServer({
      runtime: createJsonRuntime({
        env: { NODE_ENV: "test", PERSISTENCE_DRIVER: "json" },
      }),
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    resetBookingStoragePath();
    resetBookingIdempotencyStoragePath();
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  it("requires a bounded safe idempotency key before business processing", async () => {
    const missing = await request("/api/bookings", { method: "POST", body: JSON.stringify(basePayload()) });
    assert.equal(missing.response.status, 400);
    assert.equal(missing.body.error.code, "missing_idempotency_key");

    const invalidValues = [" ", "unsafe/key", "__proto__", "constructor", "prototype", "x".repeat(129)];
    for (const key of invalidValues) {
      const result = await request("/api/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify(basePayload()),
      });
      assert.equal(result.response.status, 400);
      assert.equal(result.body.error.code, "invalid_idempotency_key");
    }
  });

  it("creates once, replays the same response, and ignores client pricing", async () => {
    const key = "booking-fixture-create-001";
    const first = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify(basePayload()),
    });
    assert.equal(first.response.status, 201);
    assert.equal(first.response.headers.get("Idempotency-Replayed"), null);
    assert.match(first.body.booking.reference, /^ATA-/);
    assert.equal(first.body.booking.estimate.currency, "TRY");
    assert.notEqual(first.body.booking.estimate.minPrice, 1);
    assert.equal(await bookingCount(), 1);

    const replay = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify(basePayload()),
    });
    assert.equal(replay.response.status, 201);
    assert.equal(replay.response.headers.get("Idempotency-Replayed"), "true");
    assert.deepEqual(replay.body, first.body);
    assert.equal(await bookingCount(), 1);

    const idempotencyRecords = JSON.parse(await readFile(join(temporaryDirectory, "booking-idempotency.json"), "utf8"));
    assert.equal(idempotencyRecords.find((record) => record.key === key).status, "completed");
  });

  it("returns a retryable response for a processing reservation and allows safe failed retries", async () => {
    const key = "booking-fixture-processing-001";
    const payload = basePayload();
    const fingerprint = fingerprintBookingRequest({
      payload,
      device: { id: "apple-iphone-15", custom: false },
      issueIds: payload.issueIds,
    });
    await writeFile(join(temporaryDirectory, "booking-idempotency.json"), `${JSON.stringify([{
      key,
      fingerprint,
      bookingId: null,
      bookingReference: null,
      storedResponse: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: "processing",
    }])}\n`, "utf8");

    const inProgress = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify(payload),
    });
    assert.equal(inProgress.response.status, 409);
    assert.equal(inProgress.body.error.code, "idempotency_request_in_progress");
    assert.equal(inProgress.body.error.retryable, true);

    const failedKey = "booking-fixture-failed-001";
    const firstReservation = await reserveBookingIdempotency({ key: failedKey, fingerprint });
    assert.equal(firstReservation.status, "reserved");
    await failBookingIdempotency({ key: failedKey, fingerprint });
    const retryReservation = await reserveBookingIdempotency({ key: failedKey, fingerprint });
    assert.equal(retryReservation.status, "reserved");
  });

  it("rejects materially different reuse without exposing the fingerprint", async () => {
    const key = "booking-fixture-conflict-001";
    const first = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify(basePayload()),
    });
    assert.equal(first.response.status, 201);

    const changed = basePayload();
    changed.customer.phone = "+90 555 000 0001";
    changed.appointment.slot = "Morning (08:00 - 12:00)";
    const conflict = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify(changed),
    });
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error.code, "idempotency_key_conflict");
    assert.equal(Object.prototype.hasOwnProperty.call(conflict.body.error, "details"), false);
    assert.doesNotMatch(JSON.stringify(conflict.body), /[a-f0-9]{64}/i);
    assert.equal(await bookingCount(), 2);
  });

  it("keeps canonical fingerprints stable while preserving material differences", () => {
    const payload = basePayload();
    const device = { id: "apple-iphone-15", custom: false };
    const first = fingerprintBookingRequest({ payload, device, issueIds: ["screen", "battery"] });
    const reordered = {
      ...payload,
      issueIds: ["battery", "screen"],
      customer: { ...payload.customer },
      appointment: { slot: payload.appointment.slot, date: payload.appointment.date },
      serverGenerated: { id: "booking-server-id", reference: "ATA-20260802-ABC123", createdAt: "now" },
    };
    const second = fingerprintBookingRequest({ payload: reordered, device, issueIds: ["battery", "screen"] });
    assert.equal(second, first);

    const differentPostcode = fingerprintBookingRequest({
      payload: { ...payload, postcode: "06000" },
      device,
      issueIds: ["screen", "battery"],
    });
    const differentIssue = fingerprintBookingRequest({
      payload: { ...payload, issueIds: ["camera"] },
      device,
      issueIds: ["camera"],
    });
    assert.notEqual(differentPostcode, first);
    assert.notEqual(differentIssue, first);

    const legacy = resolveRepairSelection({ issueNames: ["Screen Replacement"] }, { deviceCategory: "smartphone" });
    const canonical = resolveRepairSelection({ issueIds: ["screen"] }, { deviceCategory: "smartphone" });
    assert.deepEqual(legacy.issueIds, canonical.issueIds);
  });

  it("serializes same-key concurrent requests and rejects a concurrent changed request", async () => {
    const key = "booking-fixture-concurrent-001";
    const results = await Promise.all([
      request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(basePayload()) }),
      request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(basePayload()) }),
    ]);
    assert.deepEqual(results.map(({ response }) => response.status).sort(), [201, 201]);
    assert.equal(results[0].body.booking.reference, results[1].body.booking.reference);
    assert.equal(await bookingCount(), 3);

    const changed = { ...basePayload(), issueIds: ["camera"] };
    const mixed = await Promise.all([
      request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": "booking-fixture-concurrent-002" }, body: JSON.stringify(basePayload()) }),
      request("/api/bookings", { method: "POST", headers: { "Idempotency-Key": "booking-fixture-concurrent-002" }, body: JSON.stringify(changed) }),
    ]);
    assert.deepEqual(mixed.map(({ response }) => response.status).sort(), [201, 409]);
    assert.equal(await bookingCount(), 4);
  });
});
