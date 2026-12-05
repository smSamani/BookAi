import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { after, before, describe, it } from "node:test";
import { createServer } from "../app.js";
import { createJsonRuntime } from "../createRuntime.js";
import { resolveHttpSecurityConfig, HttpSecurityConfigurationError } from "../config/httpSecurity.js";
import { getClientAddress, getRequestProtocol } from "../security/clientAddress.js";
import { InProcessRateLimiter } from "../security/rateLimiter.js";

const origin = "http://localhost:5173";

function testEnvironment(overrides = {}) {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "json",
    ALLOWED_ORIGINS: origin,
    STAFF_APP_ORIGIN: origin,
    ENFORCE_ORIGINLESS_STAFF_MUTATIONS: "true",
    RATE_LIMIT_ESTIMATE_MAX: "2",
    BOOKING_BODY_LIMIT_BYTES: "2048",
    ...overrides,
  };
}

async function startServer(env = testEnvironment()) {
  const runtime = createJsonRuntime({ env });
  const server = createServer({ runtime });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    runtime,
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

async function stopServer(server) {
  await new Promise((resolve) => server.close(resolve));
}

async function request(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  return {
    response,
    body: text ? JSON.parse(text) : {},
  };
}

async function rawRequest(baseUrl, path, options = {}) {
  const target = new URL(path, baseUrl);
  return new Promise((resolve, reject) => {
    const client = httpRequest({
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      method: options.method,
      headers: options.headers,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({
        response: {
          status: response.statusCode,
          headers: { get(name) { return response.headers[String(name).toLowerCase()] || null; } },
        },
        body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      }));
    });
    client.on("error", reject);
    client.end(options.body);
  });
}

describe("HTTP security configuration", () => {
  it("requires explicit non-wildcard production origins and safe transport settings", () => {
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { NODE_ENV: "production" }, productionLike: true }),
      HttpSecurityConfigurationError,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "*" }, productionLike: true }),
      /Wildcard|explicitly configured/,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "https://app.example.invalid/path" }, productionLike: true }),
      /path/i,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "https://user:pass@app.example.invalid" }, productionLike: true }),
      /credentials/i,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "ftp://app.example.invalid" }, productionLike: true }),
      /HTTP or HTTPS/i,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "https://app.example.invalid", TRUSTED_PROXY_HOPS: "6" }, productionLike: true }),
      /TRUSTED_PROXY_HOPS/,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "https://app.example.invalid", REQUIRE_HTTPS: "false" }, productionLike: true }),
      /REQUIRE_HTTPS/,
    );
    assert.throws(
      () => resolveHttpSecurityConfig({ env: { ALLOWED_ORIGINS: "https://app.example.invalid", ENABLE_HSTS: "true" }, productionLike: true }),
      /HSTS/,
    );
  });

  it("normalizes default ports and keeps production CSP free of wildcards and unsafe eval", () => {
    const config = resolveHttpSecurityConfig({
      env: {
        ALLOWED_ORIGINS: "https://app.example.invalid:443",
        STAFF_APP_ORIGIN: "https://app.example.invalid",
        TRUSTED_PROXY_HOPS: "1",
        ENABLE_HSTS: "true",
        HSTS_MAX_AGE: "3600",
      },
      productionLike: true,
    });
    assert.deepEqual(config.allowedOrigins, ["https://app.example.invalid"]);
    assert.equal(config.credentialedOrigins[0], "https://app.example.invalid");
    assert.doesNotMatch(config.contentSecurityPolicy, /\*/);
    assert.doesNotMatch(config.contentSecurityPolicy, /unsafe-eval/);
    assert.equal(config.requireHttps, true);
    assert.equal(config.enableHsts, true);
  });
});

