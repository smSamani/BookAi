-- Agent SDK orchestration owns no business records. These scoped checkpoints
-- persist deterministic workflow state by consent grant, preventing revival of old work.
CREATE TABLE bookai_agent_workflow_states (
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  consent_epoch TEXT NOT NULL CHECK (consent_epoch ~ '^[1-9][0-9]{0,15}$'),
  workflow_type TEXT NOT NULL CHECK (workflow_type IN ('booking','status','repair_guidance')),
  workflow_id UUID NOT NULL,
  state_json JSONB NOT NULL CHECK (jsonb_typeof(state_json) = 'object' AND octet_length(state_json::text) <= 131072),
  last_turn_id UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (conversation_id, consent_epoch, workflow_type),
  FOREIGN KEY (last_turn_id, conversation_id) REFERENCES normalized_turns(id, conversation_id) ON DELETE RESTRICT
);

ALTER TABLE normalized_turns
  ADD COLUMN bookai_attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (bookai_attempt_count BETWEEN 0 AND 3),
  ADD COLUMN bookai_route_json JSONB CHECK (bookai_route_json IS NULL OR (jsonb_typeof(bookai_route_json) = 'object' AND octet_length(bookai_route_json::text) <= 16384)),
  ADD COLUMN bookai_result_json JSONB CHECK (bookai_result_json IS NULL OR (jsonb_typeof(bookai_result_json) = 'object' AND octet_length(bookai_result_json::text) <= 131072));
