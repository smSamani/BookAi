# Staff authentication and RBAC

P3-T01 implements individual staff authentication for the Core API. PostgreSQL is the only credential
and session store. Application startup never creates a staff account and no migration contains a
password or token.

## Passwords

Passwords use Node's built-in `crypto.scrypt` with random 16-byte salts and the following bounded
parameters: `N=16384`, `r=8`, `p=1`, and a 64-byte derived key. The stored representation is:

```text
scrypt$v1$N=16384,r=8,p=1$<base64url-salt>$<base64url-derived-key>
```

Passwords must contain at least 12 characters and no more than 1024 UTF-8 bytes. Verification parses the
algorithm, version, parameters, salt, and derived key, and compares derived keys with
`timingSafeEqual`. Invalid hashes fail closed. Passwords are never logged, returned, placed in CLI
arguments, or stored in JSON.

## Sessions and cookies

Login creates at least 32 cryptographically random token bytes. The opaque token is sent only in the
`ifixnow_staff_session` cookie; PostgreSQL stores only its SHA-256 token hash. Sessions have an eight-hour
absolute lifetime and a 30-minute inactivity timeout by default. Both values are bounded runtime settings:
`STAFF_SESSION_TTL_HOURS` and `STAFF_SESSION_IDLE_MINUTES`.

The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, and has an explicit `Max-Age`. It is `Secure` in
production-like environments. Logout, account disablement, inactivity expiry, and administrative
revocation invalidate sessions. Any future password-change flow must define whether it revokes existing
sessions before exposing that operation. `npm run staff:sessions:cleanup` safely removes only expired or
revoked rows.

State-changing staff requests perform an Origin check. Production deployments must set explicit
`ALLOWED_ORIGINS` and, when the staff UI is separate, `STAFF_APP_ORIGIN`; wildcard credentialed CORS is
not enabled. The raw API now applies the centralized proxy-aware HTTPS, header, body, and category rate
limit policy in [HTTP_SECURITY.md](HTTP_SECURITY.md). Distributed rate limiting and production proxy
provisioning remain operational work.

## Roles and permissions

Stable role IDs are:

| Role | Scope |
| --- | --- |
| `admin` | All currently implemented staff permissions and staff-user administration |
| `technician` | Staff booking list/detail, status updates, and staff Repair Chat |
| `support` | Booking lookup and staff Repair Chat; no settings or user administration |
| `ai_operations_viewer` | Read-only `ai_operations.read` reservation for future operations endpoints |
| `ai_operations_operator` | `ai_operations.read` and `ai_operations.operate`; no general administration |

Permissions are stable action identifiers in `server/security/permissions.js`. The Core API derives a
principal from the PostgreSQL session and checks permissions server-side. Frontend checks only hide or
show dashboard tabs and are not authority. No current AI Operations endpoint is invented by this task.

## Protected surface

`/api/technician/*` and `/api/admin/*` require the appropriate permission. Staff authentication endpoints
are `/api/staff/auth/login`, `/logout`, `/me`, and `/logout-all`; administration is under
`/api/staff/users` and `/api/staff/roles`. Public catalog, repair taxonomy, estimates, booking creation,
tracking, customer Repair Chat, and health endpoints remain public according to their existing contracts.

Unauthenticated requests return `401`; authenticated requests without a permission return `403`. Login
errors are generic for unknown identities and wrong passwords. A bounded per-account failure counter
temporarily locks an account after five failures for 15 minutes by default. This is intentionally
single-process/database-backed protection; distributed IP rate limiting is deferred.

Status, assignment, and settings writes use the authenticated principal as actor. Client-provided actor
fields are ignored. The final active admin cannot be disabled or lose the `admin` role.

## Bootstrap and JSON compatibility

Create the first account explicitly after migrations are current:

```bash
PERSISTENCE_DRIVER=postgres npm run staff:create -- \
  --email admin@example.test --display-name "Initial Admin" --role admin
```

The command prompts for the password without echo where possible. For a one-time non-interactive
operation, `STAFF_BOOTSTRAP_PASSWORD` may be supplied; it is removed from the process environment after
reading. Production-like environments additionally require `STAFF_BOOTSTRAP_CONFIRM=I_UNDERSTAND`.
No default account is seeded.

Explicit JSON runtime mode is customer/public compatibility mode only. Staff authentication and protected
staff routes return `staff_authentication_unavailable`; no JSON password/session store and no implicit
authentication bypass exist. Production-like runtime configuration already rejects JSON persistence.

Self-service password recovery, MFA/SSO, external identity providers, customer accounts, secret migration,
and production account provisioning remain outside P3-T01. P3-T02 implements the separate service identity
boundary documented in [SERVICE_IDENTITIES.md](SERVICE_IDENTITIES.md); service principals never reuse staff
cookies, roles, or staff IDs.

## Service identity administration

Service identity management is PostgreSQL-only and is protected by dedicated admin permissions:
`service_identity.list`, `service_identity.read`, `service_identity.create`, `service_identity.update`,
`service_identity.disable`, `service_identity.scopes.manage`, `service_credential.create`,
`service_credential.rotate`, and `service_credential.revoke`. No non-admin role receives these permissions
automatically.

P3-T02 stores only SHA-256 hashes and safe prefixes for opaque `ifix_agent_` credentials. Plaintext is
returned once at creation or immediate-revoke rotation and is absent from normal projections, logs, JSON
storage, and database rows. Credentials expire, can be revoked, and are invalidated when their identity is
disabled. The service middleware accepts only a single `Authorization: Bearer ...` header; query, body,
cookie, malformed, multiple, empty, and oversized credential forms fail closed. PostgreSQL records the
human staff actor for identity and credential administration, while current booking actor FKs remain staff
only because no Agent/internal business endpoint exists yet.

JSON compatibility mode returns `service_authentication_unavailable` for service middleware and has no
service-token store. Environment/platform secret injection is implemented at the runtime boundary;
production transfer and external rotation remain operator work documented in [SECRETS.md](SECRETS.md).
Future Agent endpoint integration remains separate work.

## Test procedure

Use an explicit safe `TEST_DATABASE_URL`; the test harness creates and removes a generated schema. Secret
configuration checks are in `server/tests/secrets.test.js`. Focused staff coverage is in
`server/tests/staff-auth.test.js`, and service identity coverage is in
`server/tests/service-identities.test.js`. Do not run authentication tests against production
`DATABASE_URL` or the runtime JSON files.
