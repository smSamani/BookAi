-- Migration metadata is bootstrapped by the runner so this first migration can
-- be recorded transactionally. Keeping the DDL here makes the schema explicit.
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  checksum TEXT NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  execution_time_ms INTEGER NOT NULL DEFAULT 0 CHECK (execution_time_ms >= 0)
);

COMMENT ON TABLE schema_migrations IS 'Immutable SQL migration history managed by the iFixNow migration runner.';
