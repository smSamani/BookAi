import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { createRuntime } from "../createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";

const availability = await probeTestDatabase();

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
    WHATSAPP_WEBHOOK_ENABLED: "false",
    OUTBOX_DISPATCHER_ENABLED: "false",
    TELEGRAM_ADMIN_BOT_ENABLED: "false",
  };
}

describe("approved knowledge staff API", { skip: availability.available ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let runtime;
  let server;
  let baseUrl;
  let admin;
  let adminCookie;
  let supportCookie;

  async function request(path, options = {}, cookie = undefined) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...(options.headers || {}),
      },
    });
    const body = response.status === 204 ? {} : await response.json();
    return { response, body };
  }

  async function login(email, password) {
    const result = await request("/api/staff/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }, "");
    return {
      ...result,
      cookie: (result.response.headers.get("set-cookie") || "").split(";", 1)[0],
    };
  }

  before(async () => {
    database = await createIsolatedTestDatabase({ env: environment() });
    runtime = await createRuntime({ env: environment(), pool: database.pool, ownPool: false });
    admin = await runtime.services.staffAuth.createUser({
      email: "knowledge-api-admin@example.test",
      displayName: "Knowledge API Admin",
      password: "Knowledge API Admin Password 2026!",
      roleIds: ["admin"],
    });
    const support = await runtime.services.staffAuth.createUser({
      email: "knowledge-api-support@example.test",
      displayName: "Knowledge API Support",
      password: "Knowledge API Support Password 2026!",
      roleIds: ["support"],
    });
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    adminCookie = (await login(admin.email, "Knowledge API Admin Password 2026!")).cookie;
    supportCookie = (await login(support.email, "Knowledge API Support Password 2026!")).cookie;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (runtime) await runtime.close();
    if (database) await database.cleanup();
  });

  it("requires the existing staff session and uses the authenticated actor", async () => {
    const unauthenticated = await request("/api/staff/knowledge", {
      method: "POST",
      body: JSON.stringify({
        knowledgeKey: "api.auth.test",
        category: "faq",
        contentType: "faq",
        locale: "en",
        content: { title: "Auth", body: "This should not be created." },
      }),
    });
    assert.equal(unauthenticated.response.status, 401);

    const created = await request("/api/staff/knowledge", {
      method: "POST",
      body: JSON.stringify({
        knowledgeKey: "api.auth.test",
        category: "faq",
        contentType: "faq",
        locale: "en",
        content: { title: "Auth", body: "Created by the authenticated staff actor." },
        actorId: "forged-request-actor",
      }),
    }, adminCookie);
    assert.equal(created.response.status, 400);
    assert.match(created.body.error.message, /validation/i);

    const valid = await request("/api/staff/knowledge", {
      method: "POST",
      body: JSON.stringify({
        knowledgeKey: "api.auth.test",
        category: "faq",
        contentType: "faq",
        locale: "en",
        content: { title: "Auth", body: "Created by the authenticated staff actor." },
      }),
    }, adminCookie);
    assert.equal(valid.response.status, 201);
    const audit = await database.pool.query(
      "SELECT actor_type, actor_id FROM audit_events WHERE resource_type = 'knowledge_entry' AND resource_id = $1",
      [valid.body.entry.id],
    );
    assert.deepEqual(audit.rows[0], { actor_type: "staff", actor_id: admin.id });
  });

  it("allows support read access but denies lifecycle writes", async () => {
    const listing = await request("/api/staff/knowledge", {}, supportCookie);
    assert.equal(listing.response.status, 200);
    assert.equal(listing.body.total, 1);
    const denied = await request("/api/staff/knowledge", {
      method: "POST",
      body: JSON.stringify({
        knowledgeKey: "api.support.write",
        category: "faq",
        contentType: "faq",
        locale: "en",
        content: { title: "Denied", body: "Support cannot create this." },
      }),
    }, supportCookie);
    assert.equal(denied.response.status, 403);
    assert.equal(denied.body.error.code, "permission_denied");
  });
});
