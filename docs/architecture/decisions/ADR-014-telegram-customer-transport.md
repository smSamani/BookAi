# ADR-014: Separate Telegram customer bot

**Status:** Accepted direction; incremental implementation.  
**Date:** 2026-12-05  
**Supersedes:** ADR-005 and the WhatsApp-specific transport choice of ADR-012 for BookAi only.

The target customer-facing channel is the official [Telegram Bot API](https://core.telegram.org/bots/api), not WAHA. A dedicated customer bot and distinct webhook secret are mandatory. Operator escalation retains its independent bot, exact admin allow-list and correlation boundary. Customer identities are never operator authorization.

The customer adapter normalizes only authenticated direct private text messages. Bot IDs, chat IDs and chat-local message IDs are scoped into stable opaque hashes before persistence; the direct private chat recipient will be protected using the existing recipient envelope boundary in the next milestone. Reject groups, bots, forwards, unsupported media and invalid identity. No live credentials, registration, network calls or real message delivery are authorized. The adapter uses the existing bounded official API client with explicitly injected fetch; the demo uses fixtures.

Consent commands (/start notice, /consent opt-in, /stop withdrawal) represent intents only. The adapter has no business authority or consent state. Durable consent, persistence, deduplication and eligibility, ordering, protected recipient target and mock Outbox delivery are subsequent implementation requirements. A provider send may have an uncertain outcome; never retry automatically after ambiguous submission.
