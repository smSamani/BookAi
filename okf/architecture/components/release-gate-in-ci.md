---
type: Architecture Component
title: Release Gate in CI
description: P8-T09 strict release-gate policy, bounded evidence manifest, local verifier, and least-privilege GitHub Actions boundary.
resource: ../../../shared/contracts/releaseGate.js
tags: [architecture, component, ci, release, evaluation, phase-8]
status: stable
generated:
  by: openai/gpt-6.2
  at: 2026-12-05T09:06:00Z
sources:
  - id: architecture-doc
    resource: ../../../docs/architecture/release-gate-in-ci.md
    title: P8-T09 release-gate policy and evidence boundary
  - id: contract
    resource: ../../../shared/contracts/releaseGate.js
    title: Versioned release profiles, gate results, and evidence manifest contract
  - id: runner
    resource: ../../../scripts/release/releaseGate.mjs
    title: Fixed-command local release-gate runner and evidence serializer
  - id: cli
    resource: ../../../scripts/release/verify-release.mjs
    title: Explicit local release-verification command
  - id: workflow
    resource: ../../../.github/workflows/release-gate.yml
    title: Least-privilege GitHub Actions release-gate workflow
  - id: tests
    resource: ../../../server/tests/release-gate.test.js
    title: P8-T09 contract, aggregation, safety, and workflow tests
  - id: delivery
    resource: ../../../docs/delivery/ci-cd-and-release-process.md
    title: CI/CD release-verification delivery boundary
  - id: readiness
    resource: ../../../docs/delivery/operational-readiness-checklist.md
    title: Release-gate readiness item
  - id: master-plan
    resource: ../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md
    title: Phase 8 release-gate task boundary
---

## Current status

P8-T09 is implemented as a repository-owned CI verification foundation. It is separate from deployment,
promotion, rollback execution, dashboards, and provider operations. Phase 8 remains complete only when
the accepted release evidence is available for the selected profile; the implementation itself does not
claim staging or production readiness.

## Authority and profiles

`release-gate-policy-v1` defines four profiles: `pull_request`, `main`, `release_candidate`, and
`production_promotion`. The local verifier runs a fixed allow-list of repository commands without a shell,
scrubs production credentials from child processes, and records only bounded structured observations.
Production promotion fails closed when required evaluator, latency, cost, staging, or rollback evidence is
missing or unavailable. Pull-request and main profiles do not require production secrets, staging
credentials, or live providers.

The checked-in `agent-golden-dataset-v1` digest is validated directly. Release profiles consume only a
schema-validated P8-T06 aggregate report and P8-T08 budget results; the gate does not create new
evaluators or budget policy.

## Evidence and safety

`release-evidence-manifest-v1` contains gate statuses, reason codes, versions, digests, counts, and safe
evidence references. The contract rejects raw logs, prompts, model output, customer data, provider
payloads, secrets, unbounded strings, and unsafe object keys. Failed runs may retain the bounded manifest
for diagnosis; raw command output is not uploaded.

## CI boundary

`.github/workflows/release-gate.yml` uses read-only contents permission, pinned action commits, Node
24.22.3, lockfile installation, and fourteen-day manifest artifact retention. Digest-pinned disposable PostgreSQL and Redis (database 15) services supply actual infrastructure test evidence. Test parsing handles TAP and Node 24 spec summaries, rejects missing/inconsistent counts and skipped infrastructure suites. Failed test commands can expose only bounded repository test-file paths, never assertion data or raw output. The release policy is unchanged: required evidence must pass, including the main dependency audit. It does not use
`pull_request_target`, expose secrets to pull requests, deploy, promote, execute rollback, or add a
dashboard. The same verifier is available locally through `npm run verify:release`.

## Evidence

Focused tests cover strict profiles, fail-closed aggregation, dataset/evaluator/privacy/budget evidence,
immutable rollback-target validation, manifest bounds, command allow-listing, action pinning, and fork
safety. Staging provisioning, production credentials, immutable artifact publication, deployment
approvals, rollback execution, external monitoring, and Phase 9 work remain outside this component.

## M14 reporter evidence

Required Node test commands use a fixed machine-readable reporter to a disposable private summary file, independent of the bounded stdout/stderr tail. Validate complete counts and explicit suite-level skip/TODO events, no raw test names or assertion content; missing/invalid summary fails closed. Only the two prior expected individual server skips allowed; agent/infrastructure skips and any skipped suite rejected. No gate policy weakened.
