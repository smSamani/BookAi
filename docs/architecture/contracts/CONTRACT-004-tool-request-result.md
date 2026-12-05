# CONTRACT-004: Tool Request and Result

- Status: Accepted conceptual contract
- Implementation: Pending
- Date: 2026-08-02
- Owners: Typed Tool Gateway
- Consumers: Agent runtime, Core API, service identity auth, LangGraph nodes, AI Operations
- Related ADRs:
  - [ADR-002: Core API source of truth](../decisions/ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent runtime boundary](../decisions/ADR-003-agent-runtime-boundary.md)
  - [ADR-007: Explicit LangGraph StateGraph](../decisions/ADR-007-explicit-langgraph-stategraph.md)
  - [ADR-009: Staff auth and service identities](../decisions/ADR-009-staff-auth-service-identities.md)
  - [ADR-010: Durable inbox, outbox, and idempotency](../decisions/ADR-010-inbox-outbox-idempotency.md)
- Related requirements: Master Plan R-04, R-06, R-08, R-10, R-11, R-12, R-15, R-18, R-20, R-21, R-23, R-26
- Runtime implementation task: P1-T05 -- Shared Zod API contracts; Typed Tool Gateway implementation

## Purpose

Define the conceptual request/result boundary for future Agent calls into customer-safe Core API
capabilities. Runtime implementation is pending.

## Ownership and authority

The Typed Tool Gateway owns this contract. The Agent supplies model arguments, but trusted context,
authorization scope, customer identity, idempotency, and authoritative business results come from the
application/Core API boundary.

## Trust boundary

`trustedContext` is supplied by authenticated runtime code and must not be model-editable.
`modelArguments` are untrusted until validated. Staff-only capabilities must not be exposed through
customer Agent tools.

## Contract shape

```ts
interface ToolRequestV1 {
  version: 1;
  tool: {
    name: string;
    version: number;
  };
  trustedContext: {
    serviceIdentityId: string;
    customerId?: string;
    conversationId: string;
    requestId: string;
    agentRunId: string;
    scope: string[];
  };
  modelArguments: Record<string, unknown>;
  idempotency?: {
    key: string;
    operation: string;
  };
  timeoutMs: number;
}

interface ToolResultV1 {
  version: 1;
  tool: {
    name: string;
    version: number;
  };
  status: "success" | "rejected" | "not_found" | "retryable_error" | "permanent_error";
  data?: unknown;
  error?: {
    code: string;
    messageKey: string;
    retryable: boolean;
  };
  authority: {
    source: "core_api";
    generatedAt: string;
    dataVersion?: string;
  };
  audit: {
    toolCallId: string;
    requestId: string;
    durationMs?: number;
  };
}
```

## Field definitions

| Field | Optionality | Trust | Privacy | Notes |
| --- | --- | --- | --- | --- |
| `version` | Required | Server-generated trusted | public | Must be `1`. |
| `tool.name` | Required | Server-defined trusted | internal | Must be allow-listed. |
| `tool.version` | Required | Server-defined trusted | internal | Tool contract version. |
| `trustedContext` | Required | Service/runtime-generated trusted | internal/personal | Never model-supplied. |
| `modelArguments` | Required | Agent/model-extracted untrusted | personal/sensitive depending on tool | Validate per tool. |
| `idempotency` | Conditionally required | Server-generated trusted | internal | Required for side effects. |
| `timeoutMs` | Required | Server-defined trusted | internal | Prevents unbounded calls. |
| `status` | Required | Core API generated trusted | internal | Machine-readable result class. |
| `data` | Optional | Derived from Core API | customer-safe/internal | Must match tool projection. |
| `error` | Optional on success | Core API generated trusted | customer-safe/internal | Stable code/message key. |
| `authority` | Required | Core API generated trusted | internal | Establishes source of truth. |
| `audit` | Required | Server-generated trusted | internal | Enables local audit without chain-of-thought. |

## Required validation

