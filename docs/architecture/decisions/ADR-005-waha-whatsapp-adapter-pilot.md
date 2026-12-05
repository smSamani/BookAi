# ADR-005: WAHA Pilot Behind a Replaceable WhatsApp Adapter

- Status: Accepted
- Date: 2026-08-02
- Decision owners: Project maintainers
- Related requirements: Master Plan R-03, R-08, R-15, R-18, R-19, R-20, R-21, R-23, R-24, R-26
- Related documents:
  - [iFixNow Production Agent Master Plan](../../../IFIXNOW_PRODUCTION_AGENT_MASTER_PLAN.md)
  - [P0-T01 current system baseline audit](../current-system-baseline-audit.md)
  - [ADR-002: Core API as authoritative business-data boundary](ADR-002-core-api-source-of-truth.md)
  - [ADR-003: Agent as a separate runtime service within the monorepo](ADR-003-agent-runtime-boundary.md)
  - [ADR-004: Redis and BullMQ for durable asynchronous processing](ADR-004-redis-bullmq-asynchronous-processing.md)
  - [OKF system overview](../../../okf/architecture/system-overview.md)
  - [OKF security conventions](../../../okf/conventions/security.md)
- Supersedes: None
- Superseded by: None

## Context

iFixNow needs customers to interact through WhatsApp, but the initial pilot should avoid relying on the
official paid WhatsApp Business Platform. The Master Plan recommends an unofficial/self-hosted connector
behind a replaceable adapter for the pilot, while preserving a later migration path to the official API
or another approved connector.

There is no WhatsApp integration today. The current repository has no WAHA service, Docker topology,
WhatsApp adapter, messaging ingress, outbox dispatcher, Agent runtime, or connector health monitoring.

WAHA, Baileys, and whatsapp-web.js are unofficial WhatsApp Web integration paths and carry operational
risk. The pilot accepts that risk only behind a strict adapter boundary and with a dedicated business
number, private network exposure, pinned versions, persisted sensitive session storage, and website
fallback.

## Decision drivers

- Customers must be able to use WhatsApp in the target Agent experience.
- The first pilot should minimize official API setup and cost.
- Unofficial connector risk must be isolated and reversible.
- Business logic must remain in the Core API and Agent, not in a connector.
- Payload differences across WAHA engines must not leak through the application.
- Outbound messages must survive connector disconnection.
- Website booking and tracking must remain available as fallback.

## Decision

WAHA Core with the WEBJS engine will be used for the initial WhatsApp pilot behind an internal channel
adapter. No business or Agent logic may depend directly on WAHA-specific payloads or APIs.

This ADR does not add WAHA, Docker files, adapter code, messaging code, configuration, or a WhatsApp
session. Implementation is pending.

## Detailed rules

1. WAHA Core is selected for the pilot.
2. WEBJS is the initial engine baseline.
3. WAHA is a channel connector only.
4. WAHA must not contain booking logic, pricing logic, Agent routing, customer identity authority, or
   escalation logic.
5. All inbound payloads must be normalized into channel-neutral contracts.
6. All outbound messages must use a channel-neutral adapter interface.
7. WAHA-specific IDs and payloads must stop at the adapter boundary.
8. WAHA must run on a private network.
9. WAHA API must not be publicly exposed.
10. A strong API key must be configured.
11. Webhook authenticity must be verified.
12. Session data must persist across restarts.
13. Session storage must be treated as sensitive.
14. Docker image version must be pinned.
15. `latest` must not be used in production.
16. Session states must be monitored: working, stopped, failed, and QR required.
17. A dedicated business number must be used.
18. A personal number must not be used.
19. Spam and unsolicited bulk messaging are prohibited.
20. Website booking and tracking must remain available as fallback.
21. Unofficial connector risk is explicitly accepted for the pilot.
22. Connector disconnection must not lose outbound messages.
23. The outbox must retain unsent responses.
24. Changing connector engines must not require changes to Agent business logic.
25. Production migration to the official API remains possible.

Conceptual adapter shape:

```ts
interface WhatsAppAdapter {
  normalizeInbound(payload: unknown): Promise<NormalizedInboundMessage>;
  sendText(input: SendTextInput): Promise<SendResult>;
  sendMedia(input: SendMediaInput): Promise<SendResult>;
  getSessionHealth(): Promise<ChannelHealth>;
  startSession?(): Promise<void>;
  stopSession?(): Promise<void>;
}
```

