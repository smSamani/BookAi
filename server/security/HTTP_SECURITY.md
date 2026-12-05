# HTTP Security

Status: Implemented in the Core API; production deployment verification remains pending.

The Core API uses the raw `node:http` server in [`server/app.js`](../app.js). HTTP security is applied
before business routing and is configured by [`server/config/httpSecurity.js`](../config/httpSecurity.js).
The implementation is intentionally dependency-free and uses one bounded in-process limiter per server
process. It does not provide distributed protection.

## Threats addressed

The boundary protects against permissive browser-origin reflection, credentialed wildcard CORS, browser
CSRF through staff cookies, spoofed forwarding headers, accidental production HTTP, unbounded JSON/header
memory use, unsupported methods, oversized auth material, and repeated abuse of expensive or privileged
endpoints. It does not replace a production reverse proxy, TLS certificate, WAF/CDN, network firewall,
or security monitoring.

## Origin allow-list

`ALLOWED_ORIGINS` is a comma-separated list of exact HTTP/HTTPS origins. Each value is normalized to its
scheme, hostname, and effective port. Paths, queries, fragments, credentials, wildcard hosts, and
unsupported schemes are rejected. Production-like environments must provide this list explicitly.

`PUBLIC_APP_ORIGIN` and `STAFF_APP_ORIGIN` are convenient explicit values for environment files;
`STAFF_APP_ORIGIN`, when set, must already be present in `ALLOWED_ORIGINS`. `CORS_ORIGIN` remains a
legacy alias for local/test compatibility and must not be used as a production wildcard.

Responses emit `Access-Control-Allow-Origin` only for an approved exact origin. Responses that vary by a
browser origin include `Vary: Origin`. An unapproved origin receives a standard `origin_not_allowed`
error and is never reflected.

Public safe requests without `Origin` remain usable for same-origin navigation, command-line clients, and
health checks. In production-like environments, staff login and cookie-authenticated staff mutations require
an approved origin; the development/test compatibility profile can permit direct local test clients. A bearer
service request is independent of browser ambient-cookie authority and may be used without an origin; it
still requires service authentication and scope enforcement.

## Browser credentials and preflight

Credentialed CORS is limited to approved staff/admin/technician paths and approved credentialed origins.
Public catalog, estimate, tracking, booking, and chat calls do not ask the browser to send staff cookies.
The frontend client uses `credentials: include` only for staff routes and `credentials: omit` for public
routes. `SameSite`, `Secure`, and `HttpOnly` staff cookie attributes remain owned by P3-T01.

`OPTIONS` is handled before routing. The request origin, requested method, and requested headers are
validated against explicit lists:

- Methods: `GET`, `HEAD`, `POST`, `PATCH`, `DELETE`.
- Headers: `Content-Type`, `Authorization`, `Idempotency-Key`, `X-Request-ID`, `X-CSRF-Token`.
- Preflight cache: bounded by `CORS_PREFLIGHT_MAX_AGE_SECONDS`, default `600` seconds.

Preflight never authenticates a normal session or executes a business route. Unsupported methods, headers,
or origins receive `cors_preflight_rejected`.

## CSRF integration

Staff cookie state changes retain the current-origin check. A production-like cookie-authenticated
mutation with no `Origin` is rejected; the development/test compatibility profile may allow direct local
test clients when `ENFORCE_ORIGINLESS_STAFF_MUTATIONS` is not enabled. `Referer` is parsed and conflicting
`Origin`/`Referer` values are rejected, but Referer-only CSRF fallback is disabled by default. `Host` is
never treated as CSRF proof. Bearer service calls do not need a browser CSRF token.

## Trusted proxies and client address

Forwarding headers are ignored when `TRUSTED_PROXY_HOPS=0`, which is the default. The direct socket address
is used for client identity and rate limiting. When a controlled reverse proxy is present, configure a
fixed hop count from `0` through `5`. The application then requires bounded `X-Forwarded-For` and
`X-Forwarded-Proto` chains matching that count and rejects contradictory `Forwarded` values. Provider
CIDRs and proxy topology are deliberately not embedded in application configuration.

The normalized client address is used only internally. Rate-limit keys hash the address and other bounded
parts, so tokens, cookies, email addresses, phone numbers, and other customer PII never appear in keys or
API responses. Security errors do not expose proxy chains or client addresses.

## HTTPS and HSTS

Production-like environments require `REQUIRE_HTTPS=true`. With no trusted proxy, the application only
accepts a directly encrypted request. With a trusted proxy, HTTPS is inferred only from the validated
forwarded protocol chain. Insecure API requests receive `426` with `https_required`; unsafe mutations are
not silently replayed through an automatic redirect. Local development may use loopback HTTP explicitly.

HSTS is opt-in through `ENABLE_HSTS=true` and is accepted only for production-like HTTPS configuration
with a trusted TLS proxy. `HSTS_MAX_AGE` defaults to one year and is bounded. `includeSubDomains` is
opt-in. HSTS preload is intentionally rejected until a separate deployment decision exists. The Node
process does not terminate TLS or provision certificates; the real proxy and certificate remain
operational deployment work.

## Security headers

The central response policy applies to success, error, health, readiness, and preflight responses:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` allowing only same-origin microphone/geolocation use required by the current UI
- `Content-Security-Policy` with `frame-ancestors 'none'`, `object-src 'none'`, and `base-uri 'self'`
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` in production-like mode
- `Strict-Transport-Security` only on a validated HTTPS request when HSTS is explicitly enabled

