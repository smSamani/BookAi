# BookAi

A repair-booking storefront, staff dashboard, and governed conversational booking agent. This private repository is an independent development copy. No live credentials, real customer records, real contact links, or customer delivery are needed for development.

## Local, synthetic-only setup

Use Node 24, npm and the checked-in lockfile:

```sh
npm ci
npm run server
# In a second terminal
npm run dev
```

The default API uses local JSON compatibility persistence. Do not use real personal data. PostgreSQL is required for authenticated staff operations and durable agent workflows; provision a disposable database and use the isolated `TEST_DATABASE_URL` per [test database runbook](server/db/TEST_DATABASE.md). Redis is optional for local UI work, required by asynchronous worker integration tests. Do not configure external provider credentials for the demo.

```sh
npm run build
npm run lint
npm run test:agent
# Only in an isolated clone with no real storage or credentials:
npm run test:server
node scripts/validate-okf.mjs
```

The Core API owns booking references, pricing, catalog, authoritative status, and persistence. The React storefront and staff UI live in `src/`; backend logic in `server/`; deterministic agent flows in `agent/`. See [API contracts](docs/API_CONTRACTS.md), [knowledge bundle](okf/index.md), and [verified milestone ledger](PROJECT_PROGRESS.md).

The imported historical planning files document the original WAHA transport. BookAi's target customer channel is the official Telegram Bot API with a dedicated customer bot distinct from the operator escalation bot. Both are disabled until explicitly configured and verified. No production deployment or actual messages are authorized.

The active fixture orchestration uses the official OpenAI Agents SDK, retaining deterministic application-owned workflow and persistence boundaries. Legacy standalone LangGraph exports remain compatible during the migration. The worker requires explicit programmatic fixture injection, safe generated PostgreSQL schema, local Redis, and separate mocked Telegram transport.

The fully local fixture scenario can be run with the disposable test database and Redis configured. See the [Cloud fixture runbook](docs/delivery/bookai-fixture-runbook.md) for setup, smoke, interactive staff UI and cleanup:

```sh
npm run demo:fixture -- --smoke --seed-booking
node --test server/tests/bookai-fixture-runtime.test.js server/tests/bookai-fixture-worker.test.js server/tests/telegram-customer-ingress.test.js server/tests/telegram-customer-media.test.js
npm run verify:release -- --profile main
```

See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for verified test counts, actual CI results, fixture-only limitations and rollback commits. AI Operations is visible only to staff with the corresponding authenticated role.