This interface is documentation only.

## Alternatives considered

### Official WhatsApp Business Platform immediately

Rejected for the pilot. The official platform is the preferred long-term production migration path, but
it brings setup, policy, verification, template, and cost overhead before the product has proven the
messaging and Agent workflow.

### Baileys

Rejected as the first implementation. Baileys offers lower-level control and may be a future comparison
candidate, but it would require more direct protocol/session responsibility in the application.

### whatsapp-web.js

Rejected as a direct dependency for the pilot. It is mature, but integrating it directly would place more
browser/session handling inside project code. WAHA can provide a REST/webhook boundary while using WEBJS
under the hood.

### WAHA Core

Selected for the pilot. WAHA provides a connector process, REST API, webhooks, session operations, engine
abstraction, and Docker-friendly deployment. It remains replaceable behind the adapter boundary.

### Direct browser automation

Rejected. Ad hoc browser automation would be more fragile, harder to secure, and harder to monitor than a
connector designed around WhatsApp Web sessions.

### Manual WhatsApp operation only

Rejected as the architecture direction. Manual operation can remain a fallback, but it does not meet the
future automated customer-Agent requirement.

## Consequences

### Positive consequences

- WhatsApp pilot can start without immediate official API adoption.
- WAHA-specific behavior is isolated behind an adapter.
- Future connector replacement remains possible.
- Outbox-backed sending can tolerate connector disconnection.
- Session health can become visible to operations.
- Website fallback remains independent of WhatsApp availability.

### Negative consequences

- Unofficial connector risk is accepted for the pilot.
- Chromium/WEBJS may increase resource usage.
- Session state needs sensitive storage and operational handling.
- Connector health and reconnect runbooks become necessary.
- Production use requires careful opt-in, fallback, and compliance review.

### Risks

- Protocol changes.
- Session logout.
- Account restriction.
- Connector breakage.
- Payload differences by engine.
- Chromium resource usage.
- Unofficial support status.

### Mitigations

- Use a dedicated business number.
- Keep a strict adapter boundary.
- Pin the WAHA image version.
- Monitor session health and connector status.
- Maintain a reconnection runbook.
- Preserve website booking and tracking fallback.
- Run staging connector tests before updates.
- Prohibit spam and unsolicited bulk messaging.
- Preserve a future official-API migration path.

## Implementation implications

Future implementation must deploy WAHA privately, configure a strong API key, verify webhook
authenticity, persist session data securely, normalize all inbound payloads, send through a
channel-neutral adapter, and use the outbox for retryable delivery. Agent and business logic must not
import WAHA types or depend on WAHA-specific payload fields.

## Validation and enforcement

- Code review must reject WAHA-specific payloads outside adapter/fixture boundaries.
- WAHA API exposure must be private/internal in deployment review.
- Production configuration must pin versions and reject `latest`.
- Health checks must report working, stopped, failed, and QR-required states.
- Staging tests must exercise normalized inbound, text send, disconnect, and reconnect behavior.
- Outbox tests must prove unsent messages survive connector outage.

## Deferred decisions

- Exact WAHA version at implementation time.
- Docker topology.
- Session backup policy.
- WEBJS versus GOWS/NOWEB comparison.
- Media support.
- Voice-note support.
- Delivery-receipt coverage.
- Reconnection thresholds.
- Official API migration timing.
- Customer opt-in wording.
- Legal/compliance review.

## Follow-up tasks

- P4-T03 -- WAHA deployment.
- P4-T04 -- WhatsApp adapter.
- P4-T05 -- Ingress deduplication.
- P4-T06 -- Outbox dispatcher.
- Connector health monitoring.
- Production rollout and fallback runbook.

## Evidence

- P0-T01 records no WhatsApp integration, Agent runtime, queue, outbox, or deployment configuration in
  the current repository.
- `package.json` has no WAHA, WhatsApp, queue, or messaging dependencies.
- The Master Plan selects WAHA Core behind an adapter for the pilot, recommends WEBJS as the initial
  engine, and requires a later migration path to official WhatsApp Business Platform or another approved
  connector.
- ADR-002 keeps business authority in the Core API; ADR-003 keeps the Agent runtime separate from both
  frontend and Core API request handlers.
