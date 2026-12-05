# P8-T04 Agent Behavior Version Metadata

## Purpose and boundary

P8-T04 records the safe version identity of the behavior that produced each new local Agent run.
It makes a run explainable across deployments without storing prompts, prompt text, model output,
customer content, provider payloads, or secrets. The metadata is provenance, not an evaluation result,
trace source of truth, checkpoint, or customer-facing response.

The current customer-response path is deterministic and template-based. It does not invoke the
foundation graph, a prompt, or a model, so those artifacts are recorded as `not_used`. The selected
response template, response-flow version, and language-policy version are recorded as `used` metadata.
Future graph or model integrations must provide their own validated snapshot before starting a run.

## Strict contract

`shared/contracts/agentVersionMetadata.js` defines the immutable
`agent-behavior-version-metadata-v1` contract. It contains:

- `schemaVersion` — the metadata shape version;
- `releaseVersion` — the immutable deployment identity;
- `graph` — graph name/version only when the graph actually ran;
- `prompt` — prompt key/version only, never prompt text;
- `model` — provider/configured/resolved model identifiers with explicit resolution semantics;
- `responseTemplate` — template key/version only;
- `responseFlowVersion` — the deterministic response-flow contract version;
- `languagePolicyVersion` — the language-policy contract version.

Every artifact usage is explicit: `used`, `not_used`, or `legacy_unknown`. New runs reject
`legacy_unknown`; historical rows without a snapshot are projected as `legacy_unknown` rather than
being falsely stamped with current versions. Strict objects reject unknown keys, unsafe identifiers,
and contradictory model states.

## Release authority

`APP_RELEASE_VERSION` is the server-owned deployment identity. Production-like environments must
inject it explicitly; it may be a commit identity, image digest identifier, or another approved
immutable release ID. The runtime does not run Git or infer a release from a branch. Development and
test use deterministic non-production fixtures when no explicit value is supplied. Reserved values
such as `latest`, `unknown`, and branch/environment names are rejected.

The resolver runs once during runtime configuration. A release change applies only to new local runs.
It never rewrites an existing PostgreSQL snapshot.

## Artifact semantics

### Graph

Graph metadata identifies the graph implementation name and version only when that graph was used.
It is distinct from workflow version, state schema version, and checkpoint schema/version. A graph
that was not executed is recorded as `not_used`; no fabricated graph span or graph provenance is added
to the deterministic response path.

### Prompt

Only a bounded prompt key and prompt version may be recorded. Prompt bodies, templates, interpolation
values, and customer turns never enter the contract. The current fixed-template response path records
prompt usage as `not_used`.

### Model

Model metadata distinguishes an exact provider-reported revision from a configured alias and from a
provider that did not report a resolved revision. A configured alias is recorded as
`configured_alias`; it is never represented as an exact executed model revision. The current response
path records model usage as `not_used` and does not claim that `GEMINI_MODEL` was invoked.

### Response template and flow

The existing `templateKey`, `templateVersion`, `responseFlowVersion`, and `languagePolicyVersion`
remain separate provenance values. Version metadata never changes response text or localization
behavior.

## PostgreSQL authority and transaction boundary

Migration `0023_local_run_version_metadata.sql` adds nullable JSONB `version_metadata` to
`local_agent_runs`. Nullable historical rows are intentional compatibility evidence; new starts must
persist complete non-legacy metadata. The application validates the full strict contract on write and
read, while the database enforces the metadata schema-version shape.

For a new customer response, the canonical message, Outbox row, local run, and its version snapshot
are committed in the existing PostgreSQL transaction. A provider trace is projected only after commit.
Terminal lifecycle updates do not mutate the snapshot. PostgreSQL remains authoritative; LangSmith is
an optional metadata-only projection.

## Replay and deployment transitions

The local-run idempotency key and the immutable metadata snapshot are compared together. An exact
replay returns the original run and snapshot. A contradictory replay, including a changed release or
behavior identity under the same idempotency key, is rejected. A new deployment may create a new run
with a new release identity, but it cannot relabel a prior run. A historical null snapshot remains
explicitly `legacy_unknown` after restart.

## LangSmith projection

The strict trace contract is `langsmith-trace-envelope-v2`. It carries the validated persisted
snapshot. The provider projection contains only bounded safe metadata such as usage flags, artifact
identifiers, release identity, and contract versions. Inputs and outputs remain `{}`. P8-T03 redaction
and its final outbound leak guard run after projection and before any provider call. Trace export is
optional, asynchronous, and failure-isolated; it cannot change the local run or customer response.

## Security and failure behavior

Version metadata excludes phone numbers, WhatsApp identifiers, Telegram identifiers, tokens, secrets,
QR data, paths, filenames, raw provider responses, prompt text, customer turns, and model output.
Release and artifact identifiers are bounded safe values, not arbitrary URLs or serialized objects.
Invalid metadata fails closed before persistence or trace export. Provider failure does not roll back a
committed response and does not cause a second response attempt.

## Verification and deferred work

Focused tests cover strict usage semantics, release configuration, model alias handling, immutable
snapshots, LangSmith metadata-only projection, empty inputs/outputs, and release A/B replay behavior.
Isolated PostgreSQL tests cover migration order/idempotency, restart loading, historical projection,
concurrent starts, contradictory replay, and one-response/one-Outbox persistence. The full server and
Agent regression suites remain required. P8-T05 golden datasets, P8-T06 evaluators, and P8-T07 monitoring
remain separate boundaries. P8-T08 may consume the safe distinction between configured model aliases and
resolved model revisions when an authoritative pricing observation is supplied, but it does not add pricing,
token usage, provider calls, CI release gates, dashboards, provider selection, or production graph/model
routing.
