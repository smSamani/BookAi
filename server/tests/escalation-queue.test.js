import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createServer } from "../app.js";
import {
  escalationQueueResponseSchema,
  safeParseEscalationQueueSearchParams,
} from "../../shared/contracts/escalationQueue.js";
import { createEscalationQueueService, EscalationQueueInputError } from "../services/escalationQueueService.js";
import { createPostgresEscalationQueueRepository } from "../repositories/postgres/postgresEscalationQueueRepository.js";

const TICKET_ID = "11111111-1111-4111-8111-111111111111";
const CONVERSATION_ID = "22222222-2222-4222-8222-222222222222";
const CREATED_AT = "2026-08-11T10:00:00.000Z";

function row(overrides = {}) {
  return {
    ticketId: TICKET_ID,
    conversationId: CONVERSATION_ID,
    category: "unknown",
    status: "notified",
    locale: "en",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    expiresAt: null,
    initialSent: true,
    initialSentAt: CREATED_AT,
    reminderCount: 0,
    lastReminderAt: null,
    answerPresent: false,
    answerAt: null,
    deliveryState: "not_started",
    completedAt: null,
    ...overrides,
  };
}

function responseFixture() {
  return {
    projectionVersion: "escalation-queue-v1",
    items: [{
      ticketId: TICKET_ID,
      conversationId: CONVERSATION_ID,
      category: "unknown",
      status: "notified",
      locale: "en",
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      expiresAt: null,
      notification: { initialSent: true, initialSentAt: CREATED_AT, reminderCount: 0, lastReminderAt: null },
      answer: { present: false, answeredAt: null },
      delivery: { state: "not_started", completedAt: null },
      timing: { ageBucket: "1_to_4h", expired: false },
    }],
    nextCursor: null,
    hasMore: false,
  };
}

describe("P7-T09 escalation queue contracts and service", () => {
  test("parses bounded filters and rejects unknown query keys", () => {
    const parsed = safeParseEscalationQueueSearchParams(new URLSearchParams(
      "limit=20&status=pending,notified&category=unknown&locale=tr&hasAnswer=false&deliveryState=pending&sort=newest_first",
    ));
    assert.equal(parsed.success, true);
    assert.deepEqual(parsed.data.statuses, ["pending", "notified"]);
    assert.equal(parsed.data.sort, "newest_first");
    assert.equal(parsed.data.hasAnswer, false);
    const unknown = safeParseEscalationQueueSearchParams(new URLSearchParams("question=secret"));
    assert.equal(unknown.success, false);
    assert.match(unknown.error.issues[0].message, /Unrecognized/);
  });

  test("rejects invalid ranges, unbounded limits, and duplicate scalar filters", () => {
    assert.equal(safeParseEscalationQueueSearchParams(new URLSearchParams("limit=101")).success, false);
    assert.equal(safeParseEscalationQueueSearchParams(new URLSearchParams("createdFrom=2026-08-12T00:00:00Z&createdTo=2026-08-11T00:00:00Z")).success, false);
    assert.equal(safeParseEscalationQueueSearchParams(new URLSearchParams("locale=en&locale=tr")).success, false);
    assert.equal(safeParseEscalationQueueSearchParams(new URLSearchParams("__proto__[polluted]=true")).success, false);
  });

  test("projects one bounded repository page and binds cursors to filters", async () => {
    const calls = [];
    const service = createEscalationQueueService({
      repository: {
        async listQueue(input) {
          calls.push(input);
          return { items: [row()], hasMore: true };
        },
      },
      clock: () => new Date("2026-08-11T12:00:00.000Z"),
    });
    const first = await service.list({ limit: 1, statuses: ["notified"] });
    escalationQueueResponseSchema.parse(first);
    assert.ok(first.nextCursor);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].statuses, ["notified"]);
    assert.equal(calls[0].cursor, null);
    assert.equal(first.items[0].timing.ageBucket, "1_to_4h");
    assert.doesNotMatch(JSON.stringify(first), /question|answer_text|phone|email|telegram|provider/i);

    await service.list({ limit: 1, statuses: ["notified"], cursor: first.nextCursor });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].cursor.ticketId, TICKET_ID);
    await assert.rejects(
      service.list({ limit: 1, statuses: ["pending"], cursor: first.nextCursor }),
      (error) => error instanceof EscalationQueueInputError,
    );
    await assert.rejects(
      service.list({ limit: 1, statuses: ["notified"], cursor: "not-a-cursor" }),
      (error) => error instanceof EscalationQueueInputError,
    );
    const decoded = JSON.parse(Buffer.from(first.nextCursor, "base64url").toString("utf8"));
    decoded.createdAt = "2026-08-12T12:00:00.000Z";
    const tampered = Buffer.from(JSON.stringify(decoded), "utf8").toString("base64url");
    await assert.rejects(
      service.list({ limit: 1, statuses: ["notified"], cursor: tampered }),
      (error) => error instanceof EscalationQueueInputError,
    );
  });

  test("rejects response fields outside the versioned safe projection", () => {
    assert.throws(() => escalationQueueResponseSchema.parse({
      ...responseFixture(),
      items: [{ ...responseFixture().items[0], question: "secret" }],
    }));
  });

  test("loads one bounded page with one parameterized repository query", async () => {
    const calls = [];
    const repository = createPostgresEscalationQueueRepository({
      executor: {
        async query(text, values) {
          calls.push({ text, values });
          return { rows: [] };
        },
      },
    });
    const result = await repository.listQueue({ statuses: ["notified"], limit: 10 });
    assert.deepEqual(result, { items: [], hasMore: false });
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /WITH base_tickets AS/);
    assert.match(calls[0].text, /LEFT JOIN LATERAL/);
    assert.equal(calls[0].values.at(-1), 11);
  });
});