describe("proxy and rate-limit primitives", () => {
  it("uses the socket address unless trusted proxy hops are explicitly configured", () => {
    const requestWithSpoofedHeaders = {
      headers: { "x-forwarded-for": "203.0.113.9", "x-forwarded-proto": "https" },
      socket: { remoteAddress: "192.0.2.10", encrypted: false },
    };
    assert.equal(getClientAddress(requestWithSpoofedHeaders, { trustedProxyHops: 0 }), "192.0.2.10");
    assert.equal(getRequestProtocol(requestWithSpoofedHeaders, { trustedProxyHops: 0 }), "http");
    assert.equal(getClientAddress(requestWithSpoofedHeaders, { trustedProxyHops: 1 }), "203.0.113.9");
    assert.equal(getRequestProtocol(requestWithSpoofedHeaders, { trustedProxyHops: 1 }), "https");
    assert.throws(
      () => getClientAddress({ ...requestWithSpoofedHeaders, headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.4" } }, { trustedProxyHops: 1 }),
      /chain|hop/i,
    );
  });

  it("has deterministic expiry, cleanup, eviction, and injected time", () => {
    let now = 1_000;
    const limiter = new InProcessRateLimiter({ clock: () => now, maxKeys: 2 });
    assert.equal(limiter.consume("a", { limit: 2, windowMs: 1_000 }).allowed, true);
    assert.equal(limiter.consume("a", { limit: 2, windowMs: 1_000 }).allowed, true);
    const blocked = limiter.consume("a", { limit: 2, windowMs: 1_000 });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 1);
    now += 1_000;
    assert.equal(limiter.consume("a", { limit: 2, windowMs: 1_000 }).allowed, true);
    limiter.consume("b", { limit: 1, windowMs: 10_000 });
    limiter.consume("c", { limit: 1, windowMs: 10_000 });
    assert.ok(limiter.size <= 2);
    now += 10_000;
    assert.equal(limiter.cleanup(), 0);
  });
});

describe("Core API HTTP security boundary", () => {
  let server;
  let runtime;
  let baseUrl;

  before(async () => {
    ({ server, runtime, baseUrl } = await startServer());
  });

  after(async () => {
    await stopServer(server);
    await runtime.close();
  });

  it("allows exact approved public origins without enabling credentials", async () => {
    const { response, body } = await request(baseUrl, "/api/devices?limit=1", { headers: { Origin: origin } });
    assert.equal(response.status, 200);
    assert.ok(body.items);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    assert.equal(response.headers.get("access-control-allow-credentials"), null);
    assert.equal(response.headers.get("vary"), "Origin");
  });

  it("rejects unapproved, suffix, credential-bearing, and malformed origins", async () => {
    for (const candidate of [
      "https://evil.example.invalid",
      "http://localhost:5173.evil.example.invalid",
      "http://user:pass@localhost:5173",
      "http://localhost:5173/path",
    ]) {
      const { response, body } = await request(baseUrl, "/api/devices", { headers: { Origin: candidate } });
      assert.equal(response.status, 403);
      assert.equal(body.error.code, "origin_not_allowed");
      assert.equal(response.headers.get("access-control-allow-origin"), null);
    }
  });

  it("accepts an origin-less public request without inventing CORS authority", async () => {
    const { response } = await request(baseUrl, "/api/health/live");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  });

  it("validates preflight methods and headers without running a business route", async () => {
    const approved = await request(baseUrl, "/api/staff/users", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Authorization",
      },
    });
    assert.equal(approved.response.status, 204);
    assert.equal(approved.response.headers.get("access-control-allow-origin"), origin);
    assert.equal(approved.response.headers.get("access-control-allow-credentials"), "true");
    assert.equal(approved.response.headers.get("access-control-max-age"), "600");
    assert.match(approved.response.headers.get("access-control-allow-methods") || "", /POST/);
    assert.match(approved.response.headers.get("access-control-allow-headers") || "", /Idempotency-Key/);

    const badMethod = await request(baseUrl, "/api/estimates", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "PUT" },
    });
    assert.equal(badMethod.response.status, 403);
    assert.equal(badMethod.body.error.code, "cors_preflight_rejected");

    const badHeader = await request(baseUrl, "/api/estimates", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "X-Not-Allowed" },
    });
    assert.equal(badHeader.response.status, 403);
    assert.equal(badHeader.body.error.code, "cors_preflight_rejected");
  });

  it("returns hardened headers on errors and controlled method failures", async () => {
    const method = await rawRequest(baseUrl, "/api/health/live", { method: "TRACE" });
    assert.equal(method.response.status, 405);
    assert.equal(method.body.error.code, "method_not_allowed");
    assert.equal(method.response.headers.get("allow"), "GET, OPTIONS");
    assert.equal(method.response.headers.get("x-frame-options"), "DENY");
    assert.match(method.response.headers.get("permissions-policy") || "", /microphone/);
    assert.match(method.response.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);

    const oversizedHeader = await request(baseUrl, "/api/health/live", { headers: { Authorization: `Bearer ${"x".repeat(2_000)}` } });
    assert.equal(oversizedHeader.response.status, 400);
    assert.equal(oversizedHeader.body.error.code, "request_header_invalid");
    assert.doesNotMatch(JSON.stringify(oversizedHeader.body), /Bearer|x{100}/);
  });

  it("rejects an oversized booking before JSON or persistence work", async () => {
    const { response, body } = await request(baseUrl, "/api/bookings", {
      method: "POST",
      headers: { "Idempotency-Key": "http-security-large-body" },
      body: JSON.stringify({ description: "x".repeat(10_000) }),
    });
    assert.equal(response.status, 413);
    assert.equal(body.error.code, "request_body_too_large");
    assert.doesNotMatch(JSON.stringify(body), /x{100}/);
  });

  it("enforces category-specific estimate limits while leaving health usable", async () => {
    const payload = { deviceId: "apple-iphone-15", issueIds: ["screen"], serviceMethod: "pickup" };
    assert.equal((await request(baseUrl, "/api/estimates", { method: "POST", body: JSON.stringify(payload) })).response.status, 200);
    assert.equal((await request(baseUrl, "/api/estimates", { method: "POST", body: JSON.stringify(payload) })).response.status, 200);
    const blocked = await request(baseUrl, "/api/estimates", { method: "POST", body: JSON.stringify(payload) });
    assert.equal(blocked.response.status, 429);
    assert.equal(blocked.body.error.code, "rate_limit_exceeded");
    assert.match(blocked.response.headers.get("retry-after") || "", /^\d+$/);
    const health = await request(baseUrl, "/api/health/live");
    assert.equal(health.response.status, 200);
  });
});

