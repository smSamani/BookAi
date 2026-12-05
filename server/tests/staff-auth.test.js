import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { createRuntime } from "../createRuntime.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { hashPassword, parsePasswordHash, verifyPassword } from "../security/passwords.js";
import { clearStaffSessionCookie, serializeStaffSessionCookie } from "../security/cookies.js";
import { assertRuntimeStorageUnchanged, snapshotRuntimeStorage } from "../db/testStorage.js";

const availability = await probeTestDatabase();

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
  };
}

describe("staff authentication and RBAC", { skip: availability.available ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let runtime;
  let server;
  let baseUrl;
  let storageBefore;
  let admin;
  let adminCookie;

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
    return {
      ...result,
      cookie: (result.response.headers.get("set-cookie") || "").split(";", 1)[0],
    };
  }

  before(async () => {
    storageBefore = await snapshotRuntimeStorage();
    database = await createIsolatedTestDatabase({ env: environment() });
    runtime = await createRuntime({ env: environment(), pool: database.pool, ownPool: false });
    admin = await runtime.services.staffAuth.createUser({
      email: "admin@example.test",
      displayName: "Fixture Admin",
      password: "Fixture Admin Password 2026!",
      roleIds: ["admin"],
    });
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const loggedIn = await login(admin.email, "Fixture Admin Password 2026!");
    assert.equal(loggedIn.response.status, 200);
    adminCookie = loggedIn.cookie;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (runtime) await runtime.close();
    if (database) await database.cleanup();
    assertRuntimeStorageUnchanged(storageBefore, await snapshotRuntimeStorage());
  });

  it("uses salted scrypt hashes with bounded input and constant-time verification", async () => {
    const first = await hashPassword("Fixture Password 2026!");
    const second = await hashPassword("Fixture Password 2026!");
    assert.notEqual(first, "Fixture Password 2026!");
    assert.notEqual(first, second);
    assert.equal(await verifyPassword("Fixture Password 2026!", first), true);
    assert.equal(await verifyPassword("Wrong Password 2026!", first), false);
    assert.ok(parsePasswordHash(first));
    assert.equal(parsePasswordHash("sha256$plain"), undefined);
    await assert.rejects(hashPassword("short"), /at least/);
    await assert.rejects(hashPassword("x".repeat(1_025)), /too long/);
  });

  it("creates cookie-backed sessions without returning tokens", async () => {
    const loggedIn = await login(admin.email.toUpperCase(), "Fixture Admin Password 2026!");
    assert.equal(loggedIn.response.status, 200);
    assert.match(loggedIn.cookie, /^ifixnow_staff_session=/);
    assert.match(loggedIn.response.headers.get("set-cookie") || "", /HttpOnly/);
    assert.match(loggedIn.response.headers.get("set-cookie") || "", /SameSite=Lax/);
    assert.doesNotMatch(JSON.stringify(loggedIn.body), /token|password|hash/i);
    const me = await request("/api/staff/auth/me", {}, loggedIn.cookie);
    assert.equal(me.response.status, 200);
    assert.equal(me.body.staff.email, admin.email);
    assert.deepEqual(me.body.staff.roles, ["admin"]);
    assert.equal("passwordHash" in me.body.staff, false);
  });

  it("uses generic invalid-login errors and temporary account locks", async () => {
    const unknown = await login("unknown@example.test", "Wrong Password 2026!");
    const abuseUser = await runtime.services.staffAuth.createUser({
      email: "abuse@example.test",
      displayName: "Fixture Abuse Target",
      password: "Fixture Abuse Password 2026!",
      roleIds: ["technician"],
    });
    const wrong = await login(abuseUser.email, "Wrong Password 2026!");
    assert.equal(unknown.response.status, 401);
    assert.equal(wrong.response.status, 401);
    assert.equal(unknown.body.error.code, "invalid_credentials");
    assert.equal(wrong.body.error.code, "invalid_credentials");
    for (let index = 0; index < 4; index += 1) await login(abuseUser.email, `Wrong Password ${index} 2026!`);
    const locked = await login(abuseUser.email, "Fixture Abuse Password 2026!");
    assert.equal(locked.response.status, 423);
    assert.equal(locked.body.error.code, "account_temporarily_locked");
  });

  it("requires authentication and returns 403 for authenticated users without permission", async () => {
    const missing = await request("/api/technician/bookings", {}, "");
    assert.equal(missing.response.status, 401);
    assert.equal(missing.body.error.code, "authentication_required");

    const technician = await runtime.services.staffAuth.createUser({
      email: "technician@example.test",
      displayName: "Fixture Technician",
      password: "Fixture Technician Password 2026!",
      roleIds: ["technician"],
    });
    const loggedIn = await login(technician.email, "Fixture Technician Password 2026!");
    const users = await request("/api/staff/users", {}, loggedIn.cookie);
    assert.equal(users.response.status, 403);
    assert.equal(users.body.error.code, "permission_denied");
  });

  it("enforces the role matrix for support and AI operations roles", async () => {
    const support = await runtime.services.staffAuth.createUser({
      email: "support@example.test",
      displayName: "Fixture Support",
      password: "Fixture Support Password 2026!",
      roleIds: ["support"],
    });
    const viewer = await runtime.services.staffAuth.createUser({
      email: "viewer@example.test",
      displayName: "Fixture AI Viewer",
      password: "Fixture Viewer Password 2026!",
      roleIds: ["ai_operations_viewer"],
    });
    const supportCookie = (await login(support.email, "Fixture Support Password 2026!")).cookie;
    const viewerCookie = (await login(viewer.email, "Fixture Viewer Password 2026!")).cookie;
    assert.equal((await request("/api/technician/bookings", {}, supportCookie)).response.status, 200);
    assert.equal((await request("/api/admin/settings", {}, supportCookie)).response.status, 403);
    assert.equal((await request("/api/admin/settings", {}, viewerCookie)).response.status, 403);
  });

  it("allows admin user administration and protects the final active admin", async () => {
    const created = await request("/api/staff/users", {
      method: "POST",
      body: JSON.stringify({
        email: "new-tech@example.test",
        displayName: "New Technician",
        password: "New Technician Password 2026!",
        roleIds: ["technician"],
      }),
    });
    assert.equal(created.response.status, 201);
    assert.equal("passwordHash" in created.body.user, false);
    const duplicate = await request("/api/staff/users", {
      method: "POST",
      body: JSON.stringify({
        email: "NEW-TECH@example.test",
        displayName: "Duplicate",
        password: "Another Password 2026!",
        roleIds: ["technician"],
      }),
    });
    assert.equal(duplicate.response.status, 409);

    const disabled = await request(`/api/staff/users/${created.body.user.id}/disable`, { method: "POST" });
    assert.equal(disabled.response.status, 200);
    const disabledLogin = await login("new-tech@example.test", "New Technician Password 2026!");
    assert.equal(disabledLogin.response.status, 401);

    const finalAdmin = await request(`/api/staff/users/${admin.id}/disable`, { method: "POST" });
    assert.equal(finalAdmin.response.status, 409);
    assert.equal(finalAdmin.body.error.code, "final_admin_protection");
    const role = await request(`/api/staff/users/${admin.id}/roles/admin`, { method: "DELETE" });
    assert.equal(role.response.status, 409);
    assert.equal(role.body.error.code, "final_admin_protection");
  });

  it("attributes status and settings writes to the authenticated principal", async () => {
    const created = await request("/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "staff-auth-attribution-001" },
      body: JSON.stringify({
        customer: { name: "Fixture Customer", phone: "fixture-auth-phone", email: "auth@example.test" },
        deviceId: "apple-iphone-15",
        issueIds: ["screen"],
        serviceMethod: "pickup",
        postcode: "34000",
      }),
    }, "");
    assert.equal(created.response.status, 201);
    const status = await request(`/api/technician/bookings/${created.body.booking.reference}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "diagnosing", actor: "forged-client-actor" }),
    });
    assert.equal(status.response.status, 200);
    const history = await database.pool.query("SELECT changed_by_staff_user_id, source FROM booking_status_history WHERE booking_id = $1 ORDER BY changed_at DESC LIMIT 1", [created.body.booking.id]);
    assert.equal(history.rows[0].changed_by_staff_user_id, admin.id);
    assert.equal(history.rows[0].source, "admin");
    await request("/api/admin/settings/coverage", {
      method: "PATCH",
      body: JSON.stringify({ areas: [] }),
    });
    const setting = await database.pool.query("SELECT updated_by_staff_user_id FROM admin_settings WHERE setting_key = 'coverage.areas'", []);
    assert.equal(setting.rows[0].updated_by_staff_user_id, admin.id);
  });

  it("revokes logout sessions and keeps JSON mode fail-closed", async () => {
    const loggedIn = await login(admin.email, "Fixture Admin Password 2026!");
    const loggedOut = await request("/api/staff/auth/logout", { method: "POST" }, loggedIn.cookie);
    assert.equal(loggedOut.response.status, 200);
    assert.match(loggedOut.response.headers.get("set-cookie") || "", /Max-Age=0/);
    const rejected = await request("/api/staff/auth/me", {}, loggedIn.cookie);
    assert.equal(rejected.response.status, 401);
    assert.match(serializeStaffSessionCookie("fixture", { productionLike: true }), /Secure/);
    assert.match(clearStaffSessionCookie({ productionLike: true }), /HttpOnly/);

    const jsonServer = createServer();
    await new Promise((resolve) => jsonServer.listen(0, "127.0.0.1", resolve));
    try {
      const jsonResponse = await fetch(`http://127.0.0.1:${jsonServer.address().port}/api/technician/bookings`);
      const jsonBody = await jsonResponse.json();
      assert.equal(jsonResponse.status, 503);
      assert.equal(jsonBody.error.code, "staff_authentication_unavailable");
    } finally {
      await new Promise((resolve) => jsonServer.close(resolve));
    }
  });
});
