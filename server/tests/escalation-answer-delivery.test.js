import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import {
  ESCALATION_ANSWER_DELIVERY_VERSION,
  ESCALATION_CUSTOMER_ANSWER_MAX_CHARS,
  ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION,
  escalationAnswerDeliveryCommandSchema,
  renderEscalationCustomerAnswer,
  sanitizeEscalationAnswerText,
} from "../../shared/contracts/escalationAnswerDelivery.js";
import { resolveEscalationAnswerDeliveryConfig } from "../config/escalationAnswerDelivery.js";
import { createEscalationAnswerDeliveryService } from "../services/escalationAnswerDeliveryService.js";

function command(overrides = {}) {
  return {
    ticketId: randomUUID(),
    answerId: randomUUID(),
    conversationId: randomUUID(),
    deliveryOperationId: randomUUID(),
    requestedAt: "2026-08-11T12:00:00.000Z",
    ...overrides,
  };
}

describe("P7-T06 escalation answer delivery contracts", () => {
  test("accepts only server-owned scheduling fields", () => {
    const parsed = escalationAnswerDeliveryCommandSchema.parse(command());
    assert.equal(Object.keys(parsed).length, 5);
    assert.throws(() => escalationAnswerDeliveryCommandSchema.parse({ ...command(), answerText: "caller content" }));
    assert.throws(() => escalationAnswerDeliveryCommandSchema.parse({ ...command(), recipientExternalId: "provider-target" }));
    assert.throws(() => escalationAnswerDeliveryCommandSchema.parse({ ...command(), status: "answered" }));
  });

  test("renders fixed English and Turkish wrappers without translation or caller templates", () => {
    assert.equal(renderEscalationCustomerAnswer("The technician will confirm the next step.", "en"), "Here's the update from our support team:\n\nThe technician will confirm the next step.");
    assert.equal(renderEscalationCustomerAnswer("Teknisyen sonraki adımı teyit edecek.", "tr"), "Destek ekibimizden gelen yanıt:\n\nTeknisyen sonraki adımı teyit edecek.");
    assert.throws(() => renderEscalationCustomerAnswer("https://example.invalid", "en"));
    assert.throws(() => renderEscalationCustomerAnswer("<script>bad</script>", "en"));
  });

  test("rejects an answer that cannot fit the WhatsApp limit instead of truncating it", () => {
    const answer = "x".repeat(ESCALATION_CUSTOMER_ANSWER_MAX_CHARS);
    assert.throws(() => renderEscalationCustomerAnswer(answer, "en"), /too large/);
    assert.equal(sanitizeEscalationAnswerText("  stable\r\nanswer  "), "stable\nanswer");
  });

  test("is disabled by default and requires the existing Outbox when enabled", async () => {
    const config = resolveEscalationAnswerDeliveryConfig({ env: {}, driver: "json" });
    assert.equal(config.enabled, false);
    const service = createEscalationAnswerDeliveryService({ config });
    const result = await service.schedule(command());
    assert.equal(result.status, "disabled");
    assert.equal(result.deliveryVersion, ESCALATION_ANSWER_DELIVERY_VERSION);
    assert.throws(
      () => resolveEscalationAnswerDeliveryConfig({ env: { ESCALATION_ANSWER_DELIVERY_ENABLED: "true" }, driver: "postgres", outboxDispatcher: { enabled: false } }),
      /Outbox dispatcher/,
    );
    assert.equal(ESCALATION_CUSTOMER_ANSWER_TEMPLATE_VERSION, "escalation-customer-answer-v1");
  });
});
