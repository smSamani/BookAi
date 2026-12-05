-- Scoped machine identities and one-time bearer credentials for internal services.
-- Plaintext credentials are intentionally never persisted or seeded by a migration.

CREATE TABLE service_identities (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9._-]{0,99}$'),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 500),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  updated_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  disabled_at TIMESTAMPTZ,
  disabled_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  CHECK (
    (is_active = TRUE AND disabled_at IS NULL AND disabled_by_staff_user_id IS NULL)
    OR (is_active = FALSE AND disabled_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX idx_service_identities_name_lower
  ON service_identities (lower(btrim(name)));

CREATE TABLE service_identity_scopes (
  service_identity_id UUID NOT NULL REFERENCES service_identities(id) ON DELETE CASCADE,
  scope_id TEXT NOT NULL CHECK (scope_id IN (
    'catalog.read',
    'repair_issue.read',
    'estimate.create',
    'booking.create',
    'booking.read',
    'booking.status.read',
    'repair_chat.read',
    'repair_chat.write'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  assigned_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  PRIMARY KEY (service_identity_id, scope_id)
);

CREATE TABLE service_credentials (
  id UUID PRIMARY KEY,
  service_identity_id UUID NOT NULL REFERENCES service_identities(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix TEXT NOT NULL CHECK (token_prefix ~ '^ifix_agent_[A-Za-z0-9_-]{8,32}$'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  revocation_reason TEXT CHECK (revocation_reason IS NULL OR char_length(revocation_reason) <= 200),
  expired_at TIMESTAMPTZ,
  rotated_from_credential_id UUID REFERENCES service_credentials(id) ON DELETE SET NULL,
  created_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  CHECK (expires_at IS NULL OR expires_at > created_at),
  CHECK (
    (status = 'active' AND revoked_at IS NULL AND revoked_by_staff_user_id IS NULL AND expired_at IS NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL AND expired_at IS NULL)
    OR (status = 'expired' AND expired_at IS NOT NULL AND revoked_at IS NULL)
  )
);

CREATE INDEX idx_service_identity_scopes_scope
  ON service_identity_scopes (scope_id, service_identity_id);
CREATE INDEX idx_service_credentials_identity_status
  ON service_credentials (service_identity_id, status, created_at DESC);
CREATE INDEX idx_service_credentials_active_lookup
  ON service_credentials (token_hash, status);
CREATE INDEX idx_service_credentials_expiry
  ON service_credentials (expires_at)
  WHERE status = 'active' AND expires_at IS NOT NULL;
