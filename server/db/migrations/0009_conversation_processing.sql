-- Durable conversation-processing batches preserve every inbound message while
-- making a future Agent turn recoverable without using Redis as the record.

CREATE TABLE conversation_processing_batches (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'ready_for_agent', 'failed')),
  processor_version TEXT NOT NULL DEFAULT 'p4-t08-placeholder'
    CHECK (processor_version ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  first_message_id UUID NOT NULL,
  last_message_id UUID NOT NULL,
  message_count INTEGER NOT NULL CHECK (message_count BETWEEN 1 AND 500),
  first_received_at TIMESTAMPTZ NOT NULL,
  last_received_at TIMESTAMPTZ NOT NULL,
  batch_cutoff_at TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 100),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claim_owner TEXT,
  claimed_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  failure_code TEXT CHECK (failure_code IS NULL OR failure_code ~ '^[a-z][a-z0-9_.-]{0,199}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (id, conversation_id),
  FOREIGN KEY (first_message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (last_message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT,
  CHECK (last_received_at >= first_received_at),
  CHECK (batch_cutoff_at >= last_received_at),
  CHECK ((status = 'ready_for_agent') = (completed_at IS NOT NULL)),
  CHECK ((claim_owner IS NULL) = (claimed_at IS NULL AND lease_expires_at IS NULL)),
  CHECK (status = 'processing' OR claim_owner IS NULL)
);

CREATE UNIQUE INDEX idx_conversation_processing_active
  ON conversation_processing_batches(conversation_id)
  WHERE status = 'processing';
CREATE INDEX idx_conversation_processing_available
  ON conversation_processing_batches(available_at ASC, created_at ASC, id ASC)
  WHERE status IN ('processing', 'failed');
CREATE INDEX idx_conversation_processing_conversation
  ON conversation_processing_batches(conversation_id, created_at DESC, id DESC);
CREATE INDEX idx_conversation_processing_ready
  ON conversation_processing_batches(status, completed_at ASC, id ASC)
  WHERE status = 'ready_for_agent';

CREATE TABLE conversation_processing_batch_messages (
  batch_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  message_id UUID NOT NULL,
  message_position INTEGER NOT NULL CHECK (message_position >= 0),
  received_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (batch_id, message_id),
  UNIQUE (message_id),
  UNIQUE (batch_id, message_position),
  FOREIGN KEY (batch_id, conversation_id)
    REFERENCES conversation_processing_batches(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT
);

CREATE INDEX idx_conversation_processing_batch_messages_batch
  ON conversation_processing_batch_messages(batch_id, message_position ASC);
CREATE INDEX idx_conversation_processing_batch_messages_unassigned
  ON messages(conversation_id, created_at ASC, id ASC)
  WHERE direction = 'inbound' AND status IN ('received', 'pending');
