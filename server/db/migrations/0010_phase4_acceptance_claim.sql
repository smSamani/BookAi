-- Durable one-shot Phase 4 acceptance claim. The claim references only
-- internal messaging identifiers; external channel identities stay protected
-- by the existing channel-identity boundary.

CREATE TABLE phase4_acceptance_runs (
  id UUID PRIMARY KEY,
  run_key TEXT NOT NULL UNIQUE
    CHECK (run_key ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  status TEXT NOT NULL
    CHECK (status IN ('armed', 'claimed', 'response_created', 'completed')),
  claimed_channel_identity_id UUID REFERENCES channel_identities(id) ON DELETE RESTRICT,
  claimed_conversation_id UUID REFERENCES conversations(id) ON DELETE RESTRICT,
  response_outbox_id UUID REFERENCES outbox_messages(id) ON DELETE RESTRICT,
  claimed_at TIMESTAMPTZ,
  response_created_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((claimed_channel_identity_id IS NULL) = (claimed_conversation_id IS NULL)),
  CHECK (status = 'armed' OR (claimed_channel_identity_id IS NOT NULL AND claimed_conversation_id IS NOT NULL)),
  CHECK ((response_outbox_id IS NULL) = (response_created_at IS NULL)),
  CHECK (status IN ('armed', 'claimed') OR response_outbox_id IS NOT NULL),
  CHECK (status = 'completed' OR completed_at IS NULL),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
  CHECK (claimed_at IS NULL OR claimed_at >= created_at),
  CHECK (response_created_at IS NULL OR response_created_at >= created_at),
  CHECK (completed_at IS NULL OR completed_at >= created_at)
);

CREATE UNIQUE INDEX idx_phase4_acceptance_one_active_run
  ON phase4_acceptance_runs ((1))
  WHERE status IN ('armed', 'claimed', 'response_created');

CREATE INDEX idx_phase4_acceptance_claimed_identity
  ON phase4_acceptance_runs(claimed_channel_identity_id)
  WHERE claimed_channel_identity_id IS NOT NULL;

CREATE INDEX idx_phase4_acceptance_response_outbox
  ON phase4_acceptance_runs(response_outbox_id)
  WHERE response_outbox_id IS NOT NULL;
