# Customer Response Flow

P5-T07 adds a deterministic, disabled-by-default customer response boundary for the existing booking,
status, and repair-guidance workflow directives. P7-T07 adds the same fixed-template boundary for a
server-owned escalation follow-up directive. It prepares one bounded WhatsApp text command and queues it
through the PostgreSQL-authoritative Outbox. It does not call WAHA, create provider requests, or register a
global Agent router.

## Boundary

```text
approved workflow directive
        -> response request validation
        -> fixed template registry
        -> strict safe-variable projection
        -> bounded rendered text
        -> PostgreSQL customer-response Outbox service
        -> existing Outbox dispatcher
        -> existing WhatsApp Adapter
```

The response flow receives an internal workflow directive and a server-created response request. It does
not receive a customer-provided recipient, channel identity, provider URL, provider message ID, token,
database URL, or arbitrary template key. `server/services/customerResponseOutboxService.js` resolves the
active conversation and its WhatsApp channel identity inside a transaction, creates the canonical outbound
message and Outbox row together, and enforces the existing PostgreSQL idempotency boundary.

The JSON compatibility runtime exposes a fail-closed unavailable service. Production-grade customer
responses therefore require the PostgreSQL runtime; response delivery remains disabled unless the Agent
configuration explicitly enables the flow and an authoritative Outbox enqueue function is provided.

P6-T07 adds the preceding conversation-language boundary. A response request must carry the exact resolved
`en` or `tr` locale and, for policy-resolved requests, `customer-language-policy-v1`. The response flow does
not detect language itself and does not default a missing locale; callers must resolve language before they
reach this boundary.

## Contracts

`shared/contracts/customerResponse.js` defines strict request, result, provenance, safe-variable, template,
choice, and queue-command schemas. Unknown keys are rejected. The result contains identifiers, policy
codes, template metadata, rendered length, and the Outbox result, but not the rendered body or recipient.
The queue command contains only the rendered text and safe provenance, including the language-policy version;
recipient resolution is server-side.

The supported workflow types are `booking`, `status`, `repair_guidance`, and `escalation_follow_up`. The
channel is currently `whatsapp` only. Supported locales are the validated `en` and `tr` knowledge locales.
Locale, template version, workflow version, and response-flow version participate in the stable response
idempotency key. Escalation follow-up directives carry a server-owned ticket UUID and state version as
internal metadata; they contain no customer-supplied text or lifecycle mutation.

## Fixed templates

`agent/src/response/templates.js` contains an immutable code-controlled registry with one `v1` template
for every implemented workflow directive in both supported locales. The registry contains 43 directives
per locale:

- Booking: `ASK_DEVICE`, `ASK_DEVICE_DISAMBIGUATION`, `ASK_ISSUE`, `ASK_SERVICE_MODE`, `ASK_POSTCODE`,
  `ASK_CUSTOMER_NAME`, `ASK_PHONE`, `ASK_EMAIL`, `ASK_SCHEDULE`, `SHOW_ESTIMATE`, `SHOW_BOOKING_REVIEW`,
  `ASK_CONFIRMATION`, `BOOKING_CREATED`, `BOOKING_ALREADY_CREATED`, `BOOKING_CANCELLED`,
  `SERVICE_AREA_UNAVAILABLE`, and `SAFE_FAILURE`.
- Status: `ASK_STATUS_REFERENCE`, `ASK_STATUS_VERIFICATION`, `CLARIFY_STATUS_REFERENCE`,
  `STATUS_LOOKUP_IN_PROGRESS`, `SHOW_PUBLIC_STATUS`, `STATUS_LOOKUP_NOT_VERIFIED`,
  `STATUS_LOOKUP_UNAVAILABLE`, `STATUS_FLOW_CANCELLED`, `STATUS_FLOW_EXPIRED`, and `SAFE_FAILURE`.
- Repair guidance: `ASK_DEVICE_CATEGORY`, `ASK_SYMPTOM_CLARIFICATION`, `ASK_SAFETY_CLARIFICATION`,
  `SHOW_APPROVED_GUIDANCE`, `SHOW_APPROVED_SAFETY_WARNING`, `STOP_USE_AND_ESCALATE`,
  `TECHNICIAN_INSPECTION_REQUIRED`, `GUIDANCE_NOT_AVAILABLE`, `UNSUPPORTED_GUIDANCE_REQUEST`,
  `GUIDANCE_FLOW_CANCELLED`, `GUIDANCE_FLOW_EXPIRED`, and `SAFE_FAILURE`.
