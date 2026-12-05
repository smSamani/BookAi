import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "../app.js";

let server;
let baseUrl;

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

describe("Core API catalog contract", () => {
  before(async () => {
    server = createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns all website catalog data and explicit custom-device capability", async () => {
    const { response, body } = await request("/api/devices?category=all&limit=500");
    assert.equal(response.status, 200);
    assert.deepEqual(body.metadata.categories, ["smartphone", "smartwatch", "tablet"]);
    assert.equal(body.metadata.customDevice.supported, true);
    assert.equal(body.metadata.customDevice.brandValue, "Other");
    assert.equal(body.metadata.customDevice.requiresModelText, true);
    assert.ok(body.items.some((item) => item.brand === "Apple" && item.category === "tablet"));
    assert.ok(body.items.some((item) => item.brand === "Google" && item.model === "Pixel 10 Pro Fold"));
    assert.ok(body.items.some((item) => item.brand === "Garmin" && item.category === "smartwatch"));
  });

  it("preserves category and brand relationships through filters", async () => {
    const { body } = await request("/api/devices?brand=Google&category=tablet&limit=50");
    assert.ok(body.total > 0);
    assert.ok(body.items.every((item) => item.brand === "Google" && item.category === "tablet"));

    const watches = await request("/api/devices?brand=Samsung&category=smartwatch&limit=50");
    assert.ok(watches.body.total > 0);
    assert.ok(watches.body.items.every((item) => item.brand === "Samsung" && item.category === "smartwatch"));
  });

  it("resolves known ids and rejects unknown or mismatched ids safely", async () => {
    const known = await request("/api/devices/apple-iphone-17-pro");
    assert.equal(known.response.status, 200);
    assert.equal(known.body.item.id, "apple-iphone-17-pro");
    assert.equal(known.body.item.custom, false);
    assert.equal(known.body.item.active, true);

    const unknown = await request("/api/devices/not-a-real-device");
    assert.equal(unknown.response.status, 404);
    assert.equal(unknown.body.error.code, "device_not_found");
    assert.doesNotMatch(JSON.stringify(unknown.body), /stack|node_modules|server\//i);

    const mismatch = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        deviceId: "apple-iphone-17-pro",
        brand: "Samsung",
        issueIds: ["screen"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(mismatch.response.status, 400);
    assert.match(mismatch.body.error.message, /does not match/);

    const categoryMismatch = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        brand: "Apple",
        model: "iPhone 17 Pro",
        category: "tablet",
        issueIds: ["screen"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(categoryMismatch.response.status, 400);
    assert.match(categoryMismatch.body.error.message, /category/);
  });

  it("represents unsupported devices as bounded, explicit custom records", async () => {
    const custom = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        brand: "Other",
        model: "Acme Prototype",
        category: "tablet",
        issueIds: ["screen"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(custom.response.status, 200);
    assert.equal(custom.body.device.custom, true);
    assert.equal(custom.body.device.turkeyMarketStatus, "uncatalogued");
    assert.equal(custom.body.device.id, "adhoc:other-acme-prototype");

    const tooLong = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        brand: "Other",
        model: "x".repeat(121),
        issueIds: ["screen"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(tooLong.response.status, 400);
    assert.match(JSON.stringify(tooLong.body), /at most 120 characters/);

    const unknownId = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        deviceId: "adhoc:pretend-known",
        brand: "Apple",
        model: "iPhone 17 Pro",
        issueIds: ["screen"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(unknownId.response.status, 400);
    assert.match(unknownId.body.error.message, /Unknown catalog device/);
  });

  it("keeps catalog responses customer-safe and deterministic", async () => {
    const first = await request("/api/devices?category=all&limit=500");
    const second = await request("/api/devices?category=all&limit=500");
    assert.deepEqual(second.body, first.body);
    assert.doesNotMatch(JSON.stringify(first.body), /"(?:apiKey|token|customer|pricing|storage)"\s*:/i);
  });

  it("leaves the existing TRY estimate behavior unchanged", async () => {
    const { response, body } = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        deviceId: "apple-iphone-15",
        issueIds: ["screen"],
        serviceMethod: "pickup",
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(body.estimate.currency, "TRY");
    assert.equal(body.estimate.minPrice, 2505);
    assert.equal(body.estimate.maxPrice, 3044);
    assert.equal(body.estimate.estimatedMinutes, 75);
  });

  it("keeps production catalog consumption on the Core API path", async () => {
    const stepSource = await readFile(new URL("../../src/components/Step1DeviceIssue.tsx", import.meta.url), "utf8");
    const mockSource = await readFile(new URL("../../src/api/mockApi.ts", import.meta.url), "utf8");
    assert.match(stepSource, /api\.listDevices/);
    assert.match(stepSource, /device catalog is unavailable/i);
    assert.match(stepSource, /setCatalogStatus\('error'\)/);
    assert.match(stepSource, /setCatalogItems\(\[\]\)/);
    assert.doesNotMatch(stepSource, /DEVICE_MODELS|\bBRANDS\b/);
    assert.doesNotMatch(mockSource, /export const DEVICE_MODELS|export const BRANDS/);
  });
});
