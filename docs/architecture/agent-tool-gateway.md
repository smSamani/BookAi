# P5-T02 Agent Tool Gateway

Status: Implemented for the customer-safe gateway boundary. Production Agent routing, LLM tool
selection, and customer-facing responses remain disabled and are future work.

## Purpose and boundary

The gateway is the only approved bridge between future Agent code and the Core API:

```text
Agent-compatible typed invocation
  -> fixed Tool Gateway registry
  -> authenticated customer-safe Core API route
  -> existing domain service
  -> PostgreSQL-authoritative persistence where required
```

The Agent package does not import repositories, PostgreSQL clients, JSON storage, staff routes, or
provider integrations. It cannot calculate prices, generate booking references, infer service coverage,
or infer repair status. The Core API remains the business-data authority.

## Approved registry

The immutable registry contains exactly these tools:

| Tool | Operation | Scope | Confirmation | Retry policy |
| --- | --- | --- | --- | --- |
| `search_device` | Authoritative bounded catalog search | `catalog.read` | No | Bounded read retry |
| `list_issues` | Active customer-selectable issue list | `repair_issue.read` | No | Bounded read retry |
| `calculate_estimate` | Core API estimate calculation | `estimate.create` | No | Bounded read retry |
| `validate_service_area` | Core API eligibility validation | `catalog.read` | No | Bounded read retry |
| `create_booking` | Core API booking creation | `booking.create` | Yes | No blind retry |
| `get_public_status` | Customer-safe status projection | `booking.status.read` | No | Bounded read retry |

The existing service-scope registry has no separate service-area scope, so service-area validation is
deliberately covered by `catalog.read`. Adding a new scope is deferred and is not required by P5-T02.
There is no generic HTTP method, arbitrary URL, database, staff, technician, WhatsApp, Telegram, file,
or shell tool.

## Core API routes

The Core API exposes a fixed internal route family under `/api/internal/agent-tools/`. Every route is
`POST`, requires PostgreSQL-backed service authentication, validates one strict request schema, and checks
one registry scope before invoking an existing domain service. Unknown paths are not dispatched.

The server-side boundary returns only the tool-specific typed data. The Agent gateway wraps that data in a
strict result envelope with `ok`, tool name, data or a stable safe error, policy codes, and request ID.
Raw exceptions, stack traces, SQL, URLs, tokens, provider payloads, staff fields, and unrelated customer
records are excluded.

## Trusted invocation context

`AgentToolContext` is constructed by gateway code and contains only opaque internal UUIDs for invocation,
conversation, optional normalized turn, service identity, and request correlation, plus a bounded locale
and trusted confirmation marker. Customer/model input cannot set a role, scope, service identity, token,
database URL, Redis URL, provider identity, phone number, or channel payload in this context.

The gateway overwrites any caller-supplied service identity with the configured identity and rejects a
mismatched identity. The service token is non-enumerable runtime configuration and is injected only into
the fixed Core API client.

## Tool behavior

`search_device` delegates bounded query, brand, and category filtering to the backend catalog service and
returns deterministic public identifiers and display names. `list_issues` resolves the device category
through the catalog and returns only active customer-selectable issues. Neither tool exposes staff notes,
pricing internals, or issue configuration metadata.

`calculate_estimate` resolves the device and issue selection and delegates all price, currency, warning,
assumption, validity, and version behavior to the existing estimate service. `validate_service_area`
delegates location validation and returns only eligibility, service mode, a stable reason code, and an
optional customer-safe area label.

`create_booking` accepts only a catalog device ID, canonical issue IDs, customer contact fields, service
method, bounded scheduling/intake fields, and optional opaque photo IDs. It requires a trusted confirmation
marker and a stable idempotency key. The Core API creates the booking, generates the reference, persists
the authoritative estimate, and owns replay/conflict behavior. The gateway never writes PostgreSQL or
generates a reference. The returned projection contains only booking ID, reference, status, safe estimate
summary, and creation time.

`get_public_status` uses the existing Core API lookup and returns a uniform customer-safe projection. It
does not return contact data, address, messages, staff notes, technician detail, or status history.

## Timeout, retry, and error policy

The client uses a validated fixed base URL, fixed routes and methods, disabled redirects, bounded request
and response bodies, abortable timeouts, and dependency-injected `fetch` for tests. Read-only tools may
retry only bounded network, timeout, selected 5xx, or rate-limit failures. Validation, authorization,
not-found, business-conflict, and malformed-response failures are not retried. Booking creation makes one
provider operation per invocation and does not blind-retry an uncertain response; a future caller must
reuse the same idempotency key to resolve it through Core API authority.

Errors are mapped to stable codes such as `TOOL_INPUT_INVALID`, `TOOL_TIMEOUT`,
`TOOL_CORE_API_RESPONSE_INVALID`, `DEVICE_NOT_FOUND`, `ISSUE_DEVICE_MISMATCH`,
`BOOKING_CONFIRMATION_REQUIRED`, and `IDEMPOTENCY_KEY_CONFLICT`. The gateway returns retryability and an
optional safe message key, never raw provider or persistence details.

## Audit and redaction

Structured invocation logging records only internal invocation/conversation/turn identifiers, tool name,
service identity, request ID, status, duration, retry count, idempotency outcome, and safe error code.
It does not record request bodies, customer text, phone, address, postcode, tracking or booking references,
tokens, authorization headers, database URLs, full responses, or stack traces.

## LangGraph boundary

The registry, schemas, context, client, and gateway are independently testable and compatible with a
future typed graph adapter. P5-T02 does not modify the deterministic P5-T01 graph, bind tools to an LLM,
select tools automatically, register production graph nodes, consume ready batches, send channel messages,
or generate customer responses. P5-T03 remains the next task.

## Configuration and deployment

`AGENT_TOOL_GATEWAY_ENABLED` defaults to `false`. When enabled, `CORE_API_BASE_URL`, a UUID
`AGENT_SERVICE_IDENTITY_ID`, and an injected `AGENT_SERVICE_TOKEN` are required. Timeouts, body limits,
and read retry counts are bounded. HTTPS is required outside controlled localhost development/test.
Tokens are not included in `.env.example`, logs, health output, graph state, queue payloads, or source.

## Verification

The focused gateway unit suite passed 9/9 tests. The isolated PostgreSQL Core API suite passed 5/5 tests
and covers all six tools, service identity scopes, authoritative estimates and service-area behavior,
exactly-once booking creation under duplicate invocation, conflicting idempotency payloads, safe public
status, staff-route denial, JSON fail-closed behavior, and absence of messaging side effects. The complete
Agent regression passed 25/25 tests. The serial server regression passed 310/312 tests with zero failures;
the two remaining skips are pre-existing, explicitly named-container outage checks for P4-T06 and P4-T08,
and their focused Redis suites passed when the disposable container name was supplied. Build, lint, secret
audit, dependency audit, `npm ls`, and OKF validation passed. No migration or dependency was required for
this boundary.
