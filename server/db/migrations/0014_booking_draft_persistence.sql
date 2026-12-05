-- P6-T03 durable, conversation-owned in-progress booking drafts.
-- LangGraph checkpoints remain separate orchestration state; this table is the application draft record.

CREATE TABLE booking_drafts (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  workflow_id UUID NOT NULL,
  workflow_type TEXT NOT NULL DEFAULT 'booking' CHECK (workflow_type = 'booking'),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'completed', 'cancelled')),
  draft_schema_version TEXT NOT NULL CHECK (draft_schema_version = 'booking-draft-v1'),
  workflow_version TEXT NOT NULL CHECK (workflow_version ~ '^[A-Za-z][A-Za-z0-9._:-]{0,63}$'),
  draft_version INTEGER NOT NULL DEFAULT 1 CHECK (draft_version >= 1),
  create_idempotency_key TEXT NOT NULL UNIQUE CHECK (create_idempotency_key ~ '^booking-draft:[a-f0-9]{64}$'),
  last_normalized_turn_id UUID,
  last_extraction_version TEXT CHECK (last_extraction_version IS NULL OR last_extraction_version ~ '^[A-Za-z][A-Za-z0-9._:-]{0,63}$'),
  required_field_evaluation_version INTEGER CHECK (required_field_evaluation_version IS NULL OR required_field_evaluation_version >= 1),
  state_json JSONB NOT NULL CHECK (jsonb_typeof(state_json) = 'object' AND pg_column_size(state_json) <= 1048576),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  last_activity_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  CHECK (updated_at >= created_at),
  CHECK (last_activity_at >= created_at),
  CHECK (status <> 'active' OR expires_at > last_activity_at),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  UNIQUE (id, conversation_id)
);

CREATE UNIQUE INDEX idx_booking_drafts_one_active_per_conversation
  ON booking_drafts(conversation_id)
  WHERE status = 'active';

CREATE INDEX idx_booking_drafts_resume
  ON booking_drafts(conversation_id, updated_at DESC, id ASC);

CREATE INDEX idx_booking_drafts_expiry
  ON booking_drafts(expires_at ASC, id ASC)
  WHERE status = 'active';

CREATE INDEX idx_booking_drafts_workflow
  ON booking_drafts(workflow_id, workflow_type);
