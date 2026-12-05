import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateEstimate } from "../services/estimateService.js";
import { listDevices, resolveDevice } from "../services/catalogService.js";
import { listRepairIssues } from "../services/repairIssueService.js";
import {
  bookingCreateRequestSchema,
  bookingReferenceSchema,
  bookingResponseSchema,
  canonicalRepairIssueIds,
  createErrorEnvelope,
  deviceCatalogResponseSchema,
  estimateResponseSchema,
  errorEnvelopeSchema,
  errorDetailsSchema,
  projectPublicBooking,
  projectPublicDevice,
  projectStaffBooking,
  deviceIdSchema,
  idempotencyKeySchema,
  postcodeSchema,
  repairIssueIdSchema,
  publicBookingSchema,
  repairIssueListResponseSchema,
  trackingResponseSchema,
  knowledgeKeySchema,
  knowledgeEntryCreateRequestSchema,
  parseKnowledgeContent,
} from "../../shared/contracts/index.js";

const baseBooking = () => ({
  id: "booking_contract_fixture",
  reference: "ATA-20260802-ABC123",
  status: "submitted",
  statusHistory: [{ status: "submitted", note: "Booking received.", at: "2026-08-02T12:00:00.000Z", actor: "system" }],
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
  },
  issues: [{ id: "screen", name: "Screen Replacement", description: "Cracked display.", basePriceTry: 2450 }],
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
    reason: "Service is available for this area and method.",
  },
  appointment: null,
  estimate: {
    currency: "TRY",
    minPrice: 2505,
    maxPrice: 3044,
    timeEstimate: "1.5 Hours",
    estimatedMinutes: 75,
    partsAvailability: "in_stock",
    issues: [{ id: "screen", name: "Screen Replacement", description: "Cracked display." }],
    warnings: [],
    assumptions: ["Final pricing is confirmed after physical inspection."],
    version: "pricing-v1-fixture",
    validUntil: "2026-08-02T13:00:00.000Z",
    manualAssessmentRequired: false,
  },
  assignedTechnician: null,
  messages: [],
  createdAt: "2026-08-02T12:00:00.000Z",
  updatedAt: "2026-08-02T12:00:00.000Z",
  customer: { name: "Fictional Customer", phone: "+90 555 000 0000", email: "customer@example.test" },
  intake: { description: "Fixture only.", voiceSummary: null, photoIds: [] },
});

