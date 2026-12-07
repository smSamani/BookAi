---
type: Component
title: BookAi fixture retention rehearsal
description: Explicit offline synthetic obsolete-checkpoint cleanup and conservative record-class policy, no production activation.
resource: ../../../server/services/bookAiFixtureRetentionService.js
tags: [architecture, retention, privacy, postgres, agent]
status: draft
generated:
  by: openai/gpt-6.2
  at: 2026-12-07T13:00:00Z
sources:
  - id: policy
    resource: ../../../docs/architecture/bookai-retention-policy.md
    title: Provisional record-class retention and production decisions
  - id: retention-migration
    resource: ../../../server/db/migrations/0031_bookai_fixture_retention.sql
    title: Fixture hold and deletion ledger
  - id: retention-tests
    resource: ../../../server/tests/telegram-customer-ingress.test.js
    title: Isolated PostgreSQL retention scenario
  - id: sdk-state
    resource: ../../../server/services/bookAiTurnProcessor.js
    title: Sole authoritative durable scoped workflow state
---

# BookAi fixture retention

The [policy register](../../../docs/architecture/bookai-retention-policy.md)
covers the master plan's eight data categories and linked copies. No real
customer records or production retention periods are approved.

The explicit offline fixture service previews/removes only old, permanently
fenced SDK checkpoint rows, with current scope, holds, nonterminal work and
booking evidence protected. It verifies owned generated test database schema,
rechecks selection under bounded locks and creates a metadata-only audit
ledger in the same transaction. No automatic scheduler or runtime path for **source/checkpoint** retention.
M20 introduces separate 30-day derived conversation-vector cache expiry, immediately invalidated on consent change, takeover or source change. The isolated fixture worker runs bounded cache cleanup; this never deletes source messages or booking evidence. See [memory analysis](../../../docs/architecture/memory-context-comparison.md). Other record classes remain protected; production job/hold authorization,
legal duration, downstream/backup erasure and media expiry scheduling remain
pending approval.