- Validate tool name/version against an allow-list.
- Reject unknown scopes and unknown side-effect operations.
- Validate `modelArguments` per tool before calling Core API.
- Require idempotency for write tools.
- Enforce customer-safe service identity scopes server-side.
- Ensure tool results return customer-safe projections unless staff-authenticated context is explicitly
  used outside the customer Agent path.

## Lifecycle and state rules

A LangGraph node prepares a request with runtime-provided trusted context, validates model arguments,
calls the Core API through the Tool Gateway, receives a typed result, records sanitized audit metadata,
and maps the result to response policy. The LLM does not decide authorization or trusted IDs.

## Privacy and data classification

Tool arguments may contain `personal` or `sensitive` customer data. Trusted context is `internal` and may
reference `personal` identities. Tool results must be `customer-safe` for customer Agent use. Staff-only
diagnostics require separate authorized channels.

## Idempotency and correlation

Side-effecting tools require database-backed idempotency keys. `toolCallId`, `requestId`, `agentRunId`,
`conversationId`, `customerId`, booking draft ID, booking ID, and escalation ticket ID remain separate.

## Compatibility and versioning

This contract is `version: 1`. Adding a new read-only tool requires consumer review. New write tools,
scope changes, argument semantic changes, or broadening customer Agent privileges are breaking or
security-sensitive and must fail closed until reviewed.

## Invalid examples

- The model supplies `customerId` or `scope`.
- Agent calls `change_booking_status` through customer-safe tools.
- A pricing result comes from duplicated Agent logic instead of the Core API.
- A write tool omits an idempotency key.

## Valid example

```json
{
  "version": 1,
  "tool": { "name": "calculate_estimate", "version": 1 },
  "trustedContext": {
    "serviceIdentityId": "svc_agent_customer_tools",
    "customerId": "cus_01K0EXAMPLE0001",
    "conversationId": "conv_01K0EXAMPLE0001",
    "requestId": "req_01K0EXAMPLE0003",
    "agentRunId": "run_01K0EXAMPLE0002",
    "scope": ["customer:estimate:read"]
  },
  "modelArguments": {
    "deviceId": "device_iphone_14",
    "issueIds": ["screen"],
    "serviceMethod": "pickup"
  },
  "timeoutMs": 5000
}
```

## Failure behavior

Validation failures return `rejected`. Missing customer-safe resources return `not_found`. Transient Core
API/dependency failures return `retryable_error`. Permanent policy or unsupported-operation failures
return `permanent_error`. The Agent maps all failures to approved customer-safe responses.

## Deferred decisions

- Exact shared package layout.
- Exact tool registry format.
- Auth credential mechanism.
- Timeout defaults.
- Tool versioning and deprecation policy.
- Exact typed result shapes per tool.
- Staff-only tool surface outside the customer Agent path.

## Follow-up implementation tasks

- P1-T05 -- Shared Zod API contracts.
- P3-T02 -- Agent service identity.
- Typed Tool Gateway.
- P5 LangGraph setup and node tests.
- Contract tests for customer-safe tools.

## Evidence

- [ADR-002](../decisions/ADR-002-core-api-source-of-truth.md) makes Core API authoritative for business
  facts.
- [ADR-003](../decisions/ADR-003-agent-runtime-boundary.md) requires typed authenticated Core API
  interfaces.
- [ADR-009](../decisions/ADR-009-staff-auth-service-identities.md) prohibits the Agent from using
  staff-level privileges.

## Tool capability categories

Customer-safe read tools include `search_devices`, `get_device`, `list_repair_issues`,
`get_repair_issue`, `calculate_estimate`, `validate_service_area`, `get_public_booking_status`,
`get_tracking_url`, and `get_approved_faq`.

Customer-safe write tools include `create_booking`, `request_human_takeover`, and
`create_escalation_ticket`, each with idempotency and confirmation/policy gates where applicable.

Forbidden customer-Agent tools include `change_booking_status`, `assign_technician`, `update_pricing`,
`update_service_coverage`, `read_admin_overview`, `read_other_customer_details`, and
`update_ai_api_keys`.
