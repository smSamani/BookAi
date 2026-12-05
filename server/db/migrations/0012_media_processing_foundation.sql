-- Additive, PostgreSQL-authoritative media asset and processing state.
-- Media bytes and provider payloads are intentionally stored outside PostgreSQL.

CREATE TABLE media_assets (
  id UUID PRIMARY KEY,
  message_id UUID NOT NULL UNIQUE REFERENCES messages(id) ON DELETE RESTRICT,
  content_type TEXT NOT NULL CHECK (content_type IN ('voice', 'image', 'document', 'unknown', 'unsupported')),
  declared_mime_type TEXT CHECK (declared_mime_type IS NULL OR declared_mime_type ~ '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'),
  detected_mime_type TEXT CHECK (detected_mime_type IS NULL OR detected_mime_type ~ '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'),
  size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
  duration_ms BIGINT CHECK (duration_ms IS NULL OR duration_ms >= 0),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  pixel_count BIGINT CHECK (pixel_count IS NULL OR pixel_count > 0),
  content_hash TEXT CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
  storage_provider TEXT NOT NULL DEFAULT 'none' CHECK (storage_provider IN ('none', 'local', 'object')),
  storage_reference TEXT CHECK (storage_reference IS NULL OR storage_reference ~ '^media/[0-9a-f-]{36}\.bin$'),
  processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'downloading', 'validating', 'stored', 'processing', 'completed', 'failed', 'quarantined', 'deleted')),
  quarantine_code TEXT CHECK (quarantine_code IS NULL OR quarantine_code ~ '^[a-z][a-z0-9_.-]{0,99}$'),
  retention_class TEXT NOT NULL DEFAULT 'customer_media' CHECK (retention_class IN ('customer_media', 'quarantine', 'temporary')),
  policy_version TEXT NOT NULL CHECK (policy_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  stored_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  CHECK (expires_at >= created_at),
  CHECK ((processing_status = 'deleted') = (deleted_at IS NOT NULL)),
  CHECK (processing_status <> 'completed' OR storage_reference IS NOT NULL),
  CHECK (processing_status <> 'quarantined' OR quarantine_code IS NOT NULL)
);

CREATE INDEX idx_media_assets_processing ON media_assets(processing_status, updated_at ASC);
CREATE INDEX idx_media_assets_expiry ON media_assets(expires_at ASC) WHERE deleted_at IS NULL;

CREATE TABLE media_processing_jobs (
  id UUID PRIMARY KEY,
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  job_type TEXT NOT NULL CHECK (job_type IN ('process_media', 'extract_metadata', 'malware_scan')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'retry_scheduled', 'completed', 'failed', 'dead_letter', 'cancelled')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^media:[0-9a-f-]{36}:[a-z][a-z0-9_.-]{0,63}$'),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 100),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 100),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processing_version TEXT NOT NULL CHECK (processing_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  provider_name TEXT CHECK (provider_name IS NULL OR provider_name ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$'),
  provider_model TEXT CHECK (provider_model IS NULL OR char_length(provider_model) <= 160),
  result_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(result_summary_json) = 'object'),
  error_code TEXT CHECK (error_code IS NULL OR error_code ~ '^[a-z][a-z0-9_.-]{0,99}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CHECK (completed_at IS NULL OR status = 'completed'),
  CHECK (attempt_count <= max_attempts)
);

CREATE INDEX idx_media_processing_jobs_available ON media_processing_jobs(status, available_at ASC, created_at ASC)
  WHERE status IN ('pending', 'retry_scheduled');
CREATE INDEX idx_media_processing_jobs_asset ON media_processing_jobs(media_asset_id, created_at ASC);

CREATE TABLE media_processing_results (
  id UUID PRIMARY KEY,
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  job_id UUID NOT NULL REFERENCES media_processing_jobs(id) ON DELETE RESTRICT,
  result_type TEXT NOT NULL CHECK (result_type IN ('transcription', 'image_description', 'safe_metadata')),
  result_json JSONB NOT NULL CHECK (jsonb_typeof(result_json) = 'object'),
  provider_name TEXT NOT NULL CHECK (provider_name ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$'),
  provider_model TEXT CHECK (provider_model IS NULL OR char_length(provider_model) <= 160),
  processing_version TEXT NOT NULL CHECK (processing_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  language TEXT CHECK (language IS NULL OR language ~ '^[A-Za-z]{2,16}(?:-[A-Za-z0-9]{2,8})?$'),
  confidence NUMERIC(5, 4) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  policy_codes JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(policy_codes) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (media_asset_id, result_type, processing_version)
);

CREATE INDEX idx_media_processing_results_asset ON media_processing_results(media_asset_id, created_at DESC);
