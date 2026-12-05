import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../app.js";
import {
  resetBookingIdempotencyStoragePath,
  setBookingIdempotencyStoragePathForTests,
} from "../services/bookingIdempotencyStore.js";
import { resetAdminSettingsPath, setAdminSettingsPathForTests } from "../services/adminSettingsStore.js";
import { resetBookingStoragePath, setBookingStoragePathForTests } from "../services/bookingStore.js";
import {
  assertRuntimeStorageUnchanged,
  createTemporaryJsonStorage,
  snapshotRuntimeStorage,
} from "../db/testStorage.js";

let server;
let baseUrl;
let temporaryStorage;
let runtimeStorageBefore;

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

describe("ATA repair backend API", () => {
  before(async () => {
    runtimeStorageBefore = await snapshotRuntimeStorage();
    temporaryStorage = await createTemporaryJsonStorage({ prefix: "ifixnow-api-test-" });
    setBookingStoragePathForTests(temporaryStorage.paths["bookings.json"]);
    setBookingIdempotencyStoragePathForTests(temporaryStorage.paths["booking-idempotency.json"]);
    setAdminSettingsPathForTests(temporaryStorage.paths["admin-settings.json"]);
    server = createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    try {
      await new Promise((resolve) => server.close(resolve));
    } finally {
      resetBookingStoragePath();
      resetBookingIdempotencyStoragePath();
      resetAdminSettingsPath();
      await temporaryStorage.cleanup();
      assertRuntimeStorageUnchanged(runtimeStorageBefore, await snapshotRuntimeStorage());
    }
  });

  it("searches the Turkey-focused device catalog", async () => {
    const { response, body } = await request("/api/devices?query=Redmi%20Note%2013&limit=5");
    assert.equal(response.status, 200);
    assert.ok(body.total >= 1);
    assert.equal(body.items[0].brand, "Xiaomi");
    assert.match(body.items[0].model, /Redmi Note 13/);
  });

  it("validates Turkey postcode service coverage", async () => {
    const { body } = await request("/api/service-areas/validate", {
      method: "POST",
      body: JSON.stringify({ postcode: "34000", serviceMethod: "technician" }),
    });
    assert.equal(body.validFormat, true);
    assert.equal(body.serviceAvailable, true);
    assert.equal(body.province, "Istanbul");

    const unavailable = await request("/api/service-areas/validate", {
      method: "POST",
      body: JSON.stringify({ postcode: "48000", serviceMethod: "technician" }),
    });
    assert.equal(unavailable.body.serviceAvailable, false);

    const cityName = await request("/api/service-areas/validate", {
      method: "POST",
      body: JSON.stringify({ query: "Istanbul", serviceMethod: "pickup" }),
    });
    assert.equal(cityName.body.serviceAvailable, true);
    assert.equal(cityName.body.inputType, "area_name");
    assert.equal(cityName.body.provinceCode, "34");

    const location = await request("/api/service-areas/validate", {
      method: "POST",
      body: JSON.stringify({ latitude: 41.0082, longitude: 28.9784, serviceMethod: "pickup" }),
    });
    assert.equal(location.body.serviceAvailable, true);
    assert.equal(location.body.inputType, "location");
    assert.equal(location.body.matchedBy, "district_polygon");
    assert.equal(location.body.provinceCode, "34:fatih-sultanahmet");
    assert.equal(location.body.province, "Fatih");
  });

  it("creates a booking and tracks repair status", async () => {
    const devices = await request("/api/devices?query=iPhone%2015&limit=1");
    const deviceId = devices.body.items[0].id;
    const create = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "api-test-booking-001" },
      body: JSON.stringify({
        customer: { name: "Fictional API Customer", phone: "fixture-api-phone", email: "api-customer@example.test" },
        deviceId,
        issueIds: ["screen", "battery"],
        serviceMethod: "pickup",
        postcode: "34000",
        appointment: { date: "2026-07-15", slot: "Afternoon (12:00 - 16:00)" },
        description: "Screen is cracked and battery drains quickly.",
      }),
    });

    assert.equal(create.response.status, 201);
    assert.match(create.body.booking.reference, /^ATA-/);
    assert.equal(create.body.booking.status, "submitted");

    const staffUnavailable = await request(`/api/technician/bookings/${create.body.booking.reference}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "diagnosing", note: "Device received at bench.", actor: "tech-1" }),
    });

    assert.equal(staffUnavailable.response.status, 503);
    assert.equal(staffUnavailable.body.error.code, "staff_authentication_unavailable");

    const status = await request(`/api/bookings/${create.body.booking.reference}/status`);
    assert.equal(status.body.status, "submitted");
  });

  it("summarizes a provided voice transcript and detects likely issues", async () => {
    const { response, body } = await request("/api/voice/summarize", {
      method: "POST",
      body: JSON.stringify({
        transcript: "Telefonun ekranı kırık. Pil çok hızlı bitiyor ve bazen şarj olmuyor.",
        language: "tr",
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.status, "summarized");
    assert.deepEqual(
      body.detectedIssues.map((issue) => issue.id).sort(),
      ["battery", "charge_port", "screen"].sort(),
    );
  });
});
