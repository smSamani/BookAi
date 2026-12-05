-- Governed knowledge entries, immutable-after-review versions, and local audit attribution.

CREATE TABLE knowledge_entries (
  id UUID PRIMARY KEY,
  knowledge_key TEXT NOT NULL CHECK (knowledge_key ~ '^[a-z][a-z0-9._-]{0,119}$'),
  category TEXT NOT NULL CHECK (category IN ('structured_policy', 'approved_guidance', 'faq')),
  content_type TEXT NOT NULL CHECK (content_type IN ('structured_policy', 'approved_guidance', 'faq')),
  CHECK (category = content_type),
  locale TEXT NOT NULL CHECK (locale ~ '^[a-z]{2}(?:-[A-Z][a-z]{2})?$'),
  owner_staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  lifecycle_status TEXT NOT NULL DEFAULT 'active' CHECK (lifecycle_status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  archived_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE RESTRICT,
  UNIQUE (knowledge_key, locale),
  CHECK ((lifecycle_status = 'active' AND archived_at IS NULL AND archived_by_staff_user_id IS NULL)
    OR (lifecycle_status = 'archived' AND archived_at IS NOT NULL AND archived_by_staff_user_id IS NOT NULL))
);

CREATE TABLE knowledge_versions (
  id UUID PRIMARY KEY,
  knowledge_entry_id UUID NOT NULL REFERENCES knowledge_entries(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  content_json JSONB NOT NULL CHECK (jsonb_typeof(content_json) = 'object'),
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL CHECK (status IN ('draft', 'in_review', 'approved', 'published', 'rejected', 'archived')),
  created_by_staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  reviewed_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE RESTRICT,
  approved_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE RESTRICT,
  published_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE RESTRICT,
  archived_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE RESTRICT,
  rejection_reason TEXT,
  internal_review_note TEXT,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  supersedes_version_id UUID REFERENCES knowledge_versions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_for_review_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  UNIQUE (knowledge_entry_id, version_number),
  CHECK (expires_at IS NULL OR expires_at > effective_at),
  CHECK ((status = 'rejected' AND rejection_reason IS NOT NULL) OR status <> 'rejected')
);

CREATE TABLE audit_events (
  id UUID PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'staff', 'agent', 'service', 'system')),
  actor_id UUID,
  action TEXT NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.-]{0,119}$'),
  resource_type TEXT NOT NULL CHECK (resource_type ~ '^[a-z][a-z0-9_.-]{0,119}$'),
  resource_id UUID NOT NULL,
  before_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(before_summary_json) = 'object'),
  after_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(after_summary_json) = 'object'),
  request_id TEXT CHECK (request_id IS NULL OR request_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_knowledge_entries_category_locale
  ON knowledge_entries(category, locale, lifecycle_status);
CREATE INDEX idx_knowledge_versions_entry_number
  ON knowledge_versions(knowledge_entry_id, version_number DESC);
CREATE INDEX idx_knowledge_versions_publication_window
  ON knowledge_versions(knowledge_entry_id, status, effective_at, expires_at);
CREATE INDEX idx_audit_events_resource_time
  ON audit_events(resource_type, resource_id, created_at DESC);
CREATE INDEX idx_audit_events_actor_time
  ON audit_events(actor_type, actor_id, created_at DESC);
