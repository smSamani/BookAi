import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { createServer, requireAnyServiceScope, requireServiceScope, extractBearerServiceToken } from "../app.js";
import { createRuntime } from "../createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { assertRuntimeStorageUnchanged, snapshotRuntimeStorage } from "../db/testStorage.js";
import {
  createServiceToken,
  hashServiceToken,
  isValidServiceToken,
  createPostgresServiceAuthService,
} from "../security/serviceAuth.js";

const availability = await probeTestDatabase();

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
    CORS_ORIGIN: "*",
  };
}

function captureResponse() {
  const state = { statusCode: undefined, body: undefined };
  return {
    state,
    response: {
      corsOrigin: "*",
      writeHead(statusCode) { state.statusCode = statusCode; },
      end(body) { state.body = body; },
    },
  };
}

function serviceRequest(token, overrides = {}) {
  return {
    method: "GET",
    url: "/internal/agent",
    headers: { authorization: token ? `Bearer ${token}` : undefined, ...(overrides.headers || {}) },
    rawHeaders: token ? ["Authorization", `Bearer ${token}`] : [],
    ...overrides,
  };
}

describe("service identities and scoped machine authentication", { skip: availability.available ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let runtime;
  let server;
  let baseUrl;
  let admin;
  let adminCookie;
  let storageBefore;

  async function start() {
    runtime = await createRuntime({ env: environment(), pool: database.pool, ownPool: false });
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }

  async function stop() {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = undefined;
    if (runtime) await runtime.close();
    runtime = undefined;
  }

  async function request(path, options = {}, cookie = adminCookie) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) },
    });
    const body = response.status === 204 ? {} : await response.json();
    return { response, body };
  }

  async function login(email, password) {
    const result = await request("/api/staff/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }, "");
    return { ...result, cookie: (result.response.headers.get("set-cookie") || "").split(";", 1)[0] };
  }

  async function createCredential(identityId, expiresAt) {
    const issued = await request(`/api/staff/service-identities/${identityId}/credentials`, {
      method: "POST",
      body: JSON.stringify({ expiresAt }),
    });
    assert.equal(issued.response.status, 201);
    assert.match(issued.body.token, /^ifix_agent_[A-Za-z0-9_-]{43}$/);
    return issued.body;
  }

  before(async () => {
    storageBefore = await snapshotRuntimeStorage();
    database = await createIsolatedTestDatabase({ env: environment() });
    await start();
    admin = await runtime.services.staffAuth.createUser({
      email: "service-admin@example.test",
      displayName: "Service Identity Admin",
      password: "Fixture Service Admin Password 2026!",
      roleIds: ["admin"],
    });
    adminCookie = (await login(admin.email, "Fixture Service Admin Password 2026!")).cookie;
  });

  after(async () => {
    await stop();
    if (database) await database.cleanup();
    assertRuntimeStorageUnchanged(storageBefore, await snapshotRuntimeStorage());
  });

  it("generates opaque high-entropy tokens and rejects unsafe bearer locations", async () => {
    const first = createServiceToken();
    const second = createServiceToken();
    assert.notEqual(first, second);
    assert.equal(isValidServiceToken(first), true);
    assert.equal(first.length, 54);
    assert.match(hashServiceToken(first), /^[0-9a-f]{64}$/);
    assert.notEqual(hashServiceToken(first), first);
    assert.equal(extractBearerServiceToken(serviceRequest(first)), first);
    assert.equal(extractBearerServiceToken(serviceRequest(null)), null);
    for (const req of [
      serviceRequest(null, { headers: { authorization: "Basic fixture" } }),
      serviceRequest(null, { headers: { authorization: "Bearer" } }),
      serviceRequest(null, { headers: { authorization: `Bearer ${"x".repeat(300)}` } }),
      serviceRequest(first, { rawHeaders: ["Authorization", `Bearer ${first}`, "authorization", `Bearer ${first}`] }),
      serviceRequest(null, { url: "/internal?access_token=fixture" }),
      serviceRequest(null, { headers: { cookie: `service_token=${first}` } }),
    ]) assert.throws(() => extractBearerServiceToken(req), /invalid/i);
    assert.equal(extractBearerServiceToken({ url: "/internal", headers: {}, body: { token: first }, rawHeaders: [] }), null);
  });

  it("keeps service identities separate from staff users and restricts management to admin", async () => {
    const created = await request("/api/staff/service-identities", {
      method: "POST",
      body: JSON.stringify({ name: "agent-runtime", description: "Customer-safe Agent Core API identity", scopeIds: ["catalog.read"] }),
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.identity.name, "agent-runtime");
    assert.deepEqual(created.body.identity.scopes, ["catalog.read"]);
    assert.equal("token" in created.body, false);
    assert.equal("tokenHash" in created.body.identity, false);

    const duplicate = await request("/api/staff/service-identities", {
      method: "POST",
      body: JSON.stringify({ name: "agent-runtime", scopeIds: [] }),
    });
    assert.equal(duplicate.response.status, 409);
    assert.equal(duplicate.body.error.code, "service_identity_conflict");

    const invalidScope = await request(`/api/staff/service-identities/${created.body.identity.id}/scopes`, {
      method: "POST",
      body: JSON.stringify({ scopeId: "staff_user.create" }),
    });
    assert.equal(invalidScope.response.status, 400);

    const technician = await runtime.services.staffAuth.createUser({
      email: "service-technician@example.test",
      displayName: "Service Technician",
      password: "Fixture Service Technician Password 2026!",
      roleIds: ["technician"],
    });
    const technicianCookie = (await login(technician.email, "Fixture Service Technician Password 2026!")).cookie;
    const forbidden = await request("/api/staff/service-identities", {}, technicianCookie);
    assert.equal(forbidden.response.status, 403);
    assert.equal(forbidden.body.error.code, "permission_denied");

    const assigned = await request(`/api/staff/service-identities/${created.body.identity.id}/scopes`, {
      method: "POST",
      body: JSON.stringify({ scopeId: "booking.read" }),
    });
    assert.equal(assigned.response.status, 200);
    assert.deepEqual(assigned.body.identity.scopes, ["booking.read", "catalog.read"]);
    const removed = await request(`/api/staff/service-identities/${created.body.identity.id}/scopes/booking.read`, { method: "DELETE" });
    assert.equal(removed.response.status, 200);
    assert.deepEqual(removed.body.identity.scopes, ["catalog.read"]);
  });

  it("issues only one-time plaintext credentials and authenticates a service principal by scope", async () => {
    const identity = (await request("/api/staff/service-identities", {}, adminCookie)).body.items[0];
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const issued = await createCredential(identity.id, expiresAt);
    assert.equal(issued.body, undefined);
    const credentialRow = await database.pool.query(
      "SELECT token_hash, token_prefix, status, expires_at FROM service_credentials WHERE id = $1",
      [issued.credential.id],
    );
    assert.equal(credentialRow.rows[0].token_hash, hashServiceToken(issued.token));
    assert.notEqual(credentialRow.rows[0].token_hash, issued.token);
    assert.equal(credentialRow.rows[0].status, "active");

    const listed = await request(`/api/staff/service-identities/${identity.id}`);
    assert.equal(listed.response.status, 200);
    assert.equal(listed.body.identity.credentials.length, 1);
    assert.equal("token" in listed.body.identity.credentials[0], false);
    assert.equal("tokenHash" in listed.body.identity.credentials[0], false);

    const authenticated = await runtime.services.serviceAuth.authenticateToken(issued.token);
    assert.equal(authenticated.principal.principalType, "service");
    assert.equal(authenticated.principal.serviceIdentityId, identity.id);
    assert.deepEqual(authenticated.principal.scopes, ["catalog.read"]);
    assert.doesNotMatch(JSON.stringify(authenticated), /tokenHash|token_prefix|ifix_agent_[A-Za-z0-9_-]{43}/);
    const used = await database.pool.query("SELECT last_used_at FROM service_credentials WHERE id = $1", [issued.credential.id]);
    assert.ok(used.rows[0].last_used_at);

    const validCapture = captureResponse();
    assert.equal(await requireServiceScope(serviceRequest(issued.token), validCapture.response, runtime, "catalog.read"), true);
    const deniedCapture = captureResponse();
    assert.equal(await requireAnyServiceScope(serviceRequest(issued.token), deniedCapture.response, runtime, ["booking.create", "repair_chat.write"]), false);
    assert.equal(deniedCapture.state.statusCode, 403);
    assert.equal(JSON.parse(deniedCapture.state.body).error.code, "service_scope_denied");
  });

  it("rotates immediately, revokes, disables, expires, and survives runtime restart", async () => {
    const identity = (await request("/api/staff/service-identities", {}, adminCookie)).body.items[0];
    const first = await createCredential(identity.id, new Date(Date.now() + 60 * 60 * 1000).toISOString());
    const rotated = await request(`/api/staff/service-identities/${identity.id}/credentials/${first.credential.id}/rotate`, {
      method: "POST",
      body: JSON.stringify({ expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() }),
    });
    assert.equal(rotated.response.status, 200);
    assert.match(rotated.body.token, /^ifix_agent_/);
    assert.equal((await runtime.services.serviceAuth.authenticateToken(first.token)), undefined);
    assert.ok(await runtime.services.serviceAuth.authenticateToken(rotated.body.token));
    const rotatedRow = await database.pool.query("SELECT status, rotated_from_credential_id FROM service_credentials WHERE id = $1", [rotated.body.credential.id]);
    assert.equal(rotatedRow.rows[0].status, "active");
    assert.equal(rotatedRow.rows[0].rotated_from_credential_id, first.credential.id);

    const revoked = await request(`/api/staff/service-identities/${identity.id}/credentials/${rotated.body.credential.id}/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason: "fixture rotation test" }),
    });
    assert.equal(revoked.response.status, 200);
    assert.equal(revoked.body.credential.status, "revoked");
    assert.equal(await runtime.services.serviceAuth.authenticateToken(rotated.body.token), undefined);

    const activeBeforeDisable = await createCredential(identity.id, new Date(Date.now() + 60 * 60 * 1000).toISOString());
    const disabled = await request(`/api/staff/service-identities/${identity.id}/disable`, { method: "POST" });
    assert.equal(disabled.response.status, 200);
    assert.equal(disabled.body.identity.isActive, false);
    assert.equal(await runtime.services.serviceAuth.authenticateToken(activeBeforeDisable.token), undefined);
    const enabled = await request(`/api/staff/service-identities/${identity.id}/enable`, { method: "POST" });
    assert.equal(enabled.response.status, 200);
    assert.equal(enabled.body.identity.isActive, true);

    const expiring = await createCredential(identity.id, new Date(Date.now() + 60 * 60 * 1000).toISOString());
    let clock = new Date();
    const controlledAuth = createPostgresServiceAuthService({ repository: runtime.repositories.serviceIdentityRepository, now: () => clock });
    const beforeExpiry = await controlledAuth.authenticateToken(expiring.token);
    assert.ok(beforeExpiry);
    clock = new Date(Date.now() + 2 * 60 * 60 * 1000);
    assert.equal(await controlledAuth.authenticateToken(expiring.token), undefined);
    assert.equal(await controlledAuth.cleanupExpired(), 1);
    const expired = await runtime.services.serviceAuth.getIdentity(identity.id);
    assert.ok(expired.credentials.some((credential) => credential.id === expiring.credential.id && credential.status === "expired"));

    await stop();
    await start();
    const restarted = await runtime.services.serviceAuth.getIdentity(identity.id);
    assert.ok(restarted);
    assert.ok(restarted.credentials.some((credential) => credential.id === expiring.credential.id));
  });

  it("keeps JSON mode fail-closed and exposes only controlled CLI commands", async () => {
    const jsonRuntime = (await import("../createRuntime.js")).createJsonRuntime();
    const capture = captureResponse();
    assert.equal(await requireServiceScope(serviceRequest(null), capture.response, jsonRuntime, "catalog.read"), false);
    assert.equal(capture.state.statusCode, 503);
    assert.equal(JSON.parse(capture.state.body).error.code, "service_authentication_unavailable");
    const cliSource = await readFile(new URL("../../scripts/service-identities/manage.js", import.meta.url), "utf8");
    assert.doesNotMatch(cliSource, /--token|token\s*:/i);
    assert.match(cliSource, /credential-create/);
    assert.match(cliSource, /credential-rotate/);
    assert.match(cliSource, /credential-revoke/);
  });
});