describe("shared Zod API contracts", () => {
  it("provides reusable boundary primitives", () => {
    assert.equal(bookingReferenceSchema.safeParse("ATA-20260802-ABC123").success, true);
    assert.equal(bookingReferenceSchema.safeParse("REP-26-ABC123").success, false);
    assert.equal(deviceIdSchema.safeParse("apple-iphone-15").success, true);
    assert.equal(idempotencyKeySchema.safeParse("booking-fixture-001").success, true);
    assert.equal(idempotencyKeySchema.safeParse("unsafe/key").success, false);
    assert.equal(postcodeSchema.safeParse("34000").success, true);
    assert.equal(repairIssueIdSchema.safeParse("screen").success, true);
    assert.equal(errorDetailsSchema.safeParse({ field: "status" }).success, true);
  });

  it("accepts the standard error envelope and rejects stack fields", () => {
    const envelope = createErrorEnvelope({
      code: "VALIDATION_FAILED",
      category: "validation",
      message: "Some fields need attention.",
      retryable: false,
      requestId: "req_contract_fixture",
      fieldErrors: [{ field: "customer.phone", code: "PHONE_REQUIRED", message: "Phone is required." }],
    });

    assert.equal(errorEnvelopeSchema.safeParse(envelope).success, true);
    assert.equal(errorEnvelopeSchema.safeParse({ ...envelope, error: { ...envelope.error, stack: "secret" } }).success, false);
  });

  it("accepts current catalog and taxonomy responses", () => {
    const catalog = deviceCatalogResponseSchema.parse(listDevices({ category: "all", limit: 500 }));
    assert.ok(catalog.items.length > 0);
    assert.equal(catalog.items.some((item) => item.custom === false), true);

    const issues = repairIssueListResponseSchema.parse({ items: listRepairIssues({ deviceCategory: "smartphone" }) });
    assert.deepEqual(issues.items.map((issue) => issue.id), canonicalRepairIssueIds);
    assert.ok(issues.items.every((issue) => issue.translations.en && issue.translations.tr));
  });

  it("rejects malformed estimates and preserves authoritative estimate semantics", () => {
    const device = resolveDevice({ deviceId: "apple-iphone-15" });
    const response = estimateResponseSchema.parse({
      device: projectPublicDevice(device),
      estimate: calculateEstimate({ device, issueIds: ["screen"], serviceMethod: "pickup" }),
    });
    assert.equal(response.estimate.currency, "TRY");
    assert.equal(estimateResponseSchema.safeParse({
      ...response,
      estimate: { ...response.estimate, minPrice: 100, maxPrice: 10 },
    }).success, false);
    assert.equal(estimateResponseSchema.safeParse({
      ...response,
      estimate: { ...response.estimate, currency: undefined },
    }).success, false);
    assert.equal(estimateResponseSchema.safeParse({
      ...response,
      estimate: { ...response.estimate, minPrice: Number.POSITIVE_INFINITY },
    }).success, false);
  });

  it("accepts booking input while stripping client estimate authority", () => {
    const parsed = bookingCreateRequestSchema.safeParse({
      customer: { name: "Fictional Customer", phone: "+90 555 000 0000" },
      deviceId: "apple-iphone-15",
      issueIds: ["screen"],
      serviceMethod: "pickup",
      estimate: { currency: "USD", minPrice: 1, maxPrice: 2 },
    });
    assert.equal(parsed.success, true);
    assert.equal("estimate" in parsed.data, false);
  });

  it("keeps public and staff booking projections separate", () => {
    const source = baseBooking();
    const publicBooking = projectPublicBooking(source);
    const staffBooking = projectStaffBooking(source);

    assert.equal("customer" in publicBooking, false);
    assert.equal("intake" in publicBooking, false);
    assert.equal("basePriceTry" in publicBooking.issues[0], false);
    assert.equal("customer" in staffBooking, true);
    assert.equal("intake" in staffBooking, true);
    assert.equal("apiKey" in staffBooking, false);
    assert.equal(publicBookingSchema.safeParse({ ...publicBooking, customer: source.customer }).success, false);
    assert.equal(trackingResponseSchema.safeParse(publicBooking).success, true);
    assert.equal(bookingResponseSchema.safeParse({ booking: publicBooking, nextActions: ["Review"] }).success, true);
  });

  it("normalizes legacy stored estimate labels without exposing internal fields", () => {
    const legacy = baseBooking();
    legacy.estimate = {
      currency: "USD",
      minPrice: 347,
      maxPrice: 424,
      timeEstimate: "3.5 Hours",
      partsAvailability: "In Stock",
    };
    const projected = projectPublicBooking(legacy);
    assert.equal(projected.estimate.partsAvailability, "in_stock");
    assert.equal(projected.estimate.validUntil, null);
    assert.equal("basePriceTry" in projected.issues[0], false);
  });

  it("keeps governed knowledge content bounded and operationally scoped", () => {
    assert.equal(knowledgeKeySchema.safeParse("repair.chat.guidance").success, true);
    assert.equal(knowledgeKeySchema.safeParse("../unsafe").success, false);
    assert.equal(knowledgeKeySchema.safeParse("123e4567-e89b-12d3-a456-426614174000").success, false);
    assert.equal(parseKnowledgeContent({ body: "Use the Track Repair page." }, "approved_guidance").success, true);
    assert.equal(parseKnowledgeContent({ body: "<script>alert(1)</script>" }, "approved_guidance").success, false);
    assert.equal(parseKnowledgeContent({ body: "api_key=fictional" }, "approved_guidance").success, false);
    assert.equal(parseKnowledgeContent({ body: "Internal UUID 123e4567-e89b-12d3-a456-426614174000" }, "approved_guidance").success, false);
    assert.equal(parseKnowledgeContent({ body: "Call +44 7000 000000 for help." }, "approved_guidance").success, false);
    assert.equal(parseKnowledgeContent({ kind: "coverage_areas", items: [{ key: "istanbul", label: "Istanbul", value: true }] }, "structured_policy").success, true);
    assert.equal(parseKnowledgeContent({ kind: "coverage_areas", items: [{ key: "istanbul", label: "Istanbul", value: "https://user:pass@example.test" }] }, "structured_policy").success, false);
  });

  it("keeps knowledge category and content type aligned", () => {
    const request = {
      knowledgeKey: "coverage.policy",
      category: "structured_policy",
      contentType: "approved_guidance",
      locale: "en",
      content: { body: "Fixture content." },
    };
    assert.equal(knowledgeEntryCreateRequestSchema.safeParse(request).success, false);
  });
});
