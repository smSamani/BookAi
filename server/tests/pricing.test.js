import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "../app.js";
import { repairIssues } from "../data/repairIssues.js";
import { calculateEstimate } from "../services/estimateService.js";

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

describe("authoritative pricing contract", () => {
  before(async () => {
    server = createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns a stable, customer-safe estimate contract", async () => {
    const payload = {
      deviceId: "apple-iphone-15",
      issueIds: ["screen"],
      serviceMethod: "pickup",
    };
    const first = await request("/api/estimates", { method: "POST", body: JSON.stringify(payload) });
    const second = await request("/api/estimates", { method: "POST", body: JSON.stringify(payload) });

    assert.equal(first.response.status, 200);
    assert.equal(second.response.status, 200);
    assert.equal(first.body.estimate.currency, "TRY");
    assert.equal(first.body.estimate.minPrice, 2505);
    assert.equal(first.body.estimate.maxPrice, 3044);
    assert.equal(first.body.estimate.manualAssessmentRequired, false);
    assert.match(first.body.estimate.version, /^pricing-v1-[0-9a-f]+$/);
    assert.ok(Date.parse(first.body.estimate.validUntil) > Date.now());
    assert.deepEqual(first.body.estimate.assumptions, second.body.estimate.assumptions);
    assert.equal(first.body.estimate.version, second.body.estimate.version);
    assert.deepEqual(first.body.estimate.issues, [{
      id: "screen",
      name: "Screen Replacement",
      description: "Cracked glass, display lines, touch failure, or black screen.",
    }]);
    assert.doesNotMatch(JSON.stringify(first.body.estimate), /priceSource|basePriceTry|apiKey|token/i);
  });

  it("rejects missing or unknown repair selections with controlled errors", async () => {
    const missingDevice = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({ issueIds: ["screen"], serviceMethod: "pickup" }),
    });
    assert.equal(missingDevice.response.status, 400);

    const unknownIssue = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        deviceId: "apple-iphone-15",
        issueIds: ["not-a-real-issue"],
        serviceMethod: "pickup",
      }),
    });
    assert.equal(unknownIssue.response.status, 400);
    assert.match(JSON.stringify(unknownIssue.body), /Unknown repair issue ids/);
    assert.doesNotMatch(JSON.stringify(unknownIssue.body), /stack|node_modules|server\//i);
  });

  it("represents an unlisted device as manual assessment instead of a guessed price", async () => {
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
    assert.equal(custom.body.estimate.minPrice, 0);
    assert.equal(custom.body.estimate.maxPrice, 0);
    assert.equal(custom.body.estimate.manualAssessmentRequired, true);
    assert.ok(custom.body.estimate.assumptions.some((assumption) => /manual assessment/i.test(assumption)));
    assert.deepEqual(custom.body.estimate.warnings, ["custom_device_manual_assessment"]);
  });

  it("applies complete admin price ranges without exposing override metadata", () => {
    const device = {
      id: "test-device",
      repairTier: "standard",
      partsProfile: "stocked",
      turkeyMarketStatus: "current",
    };
    const config = { repairIssues, devicePricing: [] };
    const base = calculateEstimate({ device, issueIds: ["screen"], serviceMethod: "dropoff", pricingConfig: config });
    const overridden = calculateEstimate({
      device,
      issueIds: ["screen"],
      serviceMethod: "dropoff",
      pricingConfig: {
        ...config,
        devicePricing: [{
          deviceId: device.id,
          issueId: "screen",
          minPriceTry: 5000,
          maxPriceTry: 5500,
          minutes: 90,
          active: true,
        }],
      },
    });

    assert.equal(base.minPrice, 2205);
    assert.equal(overridden.minPrice, 5000);
    assert.equal(overridden.maxPrice, 5500);
    assert.equal(overridden.estimatedMinutes, 90);
    assert.notEqual(overridden.version, base.version);
    assert.doesNotMatch(JSON.stringify(overridden), /priceSource|basePriceTry/i);
  });

  it("keeps booking creation server-authoritative and the wizard API-driven", async () => {
    const appSource = await readFile(new URL("../app.js", import.meta.url), "utf8");
    const contextSource = await readFile(new URL("../../src/context/BookingContext.tsx", import.meta.url), "utf8");
    const mockApiSource = await readFile(new URL("../../src/api/mockApi.ts", import.meta.url), "utf8");

    assert.doesNotMatch(appSource, /payload\.estimate/);
    assert.match(appSource, /services\.estimate\.calculateEstimate\(\{/);
    assert.match(contextSource, /api\.getAuthoritativeEstimate\(\{/);
    assert.doesNotMatch(contextSource, /sumBasePrice|calculatedPrice|useMemo<RepairEstimate>/);
    assert.match(mockApiSource, /getAuthoritativeEstimate/);
    assert.doesNotMatch(mockApiSource, /currency: 'USD'[\s\S]*minPrice: estimate\.minPrice/);
  });
});