describe("proxy-aware HTTPS boundary", () => {
  let server;
  let runtime;
  let baseUrl;

  before(async () => {
    const httpSecurity = resolveHttpSecurityConfig({
      env: {
        NODE_ENV: "production",
        ALLOWED_ORIGINS: "https://app.example.invalid",
        TRUSTED_PROXY_HOPS: "1",
        ENABLE_HSTS: "true",
        HSTS_MAX_AGE: "3600",
      },
      productionLike: true,
    });
    runtime = {
      driver: "json",
      config: { productionLike: true, httpSecurity },
      services: {},
    };
    server = createServer({ runtime });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await stopServer(server);
  });

  it("rejects insecure production requests and accepts trusted proxy HTTPS with HSTS", async () => {
    const insecure = await request(baseUrl, "/api/health/live", { headers: { "X-Forwarded-For": "198.51.100.10" } });
    assert.equal(insecure.response.status, 426);
    assert.equal(insecure.body.error.code, "https_required");
    assert.equal(insecure.response.headers.get("strict-transport-security"), null);

    const secure = await request(baseUrl, "/api/health/live", {
      headers: {
        Origin: "https://app.example.invalid",
        "X-Forwarded-For": "198.51.100.10",
        "X-Forwarded-Proto": "https",
      },
    });
    assert.equal(secure.response.status, 200);
    assert.equal(secure.response.headers.get("strict-transport-security"), "max-age=3600");
  });

  it("requires an approved browser origin for production-like staff login", async () => {
    const response = await request(baseUrl, "/api/staff/auth/login", {
      method: "POST",
      headers: {
        "X-Forwarded-For": "198.51.100.10",
        "X-Forwarded-Proto": "https",
      },
      body: JSON.stringify({ email: "staff@example.test", password: "fictional-password" }),
    });
    assert.equal(response.response.status, 403);
    assert.equal(response.body.error.code, "csrf_origin_invalid");
  });
});
