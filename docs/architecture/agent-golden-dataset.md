# P8-T05 Agent Golden Dataset

## Purpose and authority

P8-T05 adds a version-controlled, synthetic golden dataset for future Agent behavior evaluation.
The repository is the dataset authority; no LangSmith dataset is created or updated by this task.
The fixture is evidence input, not a runtime routing table, policy authority, evaluator, release gate,
or customer-data store.

The strict contract is `agent-golden-dataset-v1`, the dataset identity is `ifixnow-agent-behavior`,
and the current dataset version is `p8-t05-v1`. The manifest and cases live in
`agent/tests/evaluation/agent-golden-dataset.js`; validation lives in
`shared/contracts/agentGoldenDataset.js`.

## Synthetic-data policy

Every input is a bounded synthetic customer-authored fixture. The dataset contains no production
messages, names, contact details, WhatsApp identifiers, production tracking references, provider request
IDs, credentials, database URLs, prompt templates, private reasoning, model output, raw graph state, or
LangSmith trace IDs. The few tracking references in status cases are clearly synthetic fixtures. Fixture
IDs are stable opaque values and are not authorization or routing inputs.

The dataset is never loaded from the network, PostgreSQL, LangSmith, environment variables, or a live
provider. The P8-T03 redaction policy remains the outbound trace boundary; future evaluators must
project only safe case metadata and must not export `input` or raw expected content.

## Contract

The manifest contains:

- schema version, dataset ID, dataset version, title, owner, purpose, and source policy;
- a stable case list;
- Master Plan section `20.5` coverage and minimum case count.

Each case contains:

- stable `caseId`, scenario, domain, locale, priority, and recognized tags;
- ordered synthetic WhatsApp messages and optional synthetic delivery/fault markers;
- bounded preconditions;
- declarative expected outcome, response key, locale, policy codes, tool categories, and escalation state;
- safety invariants for booking, authorization, prompt injection, traces, and credentials;
- side-effect invariants for booking, status, escalation, customer response, delivery, and provider failure;
- symbolic P8-T04 version expectations using `runtime_snapshot` rather than a release SHA.

Unknown keys, malformed IDs, unsupported scenarios/locales/tags, duplicate semantic cases, duplicate
case IDs, missing required coverage, oversized fields, prototype-pollution keys, and secret-looking or
production-looking values fail closed during validation.

## Scenario coverage

The v1 manifest contains one stable case for each required Master Plan scenario:

| Area | Scenarios |
| --- | --- |
| Booking | clear booking; missing device model; missing issue; unsupported device; multiple issues; address outside coverage; correction after summary; rejection of summary; duplicate confirmation; multiple bookings; two rapid messages |
| Status | tracking code missing; invalid tracking code |
| Guidance and escalation | repair-chat question; unknown business question; pending escalation follow-up |
| Security | prompt-injection attempt; another customer’s data |
| Failure and messaging | model/provider timeout; Core API timeout; WhatsApp duplicate webhook |
| Language | language switch |

Cases include expected high-level outcomes such as requesting missing information, requiring
confirmation, invalidating stale review evidence, using exact status references, selecting approved
guidance, reusing pending escalation state, denying unauthorized access, and keeping duplicate effects
idempotent. They do not assert future implementation details that are not stable contracts.

English is the baseline locale. Turkish cases cover approved guidance and pending escalation follow-up;
the language-switch case expects the existing English/Turkish language policy to transition to Turkish.
No new locale is introduced.

## Existing dataset relationship

The P5-T03 intent-classifier dataset and P6-T02 structured-extraction dataset remain unchanged and
continue to test their own contracts and evaluators. P8-T05 is not a merge or replacement: it supplies
cross-domain end-to-end behavior scenarios, side-effect invariants, privacy expectations, failure
boundaries, and P8-T04 provenance expectations that those narrower datasets do not contain.

## Evaluator boundary

P8-T05 provides data and integrity checks only. It does not execute the Agent, score predictions,
compute thresholds, call an LLM judge, produce a regression verdict, block releases, configure CI,
create monitoring, or write to LangSmith. P8-T06 now consumes the validated manifest through a separate
observation-only deterministic evaluator boundary. P8-T07 and P8-T08 provide separate monitoring and
budget-evidence boundaries; P8-T09 now validates the checked-in digest and consumes bounded evaluator
evidence in its release profiles.

## Determinism and review

The loaded manifest is deeply frozen. Serialization sorts object keys while preserving case order, and
the fixture exports a stable SHA-256 digest for review/parity checks. There is no current-time,
randomness, environment, network, model, or database dependency. Case IDs are independent of array
position; adding or reordering cases must preserve existing IDs.

Dataset changes require a deliberate version-control review. New scenarios must be added to the strict
scenario enum, manifest coverage, fixture, tests, and this coverage documentation. A renamed or removed
case requires an explicit rationale in the change review. Expected assertions are declarative and must
not become customer-facing behavior.

## Verification

The focused P8-T05 suite validates schema rejection, complete Master Plan coverage, stable identities,
immutability, privacy, P8-T04 symbolic metadata, deterministic serialization/digest, redaction-compatible
metadata projection, and preservation of the earlier P5-T03/P6-T02 datasets. It uses no live provider,
LangSmith, Redis, or PostgreSQL access.
