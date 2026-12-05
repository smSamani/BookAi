-- Staff authentication, revocable sessions, and deterministic initial roles.
-- Credentials are intentionally never seeded by a migration.

ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

ALTER TABLE staff_users
  ADD CONSTRAINT staff_users_failed_login_count_check
  CHECK (failed_login_count >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_users_login_identity_lower
  ON staff_users (lower(btrim(login_identity)));

CREATE TABLE staff_sessions (
  id UUID PRIMARY KEY,
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  user_agent_hash TEXT CHECK (user_agent_hash IS NULL OR user_agent_hash ~ '^[0-9a-f]{64}$'),
  ip_prefix_hash TEXT CHECK (ip_prefix_hash IS NULL OR ip_prefix_hash ~ '^[0-9a-f]{64}$'),
  CHECK (expires_at > created_at),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE INDEX idx_staff_sessions_user_active
  ON staff_sessions(staff_user_id, revoked_at, expires_at);
CREATE INDEX idx_staff_sessions_expiry
  ON staff_sessions(expires_at);

INSERT INTO roles (id, name, description)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'admin', 'Full staff administration and operational access.'),
  ('00000000-0000-4000-8000-000000000002', 'technician', 'Repair queue and approved repair operations.'),
  ('00000000-0000-4000-8000-000000000003', 'support', 'Customer support and booking lookup operations.'),
  ('00000000-0000-4000-8000-000000000004', 'ai_operations_viewer', 'Read-only AI operations visibility.'),
  ('00000000-0000-4000-8000-000000000005', 'ai_operations_operator', 'Approved AI operations controls without general administration.')
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  is_active = TRUE,
  updated_at = now();
