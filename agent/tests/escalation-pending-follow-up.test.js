import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createPendingFollowUpResponseRequest } from "../src/escalation/pendingFollowUp.js";
import { createCustomerResponseFlow } from "../src/response/flow.js";
import { getCustomerResponseTemplate, validateCustomerResponseTemplateParity } from "../src/response/templates.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const ticketId = "22222222-2222-4222-8222-222222222222";
const sourceTurnId = "33333333-3333-4333-8333-333333333333";
const outboxMessageId = "44444444-4444-4444-8444-444444444444";

function result({ action = "pending_follow_up", responseKey = "ESCALATION_PENDING_ADMIN", ticketState = "notified", locale = "en", stateVersion = 2 } = {}) {
  return {
    followUpVersion: "escalation-follow-up-v1",
    matchedExistingTicket: true,
    action,
    ticket: { ticketId, conversationId, status: ticketState, stateVersion },
    directive: {
      action,
      ticketId,
      conversationId,
      ticketState,
      stateVersion,
      responseKey,
      locale,
      schemaVersion: "escalation-follow-up-v1",
    },
    nextStep: "complete_current_run",
    errorCode: null,
  };
}

function flow({ locale = "en", currentVersion = 2, enqueue = async () => ({ outboxMessageId, status: "queued" }) } = {}) {
  return createCustomerResponseFlow({
    config: { enabled: true, supportedLocales: [locale], defaultLocale: locale },
    enqueue,
    getCurrentWorkflowVersion: async () => ({ version: currentVersion }),
  });
}

describe("P7-T07 pending follow-up response boundary", () => {
  test("keeps fixed EN/TR templates structurally equivalent", () => {
    const parity = validateCustomerResponseTemplateParity();
    assert.deepEqual(parity.missing, { en: [], tr: [] });
    assert.deepEqual(parity.mismatches, []);
    assert.match(getCustomerResponseTemplate("escalation_follow_up", "ESCALATION_PENDING_PROCESSING", "en").text, /processed|support follow-up/i);
    assert.match(getCustomerResponseTemplate("escalation_follow_up", "ESCALATION_PENDING_ADMIN", "tr").text, /destek|yanıt/i);
  });

  test("renders a notified follow-up through the existing response boundary", async () => {
    const followUp = result();
    const request = createPendingFollowUpResponseRequest({ followUpResult: followUp, normalizedTurnId: sourceTurnId });
    assert.equal(request.workflowType, "escalation_follow_up");
    const telegramRequest = createPendingFollowUpResponseRequest({ followUpResult: followUp, normalizedTurnId: sourceTurnId, channel: "telegram" });
    assert.equal((await flow().render(telegramRequest)).command.channel, "telegram");
    assert.equal(request.workflowId, ticketId);
    const prepared = await flow().render(request);
    assert.match(prepared.rendered.text, /support team/i);
    assert.doesNotMatch(prepared.rendered.text, /22222222|within|today|hour|SLA/i);
    const submitted = await flow().submit(request);
    assert.equal(submitted.directiveType, "ESCALATION_PENDING_ADMIN");
    assert.equal(submitted.status, "queued");
  });

  test("renders processing, admin-pending, and delivery-pending semantics without timing promises", async () => {
    const cases = [
      ["pending_follow_up", "ESCALATION_PENDING_PROCESSING", "pending", /processed/i],
      ["pending_follow_up", "ESCALATION_PENDING_ADMIN", "notified", /waiting/i],
      ["answer_delivery_in_progress", "ESCALATION_ANSWER_PROCESSING", "answered", /preparing/i],
      ["answer_delivery_in_progress", "ESCALATION_ANSWER_DELIVERY_PENDING", "delivery_pending", /delivered|delivery/i],
    ];
    for (const [action, responseKey, ticketState, expected] of cases) {
      const prepared = await flow().render(createPendingFollowUpResponseRequest({
        followUpResult: result({ action, responseKey, ticketState }),
        normalizedTurnId: sourceTurnId,
      }));
      assert.match(prepared.rendered.text, expected);
      assert.doesNotMatch(prepared.rendered.text, /5 minutes|today|tomorrow|business hours|SLA/i);
    }
  });

  test("preserves Turkish locale and rejects caller-provided prose or terminal results", async () => {
    const request = createPendingFollowUpResponseRequest({
      followUpResult: result({ locale: "tr" }),
      normalizedTurnId: sourceTurnId,
    });
    const prepared = await flow({ locale: "tr" }).render(request);
    assert.match(prepared.rendered.text, /destek ekibimize|yanıtlarını/i);
    assert.throws(() => createPendingFollowUpResponseRequest({
      followUpResult: { ...result(), customerText: "admin answered" },
      normalizedTurnId: sourceTurnId,
    }));
    assert.throws(() => createPendingFollowUpResponseRequest({
      followUpResult: { ...result(), action: "no_follow_up", directive: null, ticket: null },
      normalizedTurnId: sourceTurnId,
    }));
  });

  test("keeps response idempotency stable for an inbound replay", async () => {
    const request = createPendingFollowUpResponseRequest({ followUpResult: result(), normalizedTurnId: sourceTurnId });
    const flowInstance = flow({ enqueue: async () => ({ outboxMessageId, status: "existing" }) });
    const first = await flowInstance.submit(request);
    const replay = await flowInstance.submit(request);
    assert.equal(first.idempotencyKey, replay.idempotencyKey);
    assert.equal(first.responseId, replay.responseId);
    assert.equal(replay.status, "existing");
  });
});
