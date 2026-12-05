import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "../app.js";
import {
  normalizeRepairIssueConfiguration,
  repairIssues,
} from "../data/repairIssues.js";
import { resolveRepairSelection } from "../services/repairIssueService.js";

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

describe("Core API repair-issue taxonomy", () => {
  before(async () => {
    server = createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns an ordered, customer-safe taxonomy with separated labels", async () => {
    const first = await request("/api/repair-issues");
    const second = await request("/api/repair-issues");

    assert.equal(first.response.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.deepEqual(first.body.items.map((issue) => issue.id), [
      "screen",
      "battery",
      "charge_port",
      "speaker_mic",
      "camera",
      "back_glass",
      "water_damage",
      "software",
      "diagnostics",
    ]);
    assert.ok(first.body.items.every((issue) => issue.active === true));
    assert.ok(first.body.items.every((issue) => issue.id !== issue.label));
    assert.ok(first.body.items.every((issue) => issue.translations.en && issue.translations.tr));
    assert.ok(first.body.items.every((issue) => issue.applicableCategories.includes("smartphone")));
    assert.doesNotMatch(JSON.stringify(first.body), /basePriceTry|baseMinutes|pricingKey|apiKey|token|storage/i);
  });

  it("filters by supported device category and rejects invalid filters", async () => {
    const filtered = await request("/api/repair-issues?deviceCategory=tablet");
    assert.equal(filtered.response.status, 200);
    assert.ok(filtered.body.items.length > 0);
    assert.ok(filtered.body.items.every((issue) => issue.applicableCategories.includes("tablet")));

    const invalid = await request("/api/repair-issues?deviceCategory=laptop");
    assert.equal(invalid.response.status, 400);
    assert.match(invalid.body.error.message, /deviceCategory/);
    assert.doesNotMatch(JSON.stringify(invalid.body), /stack|node_modules|server\//i);
  });

  it("keeps inactive legacy records resolvable without offering them for new selection", () => {
    const configured = normalizeRepairIssueConfiguration(
      repairIssues.map((issue) => issue.id === "screen" ? { ...issue, active: false } : issue),
    );
    const inactive = resolveRepairSelection(
      { issueIds: ["screen"], serviceMethod: "pickup" },
      { configuredIssues: configured, deviceCategory: "smartphone" },
    );
    assert.deepEqual(inactive.issueIds, []);
    assert.deepEqual(inactive.inactive, ["screen"]);

    const active = resolveRepairSelection(
      { issueIds: ["battery"], serviceMethod: "pickup" },
      { configuredIssues: configured, deviceCategory: "smartphone" },
    );
    assert.deepEqual(active.issueIds, ["battery"]);
    assert.equal(active.issues[0].id, "battery");
  });

  it("resolves a narrow legacy label alias to the backend-owned stable id", () => {
    const selection = resolveRepairSelection(
      { issueIds: ["Other Repair / Diagnostics"], serviceMethod: "dropoff" },
      { configuredIssues: repairIssues, deviceCategory: "smartphone" },
    );
    assert.deepEqual(selection.issueIds, ["diagnostics"]);
    assert.equal(selection.issues[0].name, "General Diagnostics");

    const unknown = resolveRepairSelection(
      { issueIds: ["Customer invented issue"], serviceMethod: "dropoff" },
      { configuredIssues: repairIssues, deviceCategory: "smartphone" },
    );
    assert.deepEqual(unknown.issueIds, []);
    assert.deepEqual(unknown.invalid, ["Customer invented issue"]);
  });

  it("accepts legacy labels only through the server compatibility boundary", async () => {
    const result = await request("/api/estimates", {
      method: "POST",
      body: JSON.stringify({
        deviceId: "apple-iphone-15",
        issueIds: ["Other Repair / Diagnostics"],
        serviceMethod: "dropoff",
      }),
    });
    assert.equal(result.response.status, 200);
    assert.deepEqual(result.body.estimate.issues.map((issue) => issue.id), ["diagnostics"]);
  });

  it("rejects overlong custom issue context before booking persistence", async () => {
    const result = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "repair-issues-test-overlong-001" },
      body: JSON.stringify({
        customer: { name: "Test Customer", phone: "+905000000000" },
        deviceId: "apple-iphone-15",
        issueIds: ["screen"],
        serviceMethod: "dropoff",
        description: "x".repeat(1001),
      }),
    });
    assert.equal(result.response.status, 400);
    assert.match(JSON.stringify(result.body), /at most 1000 characters/);
  });

  it("keeps production frontend issue ownership on the Core API path", async () => {
    const mockApi = await readFile(new URL("../../src/api/mockApi.ts", import.meta.url), "utf8");
    const bookingContext = await readFile(new URL("../../src/context/BookingContext.tsx", import.meta.url), "utf8");
    const stepOne = await readFile(new URL("../../src/components/Step1DeviceIssue.tsx", import.meta.url), "utf8");
    assert.match(mockApi, /backendApi\.getRepairIssues/);
    assert.doesNotMatch(mockApi, /export const REPAIR_ISSUES|ISSUE_ID_MAP/);
    assert.match(bookingContext, /api\.getRepairIssues\(bookingData\.deviceType\)/);
    assert.match(stepOne, /repairIssuesStatus === 'error'/);
    assert.doesNotMatch(stepOne, /const tr: Record/);
  });
});
