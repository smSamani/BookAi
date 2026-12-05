# CI/CD and Release Process

Status: Accepted delivery baseline with P8-T09 CI verification
Implementation: Local release gate and GitHub Actions workflow implemented; promotion pending

## Purpose

Define the CI/CD and release process for iFixNow. P8-T09 now provides the repository-local release gate
and a least-privilege GitHub Actions workflow. Deployment, immutable artifact publication, staging
deployment, production approval, and rollback automation remain outside this task.

## Current State

Current scripts:

- `npm run dev`
- `npm run server`
- `npm run dev:server`
- `npm run build`
- `npm run lint`
- `npm run verify:release`
- `npm run test:server` (destructive; never run against real booking data)
- `npm run preview`

Current constraints:

- Package installation should use `package-lock.json`.
- `npm run test:server` deletes `server/storage/bookings.json` and must not run against real booking
  data.
- `.github/workflows/release-gate.yml` is the repository CI workflow; no deployment workflow exists.
- The release gate consumes existing Agent, privacy, monitoring, and budget contracts without adding a
  deployment, external provider, or customer-facing runtime.

P8-T09 implementation:

- `shared/contracts/releaseGate.js` defines `release-gate-policy-v1`, strict gate results, trusted input
  evidence, and `release-evidence-manifest-v1`.
- `npm run verify:release` executes only fixed repository commands and fails closed for required missing
  evidence.
- The workflow runs pull-request and `main` profiles automatically and exposes release profiles only via
  trusted manual dispatch. It installs from the lockfile, uses Node `22.13.0`, pins actions by SHA, and
  uploads only the validated bounded manifest.

## Future Pipeline Stages

Minimum CI/CD stages:

1. Checkout trusted revision.
2. Install from lockfile.
3. Verify runtime version.
4. Static checks.
5. Lint.
6. Unit tests.
7. Contract tests.
8. Integration tests.
9. Temporary PostgreSQL tests.
10. Temporary Redis tests.
11. Frontend build.
12. Core API build/check.
13. Agent build/check later.
14. OKF validation.
15. Documentation-link validation.
16. Secret scan.
17. Dependency/security scan.
18. Agent golden-dataset evaluation for Agent changes.
19. Build immutable artifacts/images.
20. Generate release metadata.
21. Deploy staging.
22. Apply staging migrations.
23. Run staging smoke tests.
24. Run connector health checks.
25. Manual production approval.
26. Create production backup.
27. Apply production migration.
28. Deploy canary.
29. Verify health and business journeys.
30. Expand rollout.
31. Roll back if gates fail.

Implementation pending:

- Container/image build.
- Staging deploy.
- Production approval.
- Artifact registry.
- Secret scanning and dependency scanning.
- Contract test suite.
- Production artifact, staging, and Agent evidence integration.

## Release Rules

1. Releases must reference a Git commit SHA.
2. Artifacts must be immutable.
3. Docker images must not use floating `latest`.
4. Package installation must use the lockfile.
5. Production deployment must use an approved revision.
6. Staging and production must use the same built artifact where practical.
7. Configuration differs by environment; application artifact should not.
8. Database migrations require explicit review.
9. Destructive migrations require a special rollout plan.
10. Agent-affecting changes require the applicable dataset/evaluator/privacy gates before promotion.
11. Model, prompt, graph, tool, and policy versions must be recorded.
12. Connector updates require staging session tests.
13. Emergency changes require post-deployment review.
14. Failed gates must stop promotion.
15. CI must not expose secrets.
16. Deployment logs must preserve audit attribution.

## Branch and Promotion Policy

Accepted delivery direction:

- `main` is the integration/release branch unless project policy changes.
- Production releases use reviewed commits.
- Environment promotion is based on artifacts, not rebuilding from an unrelated revision.
- Production promotion requires staging gates and manual approval.

Deferred:

- Exact pull-request policy.
- Branch-protection settings.
- Required reviewers.
- Release cadence.
- Maintenance windows.
- Emergency-change policy details.

## Release Metadata

Future release metadata should include:

```text
release SHA
build timestamp
Node version
package-lock hash
database migration version
frontend version
Core API version
Agent graph version
prompt version
model configuration version
connector version
```

Release metadata must be visible to operations without exposing secrets or customer data. Public health
may expose only minimal release identity; detailed metadata requires staff authorization.

## Release Gates

| Gate | Required before staging | Required before production |
| --- | --- | --- |
| Lockfile install succeeds | Yes | Yes |
| Runtime version verified | Yes | Yes |
| Lint/static checks pass | Yes | Yes |
| Unit and integration tests pass | Yes | Yes |
| Contract tests pass | When contracts implemented | Yes before affected runtime goes live |
| Temporary PostgreSQL tests pass | When PostgreSQL implemented | Yes |
| Temporary Redis tests pass | When queues implemented | Yes |
| OKF validation passes | Yes | Yes |
| Documentation links pass | Yes | Yes |
| Secret scan passes | Yes | Yes |
| Dependency/security scan reviewed | Yes | Yes |
| Agent golden dataset passes | For Agent changes | For Agent changes |
| Staging deployment succeeds | N/A | Yes |
| Staging migrations pass | N/A | Yes |
| Staging smoke tests pass | N/A | Yes |
| Connector health checks pass | When connectors affected | Yes before connector traffic |
| Production backup created | N/A | Yes for data-affecting release |
| Manual approval recorded | N/A | Yes |
| Canary health and journeys pass | N/A | Yes before expansion |

## Agent and Connector Change Rules

Agent-affecting changes include graph, prompt, model, tool, policy, redaction, memory/checkpoint,
retrieval, escalation, booking-draft, and customer-response behavior. They require:

- Versioned graph/prompt/model/tool metadata.
- Sanitized evaluation fixtures.
- Golden-dataset regression results.
- LangSmith project/environment separation when tracing is enabled.
- Local audit records independent of LangSmith.
- Kill switch verification before production.

Connector-affecting changes include WAHA version, WAHA engine, WhatsApp adapter normalization, Telegram
bot/webhook behavior, outbox dispatcher, receipt mapping, and session handling. They require:

- Staging connector session tests.
- Webhook authenticity checks.
- Deduplication/idempotency tests.
- Outbox retention verification.
- Website fallback verification.

## P8-T09 Gate Profiles

The local command accepts `pull_request`, `main`, `release_candidate`, and `production_promotion`.
Pull-request and main profiles do not require production secrets, staging credentials, live LangSmith, or
live connectors. Release profiles require current structured evaluator, latency, staging-smoke, and
immutable rollback evidence; production promotion additionally requires authoritative cost evidence.
Missing required evidence is `unavailable` and blocks the profile. A release-candidate cost gap may be
reported as explicitly approved pre-production unavailability, never as zero cost.

The workflow does not run `npm run test:server`, because that command deletes runtime JSON storage. It
uses `npm test` and the safe focused repository commands instead.

## Open CI/CD Decisions

- Deployment CI/CD provider beyond the P8-T09 GitHub Actions verification workflow.
- Container registry.
- Artifact format.
- Branch protection.
- Required approvals.
- Secret scanner.
- Dependency/security scanner.
- Runtime version pinning policy.
- Deployment frequency.
- Production maintenance windows.
- Emergency change approval.
- Canary percentage.
- Blue/green versus rolling deployment.
