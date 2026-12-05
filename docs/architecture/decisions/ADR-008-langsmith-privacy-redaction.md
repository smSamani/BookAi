# ADR-008: LangSmith Observability With Privacy and PII Redaction

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-14, R-16, R-21, R-22, R-23, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [ADR-007: Explicit LangGraph StateGraph for customer orchestration](ADR-007-explicit-langgraph-stategraph.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
  - [OKF staff dashboard](../../../okf/architecture/components/staff-dashboard.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow does not currently have an Agent runtime, LangSmith integration, AI Operations dashboard, local
Agent audit tables, tracing, evaluations, or redaction pipeline. The future Agent will need run tracing,
node-path visibility, tool-call visibility, latency and token metrics, evaluation datasets, regression
testing, prompt and graph version comparison, and production monitoring.

Customer conversations may contain names, phone numbers, emails, addresses, postcodes, tracking
references, provider keys or tokens, and repair details. Observability must therefore be designed with
application-side privacy filtering before any trace leaves the application boundary.

## Decision drivers

- Agent behavior must be debuggable, evaluable, and releasable through evidence.
- Production privacy risk must be reduced before exporting traces.
- LangSmith must not become the business or audit system of record.
- Customer service must continue if LangSmith is down.
- Staff access to trace links must respect permissions.
- Private chain-of-thought must not be captured or displayed.

## Decision

LangSmith will be used for Agent tracing, evaluation, debugging, prompt comparison, and operational
observability only after application-side privacy filtering. Local application audit records remain
mandatory and authoritative.

This ADR does not add LangSmith configuration, SDK dependencies, redaction code, audit tables,
dashboards, datasets, evaluators, or trace upload. Implementation is pending.

## Detailed rules

1. LangSmith is an observability and evaluation platform.
2. LangSmith is not the business source of truth.
3. Local database audit records are mandatory.
4. The system must continue serving customers if LangSmith is unavailable.
5. PII redaction must occur before trace data leaves the application boundary.
6. Raw phone numbers must not be included in trace metadata.
7. Raw emails must not be included.
8. Full addresses and postcodes must be masked where practical.
9. Tracking references must be masked.
10. API keys, tokens, credentials, and secrets must never be traced.
11. Customer names should be removed where not operationally necessary.
12. Conversation IDs in LangSmith should be opaque or hashed.
13. Traces may contain intent, node names, sanitized tool arguments, tool result status, policy codes,
    final sanitized response, latency, token counts, model version, and prompt version.
14. Private chain-of-thought must not be intentionally captured, stored, or shown.
15. Prompt, graph, tool, and model versions must be trace metadata.
16. Staging and production must use separate LangSmith projects.
17. Production tracing must be configurable and capable of being disabled.
18. Sampling may be used in production.
19. Redaction tests must be automated.
20. Failed redaction should default to blocking or minimizing trace export, not sending raw content.
21. LangSmith datasets may be created from sanitized examples.
22. Evaluation results must not directly modify production prompts or graphs without review.
23. Online evaluators must not block customer responses unless explicitly designed later.
24. Local audit data and LangSmith traces must use different retention policies.
25. Access to production traces must be restricted.
26. Deep links from the future AI Operations dashboard must respect staff permissions.
27. Self-hosted LangSmith is not selected by this ADR.
28. Cloud, hybrid, or self-hosted deployment remains a deferred infrastructure decision.

Redaction categories:

```text
phone_number
email
customer_name
street_address
postcode
tracking_reference
api_key
access_token
authorization_header
payment_data
```

Example sanitized values:

```text
[PHONE_ending_1234]
[EMAIL]
[CUSTOMER_NAME]
[POSTCODE]
[TRACKING_REFERENCE]
[SECRET]
```

These are examples only and do not contain real customer data.

## Alternatives considered

### No tracing

Rejected. Without tracing and evaluation, Agent behavior would be hard to debug, regressions would be
hard to catch, and staff would lack operational insight.

### Local logs only

Rejected as the sole approach. Local audit remains mandatory, but local logs alone do not provide the
Agent-specific evaluation, prompt comparison, dataset, and trace workflows required by the Master Plan.

### Raw full-text tracing

Rejected. Raw tracing would expose unnecessary PII, tracking references, and possibly secrets to an
observability vendor or broader staff audience.

### LangSmith with application-side redaction

Selected. This provides Agent-specific observability and evaluation while requiring privacy filtering
before trace export and preserving local authoritative audit records.

### Self-hosted observability stack immediately

Rejected as premature. A self-hosted stack may be considered later, but this ADR does not select exact
deployment mode or replace LangSmith's Agent evaluation workflow.

### LangSmith as the only audit source

Rejected. LangSmith is external observability, not an authoritative local business/audit record.

## Consequences

### Positive consequences

- Better debugging.
- Graph visualization.
- Evaluation workflows.
- Regression analysis.
- Prompt comparison.
- Production insight.

### Negative consequences

- Privacy risk.
- Additional vendor dependency.
- Redaction complexity.
- Trace cost.
- Access-control requirements.
- Data-retention decisions.

### Risks

- Redaction may miss a novel PII format.
- Trace export could be accidentally enabled with unsafe payloads.
- Staff may receive deep links to traces beyond their role.
- Trace costs may grow without sampling or budgets.
- Evaluators could be over-trusted if not reviewed.

### Mitigations

- Build automated redaction tests with representative fixtures.
- Fail closed by blocking or minimizing trace export when redaction fails.
- Keep production tracing configurable and sampled.
- Restrict production trace access and dashboard deep links.
- Keep local audit authoritative and independently available.
- Require review before evaluation results change prompts or graphs.

## Implementation implications

Future implementation must create local Agent audit/run records, redaction utilities, trace metadata,
project separation, trace sampling configuration, dataset approval workflows, evaluator gates, and
permission-aware AI Operations deep links before production tracing is enabled.

## Validation and enforcement

- Tests must prove configured PII and secret patterns are absent from exported trace payloads.
- Tests must prove customer service continues when LangSmith is unavailable.
- Reviews must reject trace metadata containing raw phone numbers, emails, tracking references, or
  credentials.
- Release gates must include redaction tests and golden-dataset regression checks.
- AI Operations deep links must be permission-checked.

## Deferred decisions

- LangSmith cloud versus hybrid/self-hosted.
- Retention period.
- Sampling rate.
- Exact redaction library.
- Exact encryption policy.
- Production trace access roles.
- Evaluator thresholds.
- Dataset approval process.
- Cost limits.
- Regional data requirements.
- Final privacy notice wording.

## Follow-up tasks

- Phase 8 LangSmith setup.
- P8-T01 -- Structured local run logging.
- P8-T02 -- LangSmith tracing.
- P8-T03 -- PII redaction.
- P8-T04 -- Prompt/model/graph version metadata.
- P8-T05 -- Golden dataset.
- P8-T06 -- Deterministic evaluators.
- P8-T07 -- Online monitoring and alerts.
- P8-T09 -- Release gate in CI.
- AI Operations deep links.

## Evidence

- P0-T01 records no Agent runtime, LangSmith integration, system-level Agent observability, or AI
  Operations dashboard in the current repository.
- `package.json` has no LangSmith dependency.
- Current booking and chat data can include customer names, phones, emails, descriptions, messages, and
  tracking references.
- The Master Plan requires LangSmith observability and evaluation while retaining local audit records and
  redacting PII before traces leave the application boundary.
