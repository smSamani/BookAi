# CONTRACT-005: Error Envelope

- Status: Accepted conceptual contract
- Implementation: Pending
- Date: 2026-08-02
- Owners: Core API and shared platform boundary
- Consumers: Frontend, Agent tools, channel adapters, staff UI, AI Operations, tests
- Related ADRs:
  - [ADR-002: Core API source of truth](../decisions/ADR-002-core-api-source-of-truth.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-008: LangSmith privacy and redaction](../decisions/ADR-008-langsmith-privacy-redaction.md)
  - [ADR-009: Staff auth and service identities](../decisions/ADR-009-staff-auth-service-identities.md)
- Related requirements: Master Plan R-01, R-06, R-08, R-11, R-12, R-15, R-18, R-20, R-21, R-23, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; API hardening

## Purpose

Define a stable machine-readable error shape for APIs, Agent tools, adapters, and operations surfaces.
Runtime implementation is pending; the current backend still uses ad hoc error JSON.

## Ownership and authority

The Core API and shared platform boundary own this contract. Endpoint handlers, tool gateways, and
workers map internal failures into this envelope before returning them to clients or Agent policy code.

## Trust boundary

Internal exceptions, SQL errors, connector payloads, provider errors, stack traces, auth details, and raw
dependency bodies are untrusted for customer/staff display. Only allow-listed fields enter the envelope.

## Contract shape

```ts
interface ErrorEnvelopeV1 {
  version: 1;
  error: {
    code: string;
    category:
      | "validation"
      | "authentication"
      | "authorization"
      | "not_found"
      | "conflict"
      | "rate_limit"
      | "dependency"
      | "temporary_unavailable"
      | "unsupported"
      | "internal";
    message: string;
    messageKey?: string;
    retryable: boolean;
    fieldErrors?: Array<{
      field: string;
      code: string;
      message: string;
    }>;
    details?: Record<string, unknown>;
  };
  requestId: string;
  timestamp: string;
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `error.code` | Required | Server-defined trusted | public/customer-safe | Stable machine-readable code. |
| `error.category` | Required | Server-defined trusted | public/customer-safe | Broad class for policy handling. |
| `error.message` | Required | Server-generated safe text | customer-safe | Human text may change/localize. |
| `error.messageKey` | Optional | Server-defined trusted | public | Preferred localization key. |
| `error.retryable` | Required | Server-defined trusted | public | Not inferred only from HTTP status. |
| `fieldErrors` | Optional | Server-defined trusted | customer-safe | Stable field paths and codes. |
| `details` | Optional | Allow-listed server metadata | internal/customer-safe | Public detail must be minimized. |
| `requestId` | Required | Server-generated trusted | internal | Correlation ID safe to share with support. |
| `timestamp` | Required | Server-generated trusted | public | ISO 8601 UTC timestamp. |

## Required validation

- Use stable codes such as `VALIDATION_FAILED`, `AUTHENTICATION_REQUIRED`, `FORBIDDEN`,
  `RESOURCE_NOT_FOUND`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`, `DEPENDENCY_UNAVAILABLE`,
  `UNCERTAIN_WRITE_OUTCOME`, `UNSUPPORTED_CONTENT_TYPE`, and `INTERNAL_ERROR`.
- Prohibit stack traces, SQL errors, raw connector payloads, provider API bodies, credentials, and
  unrestricted details.
- Field validation errors must use stable paths and codes.
- Unknown internal exceptions map to a generic internal error.

## Lifecycle and state rules

Errors are generated at the boundary where a request, tool call, worker job, or adapter action fails.
HTTP status mapping may accompany the envelope but does not replace `error.code`, `category`, or
`retryable`.

## Privacy and data classification

Public/customer Agent errors are `customer-safe`. Staff endpoints may expose more detail only when
authorized and still sanitized. Protected logs may retain diagnostic context separately, subject to
redaction and access rules.

## Idempotency and correlation

Every envelope includes `requestId`. Idempotency conflicts and uncertain write outcomes must use
distinct stable codes so callers can reconcile rather than duplicate side effects.

## Compatibility and versioning

This contract is `version: 1`. Adding new codes is compatible with consumer review. Changing existing
code meanings, removing `requestId`, or exposing internal details is breaking.

## Invalid examples

- `message` contains a raw SQL exception.
- `details` includes an authorization header or provider API response body.
- `RESOURCE_NOT_FOUND` reveals another customer's booking details.
- A dependency error causes the Agent to invent a booking status.

## Valid example

```json
{
  "version": 1,
  "error": {
    "code": "VALIDATION_FAILED",
    "category": "validation",
    "message": "Some fields need attention.",
    "messageKey": "error.validation_failed",
    "retryable": false,
    "fieldErrors": [
      {
        "field": "customer.phone",
        "code": "PHONE_REQUIRED",
        "message": "Phone number is required."
      }
    ]
  },
  "requestId": "req_01K0EXAMPLE0004",
  "timestamp": "2026-08-02T00:30:00Z"
}
```

## Failure behavior

Authentication failures must not reveal secret-validation detail. Dependency failures must not cause
invented business data. The Agent must map errors to approved customer-safe responses and avoid exposing
internal diagnostics.

## Deferred decisions

- Exact code registry.
- HTTP status mapping table.
- Localization keys and copy.
- Staff diagnostic detail levels.
- Rate-limit retry metadata.
- Protected logging schema.
- Error monitoring integration.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- API error hardening.
- Tool Gateway result mapping.
- Redaction and logging tests.
- Agent customer-safe error response policy.

## Evidence

- [P0-T01 audit](../current-system-baseline-audit.md) records the current ad hoc backend error envelope.
- [ADR-008](../decisions/ADR-008-langsmith-privacy-redaction.md) prohibits raw PII/secrets in exported
  observability.
- [ADR-009](../decisions/ADR-009-staff-auth-service-identities.md) requires safer auth and service
  identity boundaries.