- Escalation follow-up: `ESCALATION_PENDING_PROCESSING`, `ESCALATION_PENDING_ADMIN`,
  `ESCALATION_ANSWER_PROCESSING`, and `ESCALATION_ANSWER_DELIVERY_PENDING`.

The registry is loaded from source, has no remote loader or executable template code, and validates its
declared placeholders, allowed variables, sensitivity, maximum length, maximum lines, fallback policy,
and interactive capability. WhatsApp interactive buttons are not assumed; candidate lists use bounded
numbered text.

Module initialization also compares EN/TR directive keys, allowed variables, workflow/directive identity,
template version, limits, interactive capability, sensitivity, and fallback classification. Missing or
structurally mismatched localized templates fail closed; there is no machine translation or silent locale
fallback.

## Variable and content policy

The renderer accepts only the fixed safe-variable allow-list. It normalizes Unicode, removes control and
direction-control characters, rejects HTML, unsafe schemes, URLs, raw structured data, and overlong or
over-line content. It rejects missing or extra variables and validates the template declaration again at
the rendering boundary.

Booking review values use customer-safe display labels, an estimate explicitly marked as an estimate, and
a masked phone value. `BOOKING_CREATED` and `BOOKING_ALREADY_CREATED` require a completed authoritative
booking projection and use only its Core API reference and estimate. They do not invent a reference or
claim a final price, exact repair time, warranty, payment, diagnosis, technician assignment, or provider
delivery.

Status responses use only the public status projection and a bounded timestamp. Not-verified and related
failure paths do not echo a reference or reveal whether a record exists. Internal status, staff notes,
contact data, addresses, technician data, and private history are not rendered.

Repair guidance is resolved through an injected approved Knowledge Gateway resolver. The response flow
checks source key, locale, version, content type, selected fields, and approved-content validation before
rendering. It does not paraphrase through a model, diagnose a device, certify safety, choose parts, set a
price, promise a repair time, or claim that an escalation or human notification occurred.

## Ordering, staleness, and idempotency

Before rendering, the flow rechecks the current workflow version and optional next action. A stale or
missing workflow is rejected without creating an Outbox row. The deterministic key is derived from the
workflow type and ID, workflow version, directive, template key and version, locale, and response-flow
version. It contains no PII, response text, phone number, email, address, or booking reference.

The PostgreSQL service binds an idempotency key to the conversation, canonical outbound message, content,
and safe provenance. Replays return the existing Outbox ID. A different payload under the same key is a
repository conflict. Concurrent requests create one canonical message and one Outbox row. Existing
Outbox lease, retry, dead-letter, stale-recovery, provider-acceptance, and reconciliation behavior remains
authoritative; the response flow never creates a second delivery row for retry.

## Configuration and status

The flow is disabled by default. `CUSTOMER_RESPONSE_FLOW_ENABLED=true` is required in the separate Agent
configuration, along with bounded response limits and an allow-listed locale. Template versions remain
code-controlled. `CUSTOMER_RESPONSE_OUTBOX_TIMEOUT_MS` is validated as a bounded configuration value for
the enqueue boundary; it does not create a second delivery mechanism. No provider credential or customer
data belongs in this configuration.

P5-T07 implementation is present and P7-T07 adds the response contract/directives, but customer-facing
production routing is still a separate decision and is not enabled by these tasks. No live WhatsApp send is
performed by the response flow tests. The existing WAHA adapter and Outbox dispatcher remain the only
provider-facing path.

## Verification

The focused Agent suite covers template completeness and immutability, English and Turkish rendering,
booking completion gating, public-status projection, approved-guidance resolution, stale directives,
strict variables, prompt-injection attempts, idempotency, disabled-by-default behavior, and the absence
of provider calls. The PostgreSQL integration suite uses the repository's generated-schema safety helper
when an explicit safe `TEST_DATABASE_URL` is available; it verifies concurrent replay produces one
canonical outbound message and one Outbox row and rejects conflicting payloads. No database migration or
dependency change is required.
