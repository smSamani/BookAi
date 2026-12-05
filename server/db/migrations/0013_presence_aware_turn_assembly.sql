-- Additive PostgreSQL-authoritative multimodal turn assembly state.
-- Redis/BullMQ stores only bounded finalization wake-ups; message content stays in PostgreSQL.

CREATE TABLE normalized_turns (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  processing_batch_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting'
    CHECK (status IN ('collecting', 'ready', 'processing', 'completed', 'failed')),
  first_message_at TIMESTAMPTZ NOT NULL,
  last_message_at TIMESTAMPTZ NOT NULL,
  quiet_window_until TIMESTAMPTZ NOT NULL,
  maximum_wait_until TIMESTAMPTZ NOT NULL,
  presence_extension_until TIMESTAMPTZ,
  latest_presence_kind TEXT CHECK (latest_presence_kind IS NULL OR latest_presence_kind IN ('typing', 'recording', 'paused', 'online', 'offline')),
  latest_presence_at TIMESTAMPTZ,
  media_wait_until TIMESTAMPTZ,
  finalization_reason TEXT CHECK (finalization_reason IS NULL OR finalization_reason ~ '^[a-z][a-z0-9_.-]{0,99}$'),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  failure_code TEXT CHECK (failure_code IS NULL OR failure_code ~ '^[a-z][a-z0-9_.-]{0,199}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ready_at TIMESTAMPTZ,
  processing_started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CHECK (last_message_at >= first_message_at),
  CHECK (quiet_window_until >= last_message_at),
  CHECK (maximum_wait_until >= first_message_at),
  CHECK (presence_extension_until IS NULL OR presence_extension_until <= maximum_wait_until),
  CHECK (media_wait_until IS NULL OR media_wait_until <= maximum_wait_until),
  CHECK (status IN ('collecting', 'failed') OR ready_at IS NOT NULL),
  UNIQUE (id, conversation_id),
  UNIQUE (processing_batch_id)
);

CREATE UNIQUE INDEX idx_normalized_turns_one_collecting
  ON normalized_turns(conversation_id)
  WHERE status = 'collecting';
CREATE INDEX idx_normalized_turns_due
  ON normalized_turns(quiet_window_until ASC, maximum_wait_until ASC, id ASC)
  WHERE status = 'collecting';
CREATE INDEX idx_normalized_turns_conversation
  ON normalized_turns(conversation_id, created_at ASC, id ASC);

CREATE TABLE normalized_turn_memberships (
  normalized_turn_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  message_id UUID NOT NULL,
  message_position INTEGER NOT NULL CHECK (message_position >= 0),
  received_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (normalized_turn_id, message_id),
  UNIQUE (message_id),
  UNIQUE (normalized_turn_id, message_position),
  FOREIGN KEY (normalized_turn_id, conversation_id)
    REFERENCES normalized_turns(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT
);

CREATE INDEX idx_normalized_turn_memberships_turn
  ON normalized_turn_memberships(normalized_turn_id, message_position ASC);
CREATE INDEX idx_normalized_turn_memberships_conversation
  ON normalized_turn_memberships(conversation_id, created_at ASC, message_id ASC);

CREATE TABLE normalized_turn_parts (
  id UUID PRIMARY KEY,
  normalized_turn_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  message_id UUID,
  source_message_id UUID NOT NULL,
  sequence_number INTEGER NOT NULL CHECK (sequence_number >= 0),
  part_type TEXT NOT NULL CHECK (part_type IN (
    'text', 'voice', 'voice_transcript', 'image', 'image_description', 'document',
    'audio', 'video', 'location', 'contact', 'sticker', 'reaction', 'system', 'unknown'
  )),
  media_asset_id UUID REFERENCES media_assets(id) ON DELETE RESTRICT,
  generated_result_id UUID REFERENCES media_processing_results(id) ON DELETE RESTRICT,
  reply_to_message_id UUID,
  part_json JSONB NOT NULL CHECK (jsonb_typeof(part_json) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (normalized_turn_id, sequence_number),
  UNIQUE (message_id),
  UNIQUE (normalized_turn_id, source_message_id, part_type),
  FOREIGN KEY (normalized_turn_id, conversation_id)
    REFERENCES normalized_turns(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (source_message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT,
  FOREIGN KEY (reply_to_message_id, conversation_id)
    REFERENCES messages(id, conversation_id) ON DELETE RESTRICT,
  CHECK ((part_type IN ('voice_transcript', 'image_description')) = (generated_result_id IS NOT NULL)),
  CHECK (part_type IN ('voice_transcript', 'image_description') OR generated_result_id IS NULL),
  CHECK (message_id IS NULL OR message_id = source_message_id)
);

CREATE INDEX idx_normalized_turn_parts_turn
  ON normalized_turn_parts(normalized_turn_id, sequence_number ASC);
CREATE INDEX idx_normalized_turn_parts_source
  ON normalized_turn_parts(source_message_id, sequence_number ASC);
