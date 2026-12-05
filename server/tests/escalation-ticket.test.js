import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  ESCALATION_STATE_MACHINE_VERSION,
  ESCALATION_TICKET_SCHEMA_VERSION,
  ESCALATION_TICKET_STATUSES,
  ESCALATION_TICKET_TRANSITIONS,
  escalationTransitionTarget,
  validateCreateEscalationTicketCommand,
  validateEscalationSafeContext,
  validateEscalationTicket,
  validateTransitionEscalationTicketCommand,
} from "../../shared/contracts/escalationTicket.js";
import { createEscalationService } from "../services/escalationService.js";

const NOW = "2026-08-09T12:00:00.000Z";
const fingerprint = "a".repeat(64);

function ids() {
  return {
    conversationId: randomUUID(),
    sourceTurnId: randomUUID(),
    sourceWorkflowId: randomUUID(),
    sourceRunId: randomUUID(),
    createOperationId: randomUUID(),
  };
}

function createCommand(overrides = {}) {
  return {
    ...ids(),
    category: "unknown",
    normalizedQuestionFingerprint: fingerprint,
    safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" },
    createdAt: NOW,
    ...overrides,
  };
}

function ticketFixture(overrides = {}) {
  const command = createCommand();
  return {
    ticketId: randomUUID(),
    conversationId: command.conversationId,
    sourceTurnId: command.sourceTurnId,
    sourceWorkflowId: command.sourceWorkflowId,
    sourceRunId: command.sourceRunId,
    category: command.category,
    status: "pending",
    schemaVersion: ESCALATION_TICKET_SCHEMA_VERSION,
    stateMachineVersion: ESCALATION_STATE_MACHINE_VERSION,
    stateVersion: 1,
    createdAt: NOW,
    updatedAt: NOW,
    notifiedAt: null,
    answeredAt: null,
    completedAt: null,
    cancelledAt: null,
    expiredAt: null,
    failedAt: null,
    expiresAt: null,
    questionFingerprint: fingerprint,
    safeContext: command.safeContext,
    ...overrides,
  };
}

describe("P7-T01 escalation contracts", () => {
  it("accepts a strict versioned ticket and rejects arbitrary state or keys", () => {
    const ticket = validateEscalationTicket(ticketFixture());
    assert.equal(ticket.status, "pending");
    assert.equal(ticket.schemaVersion, ESCALATION_TICKET_SCHEMA_VERSION);
    assert.equal(ticket.stateMachineVersion, ESCALATION_STATE_MACHINE_VERSION);
    assert.throws(() => validateEscalationTicket({ ...ticket, status: "waiting_for_admin" }));
    assert.throws(() => validateEscalationTicket({ ...ticket, unexpected: true }));
    assert.throws(() => validateEscalationTicket({ ...ticket, stateVersion: 0 }));
    assert.throws(() => validateEscalationTicket({ ...ticket, questionFingerprint: "not-a-fingerprint" }));
  });

  it("strictly validates create and transition commands without accepting caller state", () => {
    const command = validateCreateEscalationTicketCommand(createCommand());
    assert.equal(command.category, "unknown");
    assert.throws(() => validateCreateEscalationTicketCommand({ ...command, status: "completed" }));
    assert.throws(() => validateCreateEscalationTicketCommand({ ...command, ticketId: randomUUID() }));
    assert.throws(() => validateCreateEscalationTicketCommand({ ...command, normalizedQuestionFingerprint: "bad" }));

    const transition = validateTransitionEscalationTicketCommand({
      ticketId: randomUUID(),
      conversationId: randomUUID(),
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: NOW,
    });
    assert.equal(transition.action, "mark_notified");
    assert.throws(() => validateTransitionEscalationTicketCommand({ ...transition, targetStatus: "notified" }));
    assert.throws(() => validateTransitionEscalationTicketCommand({ ...transition, action: "set_status" }));
  });

  it("rejects prototype pollution and unsafe safe-context keys", () => {
    const polluted = JSON.parse(`{"intent":"unknown","__proto__":{"polluted":true}}`);
    assert.throws(() => validateEscalationSafeContext(polluted));
    assert.throws(() => validateCreateEscalationTicketCommand({ ...createCommand(), safeContext: { token: "secret" } }));
    assert.throws(() => validateEscalationSafeContext({ intent: "unknown", extra: "not allowed" }));
  });

  it("exposes a frozen explicit transition registry with terminal protection", () => {
    assert.ok(Object.isFrozen(ESCALATION_TICKET_TRANSITIONS));
    for (const status of ESCALATION_TICKET_STATUSES) assert.ok(Object.isFrozen(ESCALATION_TICKET_TRANSITIONS[status]));
    assert.equal(escalationTransitionTarget("pending", "mark_notified"), "notified");
    assert.equal(escalationTransitionTarget("notified", "accept_answer"), "answered");
    assert.equal(escalationTransitionTarget("answered", "begin_delivery"), "delivery_pending");
    assert.equal(escalationTransitionTarget("delivery_pending", "complete_delivery"), "completed");
    assert.equal(escalationTransitionTarget("completed", "cancel"), null);
    assert.equal(escalationTransitionTarget("expired", "mark_notified"), null);
  });

  it("creates only server-owned ticket metadata and does not depend on Telegram or waiting", async () => {
    let created;
    const repository = {
      async createTicket(input) {
        created = input.ticket;
        return { outcome: "created", ticket: input.ticket };
      },
      async getTicketForConversation() { return created; },
      async listTicketsForConversation() { return created ? [created] : []; },
      async transitionTicket() {
        return {
          outcome: "changed",
          event: {
            eventId: randomUUID(),
            ticketId: created.ticketId,
            conversationId: created.conversationId,
            operationId: randomUUID(),
            eventType: "transitioned",
            action: "mark_notified",
            previousStatus: "pending",
            currentStatus: "notified",
            stateVersion: 2,
            occurredAt: NOW,
          },
          ticket: created,
        };
      },
    };
    const service = createEscalationService({ repository, clock: () => new Date(NOW) });
    const command = createCommand();
    const result = await service.createTicket(command);
    assert.equal(result.status, "pending");
    assert.equal(result.duplicate, false);
    assert.match(result.ticketId, /^[0-9a-f-]{36}$/i);
    assert.equal(created.questionFingerprint.length, 64);
    assert.equal(Object.hasOwn(created, "question"), false);
    assert.equal(Object.hasOwn(created, "phone"), false);

    const transition = await service.transitionTicket({
      ticketId: result.ticketId,
      conversationId: command.conversationId,
      expectedStateVersion: 1,
      action: "mark_notified",
      operationId: randomUUID(),
      requestedAt: NOW,
    });
    assert.equal(transition.currentStatus, "notified");
    const source = await readFile(new URL("../services/escalationService.js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /telegram|pollTelegram|waitForAdmin/i);
  });
});
