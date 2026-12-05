# Scoped service identities

P3-T02 implements PostgreSQL-backed machine identities for future internal services. A service identity
is not a staff user, does not receive a staff session, and does not inherit a staff role. The current
repository has no Agent workflow or internal Agent endpoint; this task provides the authentication and
management boundary for a later typed Core API integration.

## Identity and credential model

The `service_identities`, `service_identity_scopes`, and `service_credentials` tables are created by
`0005_service_identities.sql`. Identity names are lowercase stable names. A new identity has no scopes
unless an administrator explicitly assigns them. The initial scope registry is:

```text
catalog.read
repair_issue.read
estimate.create
booking.create
booking.read
booking.status.read
repair_chat.read
repair_chat.write
```

Staff administration can create, update, disable, enable, scope, rotate, and revoke identities and
credentials. The management routes are:

```text
GET    /api/staff/service-identities
POST   /api/staff/service-identities
GET    /api/staff/service-identities/:id
PATCH  /api/staff/service-identities/:id
POST   /api/staff/service-identities/:id/disable
POST   /api/staff/service-identities/:id/enable
POST   /api/staff/service-identities/:id/scopes
DELETE /api/staff/service-identities/:id/scopes/:scopeId
POST   /api/staff/service-identities/:id/credentials
POST   /api/staff/service-identities/:id/credentials/:credentialId/rotate
POST   /api/staff/service-identities/:id/credentials/:credentialId/revoke
```

These routes use the PostgreSQL staff cookie and the new service-management permissions. They are not
service-authenticated routes. Frontend visibility is not an authority boundary.

## Token handling

Credentials are opaque `ifix_agent_` bearer tokens containing 32 cryptographically random bytes. Only a
lowercase SHA-256 digest and a non-secret display prefix are stored in PostgreSQL. The plaintext token is
returned exactly once by credential creation or rotation and is never returned by list/detail/revoke
responses. It must be injected into a future service process through the approved environment/platform
path; production transfer remains operator work documented in [SECRETS.md](SECRETS.md).

The Core API accepts service credentials only in one header form:

```text
Authorization: Bearer ifix_agent_<opaque-token>
```

Malformed, empty, multiple, oversized, query-string, and cookie credentials are rejected. Request bodies
are never a credential source. Error envelopes do not echo a token, hash, or credential value.

Credentials receive a bounded default lifetime of 90 days when no expiry is supplied, and explicit expiry
cannot exceed one year. Rotation creates a new credential and revokes the old one in one PostgreSQL
transaction; there is no overlap window in the current implementation. Revocation is idempotent. Disabling
an identity immediately revokes its active credentials. Expired rows remain auditable and are marked by
the cleanup command rather than deleted.

## Principal and authorization boundary

Successful authentication produces a separate principal shape:

```text
{
  principalType: "service",
  serviceIdentityId,
  credentialId,
  name,
  scopes
}
```

`requireServiceAuthentication`, `requireServiceScope`, and `requireAnyServiceScope` are server-side
middleware helpers. They are exported for later internal routes but are not attached to public catalog,
estimate, booking, tracking, or customer Repair Chat routes. No Agent endpoint is invented solely to
exercise this task. A future Agent must use typed authenticated Core API interfaces, must not read Core
API persistence directly, and must not receive staff permissions such as settings, staff administration,
repair-status mutation, technician assignment, or AI Operations administration.

Current business write schemas still attribute human staff actions through `staff_users` foreign keys.
P3-T02 does not overload those columns with service IDs and does not add a broad audit platform. Service
identity management records staff actor IDs for creation, update, scope assignment, disablement, credential
creation, rotation, and revocation. Attribution of future service business actions remains pending until
the corresponding internal API contracts exist.

## JSON compatibility

The JSON runtime has no service identity repository and fails closed with
`service_authentication_unavailable` for service-auth middleware. It does not create a token store, read
token material from JSON, or silently authenticate a machine request. PostgreSQL is required for service
identity management and authentication.

## Controlled CLI

The CLI never accepts a plaintext token argument and never creates a default identity:

```bash
PERSISTENCE_DRIVER=postgres npm run service-identity:create -- \
  --name agent-runtime --scope catalog.read --scope booking.create

PERSISTENCE_DRIVER=postgres npm run service-identity:credential:create -- \
  --identity-id <service-identity-uuid> --expires-at <iso-timestamp>

PERSISTENCE_DRIVER=postgres npm run service-identity:credential:rotate -- \
  --credential-id <credential-uuid> --expires-at <iso-timestamp>

PERSISTENCE_DRIVER=postgres npm run service-identity:credential:revoke -- \
  --credential-id <credential-uuid> --reason "incident response"

PERSISTENCE_DRIVER=postgres npm run service-identity:credentials:cleanup
```

Production-like CLI execution additionally requires `SERVICE_IDENTITY_CONFIRM=I_UNDERSTAND` and an
authenticated staff actor UUID supplied with `--actor-id` or `SERVICE_IDENTITY_ACTOR_ID`. Creation and
rotation print the plaintext token once to the operator's terminal; logs, database rows, and normal API
responses contain no plaintext token.

## Status

Service identity storage, scoped authentication, management routes, rotation/revocation/expiry lifecycle,
JSON fail-closed behavior, CLI safeguards, and focused PostgreSQL tests are **Implemented** and
**Verified** for this repository. Environment-based secret injection is implemented, while production
transfer, service endpoint integration, service-action audit records, distributed rate limiting, and the
Agent runtime remain separate tasks. HTTP-level service-auth failure and identity rate limits are
implemented in [HTTP_SECURITY.md](HTTP_SECURITY.md); shared/distributed enforcement remains pending. No
production identity or credential is created by the migration or tests.
