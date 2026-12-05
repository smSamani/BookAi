-- P7-T01 durable escalation ticket identity and state foundation.
-- No policy, notification, admin-reply, or customer-delivery behavior is encoded here.

CREATE TABLE escalation_tickets (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  source_turn_id UUID NOT NULL,
  source_workflow_id UUID,
  source_run_id UUID,
  category TEXT NOT NULL CHECK (category IN ('unknown', 'human_help', 'unsupported')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'notified', 'answered', 'delivery_pending', 'completed', 'cancelled', 'expired', 'failed')),
  schema_version TEXT NOT NULL CHECK (schema_version = 'escalation-ticket-v1'),
  state_machine_version TEXT NOT NULL CHECK (state_machine_version = 'escalation-state-machine-v1'),
  state_version INTEGER NOT NULL DEFAULT 1 CHECK (state_version >= 1),
  create_operation_id UUID NOT NULL UNIQUE,
  create_operation_fingerprint TEXT NOT NULL CHECK (create_operation_fingerprint ~ '^[0-9a-f]{64}$'),
  question_fingerprint TEXT NOT NULL CHECK (question_fingerprint ~ '^[0-9a-f]{64}$'),
  safe_context_json JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(safe_context_json) = 'object' AND pg_column_size(safe_context_json) <= 2048),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  notified_at TIMESTAMPTZ,
  answered_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  expired_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  CHECK (updated_at >= created_at),
  CHECK (notified_at IS NULL OR notified_at >= created_at),
  CHECK (answered_at IS NULL OR answered_at >= created_at),
  CHECK (completed_at IS NULL OR completed_at >= created_at),
  CHECK (cancelled_at IS NULL OR cancelled_at >= created_at),
  CHECK (expired_at IS NULL OR expired_at >= created_at),
  CHECK (failed_at IS NULL OR failed_at >= created_at),
  CHECK (expires_at IS NULL OR expires_at >= created_at),
  CHECK (
    status = 'pending'
    OR status = 'notified' AND notified_at IS NOT NULL
    OR status = 'answered' AND answered_at IS NOT NULL
    OR status = 'delivery_pending' AND answered_at IS NOT NULL
    OR status = 'completed' AND completed_at IS NOT NULL
    OR status = 'cancelled' AND cancelled_at IS NOT NULL
    OR status = 'expired' AND expired_at IS NOT NULL
    OR status = 'failed' AND failed_at IS NOT NULL
  ),
  UNIQUE (id, conversation_id),
  FOREIGN KEY (source_turn_id, conversation_id)
    REFERENCES normalized_turns(id, conversation_id) ON DELETE RESTRICT
);

CREATE INDEX idx_escalation_tickets_conversation_created
  ON escalation_tickets(conversation_id, created_at ASC, id ASC);
CREATE INDEX idx_escalation_tickets_conversation_status
  ON escalation_tickets(conversation_id, status, updated_at DESC, id ASC);
CREATE INDEX idx_escalation_tickets_source_turn
  ON escalation_tickets(source_turn_id);

CREATE TABLE escalation_ticket_events (
  id UUID PRIMARY KEY,
  ticket_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  operation_id UUID NOT NULL UNIQUE,
  operation_fingerprint TEXT NOT NULL CHECK (operation_fingerprint ~ '^[0-9a-f]{64}$'),
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'transitioned')),
  action TEXT CHECK (action IS NULL OR action IN (
    'mark_notified', 'accept_answer', 'begin_delivery', 'complete_delivery',
    'mark_failed', 'retry_delivery', 'cancel', 'expire'
  )),
  previous_status TEXT CHECK (previous_status IS NULL OR previous_status IN (
    'pending', 'notified', 'answered', 'delivery_pending', 'completed', 'cancelled', 'expired', 'failed'
  )),
  current_status TEXT NOT NULL CHECK (current_status IN (
    'pending', 'notified', 'answered', 'delivery_pending', 'completed', 'cancelled', 'expired', 'failed'
  )),
  state_version INTEGER NOT NULL CHECK (state_version >= 1),
  occurred_at TIMESTAMPTZ NOT NULL,
  CHECK (
    (event_type = 'created' AND action IS NULL AND previous_status IS NULL AND current_status = 'pending' AND state_version = 1)
    OR (event_type = 'transitioned' AND action IS NOT NULL AND previous_status IS NOT NULL)
  ),
  FOREIGN KEY (ticket_id, conversation_id)
    REFERENCES escalation_tickets(id, conversation_id) ON DELETE RESTRICT,
  UNIQUE (ticket_id, state_version)
);

CREATE INDEX idx_escalation_ticket_events_ticket
  ON escalation_ticket_events(ticket_id, state_version ASC, id ASC);
