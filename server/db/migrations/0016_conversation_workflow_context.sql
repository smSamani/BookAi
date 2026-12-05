-- P6-T06 bounded primary-booking and temporary-status context. This migration is additive.

CREATE TABLE conversation_workflow_contexts (
  conversation_id UUID PRIMARY KEY REFERENCES conversations(id) ON DELETE RESTRICT,
  context_version INTEGER NOT NULL DEFAULT 1 CHECK (context_version >= 1),
  primary_workflow_type TEXT,
  primary_workflow_id UUID,
  primary_draft_id UUID,
  temporary_workflow_type TEXT,
  temporary_workflow_id UUID,
  temporary_status TEXT,
  temporary_started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (
    (primary_workflow_type IS NULL AND primary_workflow_id IS NULL AND primary_draft_id IS NULL)
    OR (primary_workflow_type = 'booking' AND primary_workflow_id IS NOT NULL AND primary_draft_id IS NOT NULL)
  ),
  CHECK (
    (temporary_workflow_type IS NULL AND temporary_workflow_id IS NULL AND temporary_status IS NULL AND temporary_started_at IS NULL)
    OR (
      temporary_workflow_type = 'status'
      AND temporary_workflow_id IS NOT NULL
      AND temporary_status IN ('active', 'failed', 'completed', 'not_verified', 'cancelled', 'expired')
      AND temporary_started_at IS NOT NULL
    )
  ),
  CHECK (updated_at >= created_at),
  FOREIGN KEY (primary_draft_id, conversation_id)
    REFERENCES booking_drafts(id, conversation_id)
    ON DELETE RESTRICT
);

CREATE INDEX idx_conversation_workflow_contexts_primary
  ON conversation_workflow_contexts(primary_workflow_id)
  WHERE primary_workflow_id IS NOT NULL;

CREATE INDEX idx_conversation_workflow_contexts_temporary
  ON conversation_workflow_contexts(temporary_workflow_id)
  WHERE temporary_workflow_id IS NOT NULL;

CREATE TABLE conversation_workflow_context_events (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversation_workflow_contexts(conversation_id) ON DELETE RESTRICT,
  normalized_turn_id UUID NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('register_primary', 'switch_to_status', 'update_temporary', 'return_to_booking')),
  command_fingerprint TEXT NOT NULL CHECK (command_fingerprint ~ '^[0-9a-f]{64}$'),
  context_version INTEGER NOT NULL CHECK (context_version >= 1),
  changed BOOLEAN NOT NULL,
  result_json JSONB NOT NULL CHECK (jsonb_typeof(result_json) = 'object' AND pg_column_size(result_json) <= 65536),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (conversation_id, normalized_turn_id),
  UNIQUE (conversation_id, command_fingerprint)
);

CREATE INDEX idx_conversation_workflow_context_events_created
  ON conversation_workflow_context_events(conversation_id, created_at DESC, id DESC);
