---
type: Component
title: WAHA Deployment Foundation
description: Digest-pinned local WAHA Core and WEBJS Compose boundary for the future replaceable WhatsApp adapter.
resource: ../../../infra/compose/compose.waha.yml
tags: [architecture, deployment, messaging, whatsapp]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-03T10:38:10Z
sources:
  - id: waha-deployment-doc
    resource: ../../../docs/delivery/waha-deployment.md
    title: WAHA local deployment runbook and verification boundary
  - id: waha-compose
    resource: ../../../infra/compose/compose.waha.yml
    title: Digest-pinned localhost-only WAHA Compose service
  - id: waha-env-example
    resource: ../../../infra/env/waha.env.example
    title: WAHA local secret/configuration example
  - id: waha-config-validator
    resource: ../../../infra/scripts/validate-waha-config.mjs
    title: Static WAHA Compose security and reproducibility validator
  - id: waha-health-probe
    resource: ../../../infra/scripts/check-waha-health.mjs
    title: Authenticated bounded WAHA health and session probe
  - id: waha-config-test
    resource: ../../../infra/tests/waha-config.test.mjs
    title: Safe static WAHA deployment foundation tests
  - id: whatsapp-adapter-doc
    resource: ../../../docs/architecture/whatsapp-adapter.md
    title: P4-T04 adapter boundary kept separate from deployment
  - id: adr-005
    resource: ../../../docs/architecture/decisions/ADR-005-waha-whatsapp-adapter-pilot.md
    title: Accepted WAHA pilot adapter direction
---

## Current status

P4-T03 implements a local, disposable WAHA Core deployment foundation. The Compose service uses the
verified ARM64 image digest, selects the WEBJS engine, binds its API to localhost, requires injected API,
health-check, and webhook-HMAC secrets, disables dashboard and Swagger, persists `/app/.sessions` in a named volume,
and adds bounded health, resource, log, and restart controls. The static validator and configuration tests
protect the intended boundary.

The service is verified locally without pairing a real WhatsApp account or sending a real message. P4-T04
now provides the separate adapter/client and read-only health boundary. A webhook receiver, event
ingestion, persistence handoff, outbox dispatcher, Redis/BullMQ worker, session monitoring, production
network, HTTPS proxy, secret platform, and backup policy remain implementation or operations work.

## Ownership and boundaries

WAHA is a channel connector only. WAHA-specific payloads, IDs, session state, and API behavior stop at the
future adapter boundary; no business logic lives in the Compose service. PostgreSQL remains authoritative
for future durable messaging records, Redis/BullMQ remains operational infrastructure, and the Core API
remains the business-data boundary. This deployment does not connect WAHA to the Core API, Redis, or
PostgreSQL.

## Security and operations

The local service is private by construction: only `127.0.0.1` is published, the API key is mandatory, the
dashboard and Swagger are disabled, and HMAC configuration is required before startup. The session volume
is sensitive operational data. The image currently retains its inspected default/root identity because no
non-root user is declared by the pinned image; the Compose hardening controls do not claim otherwise.

The local health endpoint reports service health, not WhatsApp session readiness. Session lifecycle and
pairing are deliberately outside this task. Production hosting, official API migration, dedicated-number
and consent policy, and connector recovery ownership remain open.