Sensitive staff, admin, service-identity, one-time credential, and error responses use `Cache-Control:
no-store` and `Pragma: no-cache`. Public catalog responses are not globally forced to `no-store`.
Framework/server identifiers are not added to responses.

## Content Security Policy

The production policy is grounded in the current frontend: same-origin application assets, Google Maps
script/connect/image sources, Google Fonts stylesheet/font sources, data/blob images used by the UI, and
same-origin workers. It contains no wildcard source and no `unsafe-eval`. `unsafe-inline` is retained only
for styles/style attributes because the current Vite/Tailwind output, Google Fonts import, map rendering,
and React inline style attributes are not nonce/hash wired yet. This is a documented limitation, not a
claim of nonce-level CSP. Development has separate loopback/Vite websocket allowances and is not a
production policy.

## Request and header limits

Declared `Content-Length` is checked before route work, and streamed bodies are bounded while reading.
Oversized bodies return `413 request_body_too_large` without echoing content. Default category limits are:

| Category | Limit |
| --- | ---: |
| General JSON | 1 MiB |
| Staff login | 32 KiB |
| Booking creation | 256 KiB |
| Estimate/service-area | 64 KiB |
| Repair Chat | 64 KiB |
| Staff/admin settings | 128 KiB |
| Voice summary | 15 MiB |
| WhatsApp webhook | 256 KiB |
| Telegram admin webhook | 256 KiB |

Origin, Authorization, Idempotency-Key, X-Request-ID, Cookie, Host, Referer, forwarding, WhatsApp HMAC, and
Telegram secret-token headers have individual bounded sizes. Request IDs must match a safe identifier
grammar. Bearer tokens and cookies are rejected before authentication lookup when they exceed their limits.

## Single-process rate limiting

`server/security/rateLimiter.js` provides a passive-expiry `Map` with an injected clock, opportunistic
cleanup, deterministic oldest-entry eviction, and a configured maximum key count. It has no interval that
keeps tests or a process alive. The default mode is `enforce`; production-like mode cannot disable critical
limits. Test callers can inject an isolated limiter and clock without sleeping.

Default production categories are:

| Category | Default |
| --- | --- |
| Staff login | 10 / 15 minutes |
| Service auth failures | 20 / 5 minutes |
| Staff administration | 60 / minute |
| Service identity calls | 120 / minute |
| Booking creation | 15 / 10 minutes |
| Estimates | 45 / minute |
| Repair Chat writes | 30 / minute |
| Voice/provider operations | 10 / 10 minutes |
| WhatsApp webhook | 300 / minute |
| Telegram admin webhook | 300 / minute |

Health and readiness routes do not consume a disruptive category limit. A rejected request receives HTTP
`429`, the standard error envelope with `rate_limit_exceeded`, and a bounded `Retry-After` value. Exact
counters, keys, addresses, credentials, and account-existence details are not returned. Login limiting
coexists with the existing account lock behavior.

This is single-process protection only. It is not a distributed limit and does not claim protection across
multiple API instances. Redis/BullMQ, shared counters, WAF/CDN controls, and queue-aware abuse handling
remain future infrastructure work.

## Error and logging behavior

HTTP boundary failures use the shared error envelope. Stable codes include `origin_not_allowed`,
`cors_preflight_rejected`, `csrf_origin_invalid`, `https_required`, `host_not_allowed`,
`request_header_invalid`, `request_body_too_large`, `rate_limit_exceeded`, `method_not_allowed`, and the
WhatsApp ingress codes `webhook_authentication_failed`, `webhook_payload_invalid`, and
`whatsapp_ingress_unavailable`, plus the Telegram admin Webhook code `webhook_secret_invalid`. Responses
contain no stack traces, secrets, body content, proxy topology, rate-limit keys, tokens, cookies, Telegram
IDs, or customer PII. Existing redaction remains authoritative for errors and diagnostics.

The application does not log full security headers, request bodies, Authorization headers, cookies, tokens,
or forwarding chains. Safe category-level event logging and external monitoring remain deployment work.

## Development and production configuration

Local examples use `http://localhost:5173` and `http://127.0.0.1:5173` explicitly. Production examples use
fictional `https://app.example.invalid`-style origins only. A real production domain, certificate, proxy
CIDR, or deployment topology must be supplied by operations at deployment time, not committed here.

Before production exposure, operations must verify:

1. The proxy overwrites or safely constructs forwarding headers and uses the configured fixed hop count.
2. TLS covers every public customer and staff route.
3. The approved origin list matches the deployed frontend and staff UI exactly.
4. HSTS is enabled only after certificate, subdomain, and rollback readiness are confirmed.
5. Proxy limits, timeouts, body limits, WAF/CDN controls, and monitoring are compatible with these API limits.
6. Staging smoke tests exercise HTTPS, CORS, cookies, preflight, rate limits, and error headers.
7. WAHA ingress is registered only with the private route, a strong injected HMAC secret, bounded upstream
   request limits, and a PostgreSQL runtime; the route must not be exposed as a browser-facing CORS API.

## Testing

`server/tests/http-security.test.js` covers configuration rejection, exact origins, suffix/credential
attacks, preflight, security headers, proxy trust, HTTPS/HSTS, body limits, method handling, limiter expiry,
memory bounds, and deterministic 429 behavior. Existing authentication, service-identity, secret, database,
and API suites remain the regression authority. PostgreSQL test execution still requires an explicit safe
`TEST_DATABASE_URL`.

## Deferred controls

The following remain outside this task: production proxy provisioning, TLS certificate management, WAF/CDN
configuration, distributed rate limiting, security event monitoring, penetration testing, CSP nonce/hash
adoption, and CI security-policy enforcement.
