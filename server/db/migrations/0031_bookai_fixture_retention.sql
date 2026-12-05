-- A hold is conservative: absence of a hold is only meaningful in a synthetic
-- fixture, never proof of production retention authorization.
CREATE TABLE bookai_retention_holds (
  conversation_id UUID PRIMARY KEY REFERENCES conversations(id) ON DELETE RESTRICT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Insert-only evidence from the isolated obsolete-checkpoint rehearsal service.
-- No checkpoint contents or personal fields are copied to the ledger.
CREATE TABLE bookai_checkpoint_retention_events (
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  consent_epoch TEXT NOT NULL,
  automation_generation TEXT NOT NULL,
  workflow_type TEXT NOT NULL CHECK (workflow_type IN ('booking','status','repair_guidance')),
  workflow_id UUID NOT NULL,
  cutoff_at TIMESTAMPTZ NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id,consent_epoch,automation_generation,workflow_type)
);