describe("P7-T09 staff queue read-only HTTP boundary", () => {
  let server;
  let baseUrl;
  let allowed;
  const serviceCalls = [];

  before(async () => {
    allowed = true;
    const runtime = {
      driver: "postgres",
      config: { productionLike: false },
      services: {
        staffAuth: {
          async authenticateToken(token) {
            if (token !== "s".repeat(32)) return undefined;
            return {
              principal: { id: "33333333-3333-4333-8333-333333333333", roles: ["ai_operations_viewer"], permissions: ["ai_operations.read"] },
              session: { id: "44444444-4444-4444-8444-444444444444", expiresAt: "2026-08-12T00:00:00.000Z" },
            };
          },
          hasPermission() { return allowed; },
        },
        escalationQueue: {
          async list(input) {
            serviceCalls.push(input);
            return responseFixture();
          },
        },
      },
    };
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { ...(options.headers || {}) },
    });
    return { response, body: await response.json() };
  }

  test("requires staff authentication and ai_operations.read", async () => {
    const unauthenticated = await request("/api/staff/ai/escalations");
    assert.equal(unauthenticated.response.status, 401);
    allowed = false;
    const forbidden = await request("/api/staff/ai/escalations", { headers: { Cookie: `ifixnow_staff_session=${"s".repeat(32)}` } });
    assert.equal(forbidden.response.status, 403);
    allowed = true;
  });

  test("returns a strict safe projection and rejects write methods", async () => {
    const result = await request("/api/staff/ai/escalations?status=notified&limit=10", { headers: { Cookie: `ifixnow_staff_session=${"s".repeat(32)}` } });
    assert.equal(result.response.status, 200);
    escalationQueueResponseSchema.parse(result.body);
    assert.equal(serviceCalls.at(-1).statuses[0], "notified");
    assert.doesNotMatch(JSON.stringify(result.body), /question|answer_text|phone|email|telegram|provider|lease/i);
    const mutation = await request("/api/staff/ai/escalations", { method: "POST", headers: { Cookie: `ifixnow_staff_session=${"s".repeat(32)}` }, body: "{}" });
    assert.equal(mutation.response.status, 405);
  });

  test("rejects unknown filters without calling the queue service", async () => {
    const before = serviceCalls.length;
    const result = await request("/api/staff/ai/escalations?question=secret", { headers: { Cookie: `ifixnow_staff_session=${"s".repeat(32)}` } });
    assert.equal(result.response.status, 400);
    assert.equal(result.body.error.code, "escalation_queue_input_invalid");
    assert.equal(serviceCalls.length, before);
  });
});
