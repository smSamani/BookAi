-- A human takeover fences old automatic work independently of customer consent.
ALTER TABLE conversations ADD COLUMN automation_generation BIGINT NOT NULL DEFAULT 0
  CHECK (automation_generation BETWEEN 0 AND 9007199254740991);

ALTER TABLE bookai_agent_workflow_states
  ADD COLUMN automation_generation TEXT NOT NULL DEFAULT '0' CHECK (automation_generation ~ '^(0|[1-9][0-9]{0,15})$'),
  DROP CONSTRAINT bookai_agent_workflow_states_pkey,
  ADD PRIMARY KEY (conversation_id, consent_epoch, automation_generation, workflow_type);

-- Centralize the generation fence so any status change through a repository
-- also invalidates prior work, not just the staff API.
CREATE FUNCTION bookai_advance_automation_generation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.automation_generation := OLD.automation_generation + 1;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER bookai_conversation_status_generation
  BEFORE UPDATE OF status ON conversations
  FOR EACH ROW EXECUTE FUNCTION bookai_advance_automation_generation();

CREATE TABLE bookai_automation_events (
  operation_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('pause','release')),
  generation_before BIGINT NOT NULL CHECK (generation_before BETWEEN 0 AND 9007199254740990),
  generation_after BIGINT NOT NULL CHECK (generation_after = generation_before + 1),
  status_before TEXT NOT NULL CHECK (status_before IN ('active','paused_for_human')),
  status_after TEXT NOT NULL CHECK (status_after IN ('active','paused_for_human')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((action='pause' AND status_before='active' AND status_after='paused_for_human')
      OR (action='release' AND status_before='paused_for_human' AND status_after='active'))
);
CREATE INDEX idx_bookai_automation_events_conversation ON bookai_automation_events(conversation_id,recorded_at DESC);
