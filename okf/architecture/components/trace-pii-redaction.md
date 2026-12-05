---
type: Architecture Component
title: Trace PII Redaction
description: P8-T03 application-owned bounded privacy policy immediately before LangSmith submission.
resource: ../../../server/security/tracePiiRedaction.js
tags: [architecture, component, observability, privacy, pii, phase-8]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-11T19:24:11Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/pii-redaction.md
    title: P8-T03 trace PII redaction boundary and limitations
  - id: policy
    resource: ../../../server/security/tracePiiRedaction.js
    title: trace-redaction-policy-v1 implementation
  - id: langsmith-adapter
    resource: ../../../server/services/langsmithTracing.js
    title: Final redaction and leak guard before LangSmith provider submission
  - id: tests
    resource: ../../../server/tests/trace-pii-redaction.test.js
    title: Synthetic PII, recursion, determinism, provider, and failure-isolation tests
  - id: adr-008
    resource: ../../../docs/architecture/decisions/ADR-008-langsmith-privacy-redaction.md
    title: Accepted application-side LangSmith privacy direction
  - id: version-metadata
    resource: ../../../shared/contracts/agentVersionMetadata.js
    title: P8-T04 allow-listed behavior-version metadata contract
  - id: version-metadata-doc
    resource: ../../../docs/architecture/agent-version-metadata.md
    title: P8-T04 safe provenance and no-content rules
---

## Current status

P8-T03 is implemented as a mandatory, static `trace-redaction-policy-v1` for enabled application-owned
LangSmith tracing. P8-T04 extends the allow-listed projection with safe behavior-version identifiers.
The policy is not a general customer-content export mechanism and does not change business transactions
or local-run persistence.

## Boundary

The policy recursively sanitizes the complete provider payload after the allow-listed metadata projection.
It masks structured phone, email, address, postcode, tracking-reference, customer-name, payment, and
secret fields; applies bounded text detection; rejects raw content fields, cycles, prototype-pollution
keys, unsupported values, and size/depth violations; and performs a final residual-leak check. Policy
failure skips provider submission without retrying and leaves PostgreSQL authoritative state unchanged.

Inputs and outputs remain empty. Placeholder maps are trace-local, in memory, and never persisted or
exported. The current production response path still emits only safe local-run metadata.

## Evidence

Synthetic tests cover category positives/negatives, formatted phone and email values, authoritative
tracking references, UK and Turkish postcode fields, card validation, secrets, nested/error-like values,
cycles, bounds, adversarial strings, placeholder isolation, provider payload capture, no-provider privacy
rejection, and queue continuation. Arbitrary international address/name recognition remains best effort;
unrestricted customer-content fields fail closed.
