# P8-T09 Release Gate in CI

## Responsibility

P8-T09 adds the repository-owned evidence gate for release verification. It aggregates bounded results
from the existing test, dataset, evaluator, privacy, budget, staging-smoke, and rollback-target
boundaries. It blocks a release profile when required evidence is failed, malformed, or unavailable.

The gate does not deploy, promote, roll back, mutate application state, send customer messages, call a
model, write to LangSmith, or provide a dashboard. Deployment and rollback execution remain the
responsibility of a later delivery system.

## Versions and contracts

- Policy: `release-gate-policy-v1`
- Input evidence: `release-gate-input-v1`
- Output manifest: `release-evidence-manifest-v1`
- Dataset: `ifixnow-agent-behavior`, `p8-t05-v1`, `agent-golden-dataset-v1`
- Deterministic evaluator: `p8-t06-v1`
- Budget policies: `latency-budget-policy-v1` and `cost-budget-policy-v1`

`shared/contracts/releaseGate.js` rejects unknown fields, duplicate gate IDs, unsafe evidence keys,
raw logs, customer content, credentials, provider payloads, unbounded strings, and oversized evidence.
Manifest serialization sorts object keys while preserving array order.

## Profiles

| Profile | Required boundary | Intentionally not required |
| --- | --- | --- |
| `pull_request` | Repository checks, checked-in dataset integrity, evaluator/privacy/budget contract tests | Staging, rollback, authoritative runtime latency and cost |
| `main` | The same repository-local checks after merge | Staging, rollback, authoritative runtime latency and cost |
| `release_candidate` | Repository checks plus structured evaluator evidence, latency, staging smoke, and rollback target | Authoritative cost may be explicitly unavailable as a pre-production observation |
| `production_promotion` | All required repository, evaluator, privacy, latency, cost, staging, and rollback evidence | Nothing required by the production profile |

An optional unavailable observation remains visible in the manifest. A required unavailable observation is
not a pass: it produces a non-zero command result and a failed overall status. The production profile
therefore fails closed when cost evidence is absent, matching P8-T08 semantics rather than treating
missing cost as zero.

## Gate sources

The local command uses only fixed, repository-owned commands:

- `npm test`
- `npm run build`
- `npm run lint`
- `npm run test:agent`
- `npm run test:db:migrations`
- `npm run test:queues`
- `npm run test:secrets`
- `node scripts/validate-okf.mjs`
- `npm run secrets:audit`
- `npm audit --audit-level=high`
- focused P8-T06 evaluator tests
- focused P8-T03 redaction tests
- focused P8-T08 budget tests

Commands run without a shell and no command can be supplied through a profile or evidence file. The
child environment removes production database, Redis, connector, model-provider, LangSmith, and tracing
credentials. Existing infrastructure skips are represented as `unavailable` on the specific migration
or queue gate; they are not silently converted into success.

## Dataset and evaluator evidence

The gate imports and validates the checked-in P8-T05 fixture and records its generated SHA-256 digest.
It never regenerates or mutates the dataset. Pull-request and main profiles verify the deterministic
evaluator contract through its focused test suite. Release-candidate and production profiles additionally
require a current, schema-validated P8-T06 aggregate report covering all dataset cases, with no failed or
unavailable cases and no critical or unavailable critical evaluator rule.

The manifest records only evaluator counts, versions, dataset identity, and a report digest. It does not
include observations, prompts, model output, graph state, private reasoning, or raw test output.

## Privacy and budgets

The PII gate runs the existing local fake-provider redaction suites. It requires empty trace inputs and
outputs and records only the redaction policy version and boolean safety results. A live LangSmith
provider is not required for pull requests or local verification.

The budget gate runs P8-T08 contract tests for all profiles. Release profiles may consume validated
authoritative latency and cost result objects through `release-gate-input-v1`. Latency evidence must be
within the approved policy; exceeded, invalid, or missing required evidence blocks promotion. The
production profile requires authoritative cost evidence and never invents pricing, token counts, or
provider usage.

## Staging smoke and rollback evidence

Release profiles accept only a bounded staging smoke record that identifies the same commit and release
version, uses synthetic data, and refers to an approved evidence record. The gate does not create or
discover a staging environment. Missing staging configuration is `STAGING_SMOKE_UNAVAILABLE` and blocks
release profiles.

Rollback evidence identifies an immutable prior commit SHA, release tag, or artifact digest. Mutable
names such as `latest`, `main`, and `production` are rejected, and the target must differ from the
current release. The gate verifies that a target is known; it never executes rollback.

## GitHub Actions integration

`.github/workflows/release-gate.yml` runs on pull requests and pushes to `main`, and exposes trusted
release profiles only through manual workflow dispatch. It uses `permissions: contents: read`, does not
use `pull_request_target`, does not expose secrets to pull-request jobs, and pins checkout, Node setup,
and artifact upload actions by commit SHA. Node `22.13.0` is used for the workflow.

The workflow installs from `package-lock.json`, runs `npm run verify:release`, and uploads only the
validated manifest with a fourteen-day retention period. Raw test logs are not uploaded. Failed runs may
retain a safe manifest for diagnosis; a failed run cannot produce a manifest with an overall `passed`
status.

## Local usage

Use an explicit profile:

```bash
npm run verify:release -- --profile pull_request
```

The command writes to a temporary directory by default. A CI job may provide an explicit output path:

```bash
npm run verify:release -- \
  --profile main \
  --output artifacts/release-evidence-manifest.json
```

Trusted release verification may provide a schema-validated evidence file with `--evidence-file`. The
file must identify the checked-out commit and release version. It cannot contain raw logs, secrets,
customer data, or arbitrary commands.

## Failure isolation and later boundaries

Release-gate failure cannot change PostgreSQL, Redis, deployment state, connector state, customer data,
or traffic. It does not trigger automatic rollback. No customer-facing behavior, dashboard, external
alert provider, deployment job, rollback job, or Phase 9 work is included.

The current workflow is a CI verification foundation, not production-readiness evidence. Staging
provisioning, immutable artifact publication, protected-branch settings, production approvals, live
smoke execution, authoritative cost collection, and deployment/rollback execution remain operational
work for later delivery tasks.
