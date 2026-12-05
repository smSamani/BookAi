-- P8-T01 PostgreSQL-authoritative local Agent/customer-response run summaries.
-- This is bounded operational evidence, not a checkpoint, trace, or content store.

CREATE TABLE local_agent_runs (
  run_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  source_turn_id UUID,
  processing_batch_id UUID,
  invocation_id UUID,
  response_request_id UUID,
  response_id UUID,
  outbox_message_id UUID REFERENCES outbox_messages(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE
    CHECK (idempotency_key ~ '^local-run-v1:(response|request|batch|invocation):[0-9a-f-]{36}$'),
  channel TEXT NOT NULL CHECK (channel = 'whatsapp'),
  workflow_type TEXT NOT NULL CHECK (workflow_type IN ('booking', 'status', 'repair_guidance', 'escalation_follow_up')),
  workflow_id UUID NOT NULL,
  workflow_version INTEGER NOT NULL CHECK (workflow_version BETWEEN 1 AND 10000),
  route TEXT NOT NULL CHECK (route IN ('customer_response', 'agent_graph')),
  directive TEXT NOT NULL CHECK (directive ~ '^[A-Z][A-Z0-9_.-]{1,79}$'),
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'aborted')),
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  duration_ms BIGINT CHECK (duration_ms IS NULL OR duration_ms BETWEEN 0 AND 2592000000),
  outcome_code TEXT CHECK (outcome_code IS NULL OR outcome_code ~ '^[A-Z][A-Z0-9_.-]{1,79}$'),
  error_code TEXT CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9_.-]{1,79}$'),
  error_category TEXT CHECK (error_category IS NULL OR error_category IN (
    'validation', 'authentication', 'authorization', 'not_found', 'conflict',
    'rate_limit', 'dependency', 'temporary_unavailable', 'unsupported', 'internal'
  )),
  retryable BOOLEAN,
  policy_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  node_path TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (updated_at >= created_at),
  CHECK (completed_at IS NULL OR completed_at >= started_at),
  CHECK (cardinality(policy_codes) <= 16),
  CHECK (cardinality(node_path) <= 32),
  CHECK ((response_id IS NULL) = (outbox_message_id IS NULL)),
  CHECK (response_id IS NULL OR (outbox_message_id IS NOT NULL AND status IN ('running', 'completed'))),
  CHECK (status = 'running' AND completed_at IS NULL AND duration_ms IS NULL AND outcome_code IS NULL
      AND error_code IS NULL AND error_category IS NULL AND retryable IS NULL
    OR status = 'completed' AND completed_at IS NOT NULL AND duration_ms IS NOT NULL
      AND ((response_id IS NOT NULL AND outbox_message_id IS NOT NULL
            AND (outcome_code IS NULL OR outcome_code IN ('RESPONSE_QUEUED', 'RESPONSE_EXISTING')))
        OR (response_id IS NULL AND outcome_code = 'NO_RESPONSE'))
      AND error_code IS NULL AND error_category IS NULL AND retryable IS NULL
    OR status = 'failed' AND completed_at IS NOT NULL AND duration_ms IS NOT NULL
      AND response_id IS NULL AND outbox_message_id IS NULL
      AND error_code IS NOT NULL AND error_category IS NOT NULL AND retryable IS NOT NULL
    OR status = 'aborted' AND completed_at IS NOT NULL AND duration_ms IS NOT NULL
      AND response_id IS NULL AND outbox_message_id IS NULL AND outcome_code = 'RUN_ABORTED'
  ),
  FOREIGN KEY (source_turn_id, conversation_id)
    REFERENCES normalized_turns(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (processing_batch_id, conversation_id)
    REFERENCES conversation_processing_batches(id, conversation_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX local_agent_runs_response_unique
  ON local_agent_runs(response_id)
  WHERE response_id IS NOT NULL;

CREATE UNIQUE INDEX local_agent_runs_response_request_unique
  ON local_agent_runs(response_request_id)
  WHERE response_request_id IS NOT NULL;

CREATE UNIQUE INDEX local_agent_runs_outbox_unique
  ON local_agent_runs(outbox_message_id)
  WHERE outbox_message_id IS NOT NULL;

CREATE INDEX idx_local_agent_runs_conversation_started
  ON local_agent_runs(conversation_id, started_at ASC, run_id ASC);

CREATE INDEX idx_local_agent_runs_status_updated
  ON local_agent_runs(status, updated_at ASC, run_id ASC);

-- Reconcile legacy customer-response Outbox rows whose safe provenance already
-- contains the deterministic response identity. Content is deliberately not copied.
INSERT INTO local_agent_runs (
  run_id, conversation_id, response_request_id, response_id, outbox_message_id,
  idempotency_key, channel, workflow_type, workflow_id, workflow_version,
  route, directive, status, started_at, completed_at, duration_ms,
  policy_codes, node_path, created_at, updated_at
)
SELECT
  outbox.id,
  outbox.conversation_id,
  CASE WHEN message.metadata_json->>'responseRequestId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    THEN (message.metadata_json->>'responseRequestId')::uuid ELSE NULL END,
  (message.metadata_json->>'responseId')::uuid,
  outbox.id,
  'local-run-v1:response:' || lower(message.metadata_json->>'responseId'),
  'whatsapp',
  message.metadata_json->>'workflowType',
  (message.metadata_json->>'workflowId')::uuid,
  (message.metadata_json->>'workflowVersion')::integer,
  'customer_response',
  message.metadata_json->>'directive',
  'completed',
  outbox.created_at,
  outbox.created_at,
  0,
  ARRAY[]::TEXT[],
  ARRAY['customer_response', 'outbox_enqueue']::TEXT[],
  outbox.created_at,
  outbox.updated_at
FROM outbox_messages outbox
JOIN messages message ON message.id = outbox.message_id
WHERE outbox.channel = 'whatsapp'
  AND message.metadata_json->>'source' = 'customer_response_flow'
  AND message.metadata_json->>'responseId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND message.metadata_json->>'workflowType' IN ('booking', 'status', 'repair_guidance', 'escalation_follow_up')
  AND message.metadata_json->>'workflowId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND message.metadata_json->>'workflowVersion' ~ '^[1-9][0-9]{0,3}$'
  AND message.metadata_json->>'directive' ~ '^[A-Z][A-Z0-9_.-]{1,79}$'
ON CONFLICT DO NOTHING;
