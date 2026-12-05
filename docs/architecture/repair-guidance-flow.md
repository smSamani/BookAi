# P5-T06 Repair Guidance Flow

Status: Implemented as a disabled-by-default deterministic Agent subgraph. Production routing, model
selection, customer-channel delivery, and approved repair-guidance corpus content remain pending.

## Purpose and boundary

The flow consumes one finalized `NormalizedTurn` and produces a typed internal directive. It is a bounded
safety-aware state machine for explanatory repair guidance. It does not diagnose a device, calculate an
estimate, decide warranty, select a part, create a booking, look up repair status, send a channel message,
or create an escalation ticket.

It may start only from a trusted `repair_guidance` intent result or an explicit internal invocation. It is
not registered in the global production graph and does not change the booking, status, foundation, media, or
conversation-ordering flows.

## Input projection

`agent/src/guidance/input.js` validates the finalized normalized-turn contract and retains only:

- customer-authored text and safe image/document/video captions;
- usable generated voice transcripts and image descriptions marked with their untrusted trust category;
- opaque normalized reply references and bounded document MIME/size metadata only;
- opaque internal turn/part UUID provenance;
- bounded, redacted durable evidence.

Raw media references, provider payloads, channel identifiers, filenames, paths, EXIF, tokens, phone-like
values, addresses, URLs, booking references, and failed or quarantined generated outputs do not enter the
workflow state. Ordering is inherited from `NormalizedTurn`; the flow never reorders parts or merges
separate messages into a new semantic turn. Generated observations can contribute uncertainty or a safety
clarification, but cannot select a guidance scope or Knowledge Gateway key.

## State and lifecycle

The strict `RepairGuidanceWorkflowState` includes the opaque workflow/conversation/thread identifiers,
source-turn IDs, bounded evidence claims, language, safety classification, exact gateway query, approved
source provenance, guidance plan, directive action, correction counters, timestamps, expiry, and safe error
code.
The lifecycle is:

```text
collecting
  -> awaiting_device
  -> awaiting_symptom
  -> awaiting_safety_clarification
  -> retrieving_guidance
  -> ready
  -> escalation_required
  -> cancelled | failed | expired
```

The transitions are conditional rather than a required linear path. `ready`, `escalation_required`,
`cancelled`, `failed`, and `expired` are terminal for the current workflow. A duplicate turn is a no-op.
An explicit correction before a terminal state clears the old plan, sources, and query and re-evaluates the
replacement evidence. An explicit new request after a terminal state starts a new workflow identity.

## Evidence and safety

Evidence trust is explicit: `customer_explicit`, `generated_transcript`, `generated_image_observation`,
`approved_knowledge`, and `approved_policy`. Generated media results can add bounded uncertainty but cannot
certify safety or establish a diagnosis. Safety detection is narrow and recognizes reported smoke, fire,
burning smell, extreme heat, sparking, shock, exposed/swollen batteries, liquid with power, and damaged
mains equipment. High-risk handling requests and unresolved safety state never receive invented operating
steps.

Urgent safety has precedence over routine guidance. The flow queries only the fixed approved safety-policy
key. If no active approved policy is available, it returns a directive-only safe escalation with no
invented instructions. If a policy is available, the plan retains its exact key/category/locale/version/
effective-window provenance and still remains an escalation directive. Routine guidance is suppressed.

Clarification is bounded and asks for one missing device, symptom, or safety fact at a time. It does not ask
the customer to open, puncture, disassemble, electrically repair, or otherwise handle a risky device.

## Knowledge Gateway boundary

Retrieval uses only the existing P5-T01A `getApprovedGuidance({ knowledgeKey, locale, now })` method. The
flow maps its fixed internal scope keys to the existing exact-key gateway; customer input cannot supply a
knowledge key, source ID, URL, repository selector, or free-form search expression. Gateway results must be
`found`, exact-locale, active, published, non-expired, and in the expected `approved_guidance` or
`structured_policy` category. Draft, revoked/archived, future, expired, wrong-locale, wrong-category, and
malformed results are rejected or mapped to safe failure/unavailability.

No production guidance or safety corpus is seeded by this task. Isolated PostgreSQL fixtures may publish
synthetic entries for integration tests. The plan contains source references and approved content-field
selectors, not free prose, raw content, chain-of-thought, or arbitrary links.

## Directives and prohibited behavior

The output action is one of the strict internal directives:

```text
ASK_DEVICE_CATEGORY
ASK_SYMPTOM_CLARIFICATION
ASK_SAFETY_CLARIFICATION
SHOW_APPROVED_GUIDANCE
SHOW_APPROVED_SAFETY_WARNING
STOP_USE_AND_ESCALATE
TECHNICIAN_INSPECTION_REQUIRED
GUIDANCE_NOT_AVAILABLE
UNSUPPORTED_GUIDANCE_REQUEST
GUIDANCE_FLOW_CANCELLED
GUIDANCE_FLOW_EXPIRED
SAFE_FAILURE
```

The flow has no generic tool executor and never calls `search_device`, `list_issues`,
`calculate_estimate`, `validate_service_area`, `create_booking`, or `get_public_status`. It has no direct
Core API client, PostgreSQL business repository, Redis queue, Outbox, WhatsApp adapter, Telegram adapter,
customer response generator, or delivery path.

## Checkpoint and configuration

LangGraph `StateGraph` is used only for this subgraph. PostgreSQL checkpoints use the separate fixed
namespace `ifixnow.guidance.v1`; checkpoints are resumable orchestration state, not business persistence.
The latest normalized turn remains transient graph input. `REPAIR_GUIDANCE_ENABLED` defaults to `false` and
all source-turn, clarification, correction, timeout, input, and inactivity bounds are validated by
`agent/src/guidance/config.js`.

No migration or dependency was required. The flow is not enabled by normal application startup.

## Verification boundary

Focused tests cover strict contracts, multimodal projection, ordering, intent gating, exact gateway keys,
knowledge-result validation, safety precedence, prompt-injection resistance, unsupported requests,
correction/cancellation, duplicate invocation, expiry, and restart-safe in-memory checkpoints. The
PostgreSQL integration test publishes a synthetic approved entry through the P5-T01A service, persists the
guidance checkpoint in an isolated schema, verifies the dedicated namespace, resumes without a second
gateway retrieval, and confirms no booking or Outbox writes.

P5-T06 does not claim model-provider quality, production corpus completeness, global routing, customer
delivery, human ticket creation, or real channel behavior. Those remain later implementation decisions.
