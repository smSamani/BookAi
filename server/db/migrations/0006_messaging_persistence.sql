-- Durable channel identities, conversations, inbound events, and outbox records.
-- The existing messages table remains the Repair Chat and channel-neutral message store.

CREATE TABLE channel_identities (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'web')),
  external_user_id_hash TEXT NOT NULL CHECK (external_user_id_hash ~ '^[0-9a-f]{64}$'),
  external_user_id_protected TEXT CHECK (external_user_id_protected IS NULL OR char_length(external_user_id_protected) <= 4096),
  channel_metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(channel_metadata_json) = 'object'),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (verified_at IS NULL OR verified_at >= created_at),
  CHECK (last_seen_at >= created_at),
  UNIQUE (channel, external_user_id_hash),
  UNIQUE (id, customer_id),
  UNIQUE (id, channel)
);

CREATE INDEX idx_channel_identities_customer_channel
  ON channel_identities(customer_id, channel, last_seen_at DESC);

CREATE TABLE conversations (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  channel_identity_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused_for_human', 'closed', 'blocked')),
  language TEXT CHECK (language IS NULL OR char_length(language) BETWEEN 2 AND 16),
  active_intent TEXT CHECK (active_intent IS NULL OR char_length(active_intent) <= 160),
  last_inbound_at TIMESTAMPTZ,
  last_outbound_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CHECK (updated_at >= created_at),
  CHECK (last_inbound_at IS NULL OR last_inbound_at >= created_at),
  CHECK (last_outbound_at IS NULL OR last_outbound_at >= created_at),
  UNIQUE (id, customer_id),
  FOREIGN KEY (channel_identity_id, customer_id)
    REFERENCES channel_identities(id, customer_id)
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX idx_conversations_one_open_per_identity
  ON conversations(channel_identity_id)
  WHERE status IN ('active', 'paused_for_human');
CREATE INDEX idx_conversations_customer_updated
  ON conversations(customer_id, updated_at DESC);
CREATE INDEX idx_conversations_identity_updated
  ON conversations(channel_identity_id, updated_at DESC);

ALTER TABLE messages
  DROP CONSTRAINT IF EXISTS messages_channel_check,
  DROP CONSTRAINT IF EXISTS messages_status_check,
  ADD COLUMN IF NOT EXISTS content_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS sender_type TEXT,
  ADD COLUMN IF NOT EXISTS text_protected TEXT,
  ADD COLUMN IF NOT EXISTS sanitized_text TEXT,
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS failure_code TEXT,
  ADD COLUMN IF NOT EXISTS metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS sender_channel_identity_id UUID,
  ADD COLUMN IF NOT EXISTS recipient_channel_identity_id UUID,
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

UPDATE messages
SET content_type = message_type
WHERE content_type IS NULL OR content_type = 'text' AND message_type <> 'text';

UPDATE messages
SET sender_type = CASE
  WHEN sender_role = 'customer' THEN 'customer'
  WHEN sender_role IN ('technician', 'admin') THEN 'staff'
  WHEN sender_role = 'system' THEN 'system'
  ELSE 'system'
END
WHERE sender_type IS NULL;

UPDATE messages
SET sanitized_text = body
WHERE sanitized_text IS NULL;

UPDATE messages
SET sent_at = COALESCE(sent_at, created_at)
WHERE status IN ('sent', 'delivered', 'read');

UPDATE messages
SET delivered_at = COALESCE(delivered_at, created_at)
WHERE status IN ('delivered', 'read');

ALTER TABLE messages
  ALTER COLUMN sender_type SET NOT NULL,
  ADD CONSTRAINT messages_channel_check CHECK (channel IN ('website', 'web', 'whatsapp', 'telegram', 'internal')),
  ADD CONSTRAINT messages_status_check CHECK (status IN ('received', 'pending', 'processing', 'queued', 'sent', 'delivered', 'read', 'failed', 'dead_letter')),
  ADD CONSTRAINT messages_content_type_check CHECK (content_type IN ('text', 'voice', 'image', 'document', 'location', 'system', 'unsupported', 'media')),
  ADD CONSTRAINT messages_sender_type_check CHECK (sender_type IN ('customer', 'staff', 'agent', 'system', 'channel')),
  ADD CONSTRAINT messages_text_protected_length_check CHECK (text_protected IS NULL OR char_length(text_protected) <= 10000),
  ADD CONSTRAINT messages_sanitized_text_length_check CHECK (sanitized_text IS NULL OR char_length(sanitized_text) <= 10000),
  ADD CONSTRAINT messages_media_id_length_check CHECK (media_id IS NULL OR char_length(media_id) <= 512),
  ADD CONSTRAINT messages_failure_code_length_check CHECK (failure_code IS NULL OR char_length(failure_code) <= 200),
  ADD CONSTRAINT messages_metadata_object_check CHECK (jsonb_typeof(metadata_json) = 'object'),
  ADD CONSTRAINT messages_sent_at_check CHECK (status IN ('received', 'pending', 'processing', 'queued', 'failed', 'dead_letter') OR sent_at IS NOT NULL),
  ADD CONSTRAINT messages_delivered_at_check CHECK (status NOT IN ('delivered', 'read') OR delivered_at IS NOT NULL),
  ADD CONSTRAINT messages_delivery_timestamp_order_check CHECK (delivered_at IS NULL OR sent_at IS NOT NULL AND delivered_at >= sent_at);

ALTER TABLE messages
  ADD CONSTRAINT messages_conversation_fk
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE RESTRICT,
  ADD CONSTRAINT messages_sender_identity_fk
    FOREIGN KEY (sender_channel_identity_id) REFERENCES channel_identities(id) ON DELETE RESTRICT,
  ADD CONSTRAINT messages_recipient_identity_fk
    FOREIGN KEY (recipient_channel_identity_id) REFERENCES channel_identities(id) ON DELETE RESTRICT,
  ADD CONSTRAINT messages_id_conversation_unique UNIQUE (id, conversation_id),
  ADD CONSTRAINT messages_reply_conversation_fk
    FOREIGN KEY (reply_to_message_id, conversation_id)
    REFERENCES messages(id, conversation_id)
    ON DELETE RESTRICT;

CREATE INDEX idx_messages_conversation_created
  ON messages(conversation_id, created_at ASC, id ASC);
CREATE INDEX idx_messages_external_lookup
  ON messages(channel, external_message_id)
  WHERE external_message_id IS NOT NULL;
CREATE INDEX idx_messages_pending_delivery
  ON messages(status, created_at ASC)
  WHERE status IN ('pending', 'processing', 'queued', 'failed', 'dead_letter');
CREATE INDEX idx_messages_sender_channel_identity
  ON messages(sender_channel_identity_id, created_at DESC)
  WHERE sender_channel_identity_id IS NOT NULL;

CREATE TABLE inbound_events (
  id UUID PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'web')),
  external_event_id TEXT,
  payload_hash TEXT NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  payload_protected TEXT CHECK (payload_protected IS NULL OR char_length(payload_protected) <= 65536),
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'processed', 'failed', 'dead_letter')),
  message_id UUID REFERENCES messages(id) ON DELETE RESTRICT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  failure_code TEXT CHECK (failure_code IS NULL OR char_length(failure_code) <= 200),
  CHECK (external_event_id IS NULL OR char_length(external_event_id) BETWEEN 1 AND 512),
  CHECK ((processing_status IN ('processed', 'dead_letter')) = (processed_at IS NOT NULL)),
  CHECK (processing_status IN ('pending', 'processing') OR failure_code IS NOT NULL OR processing_status IN ('processed', 'dead_letter'))
);

CREATE UNIQUE INDEX idx_inbound_events_external_unique
  ON inbound_events(channel, external_event_id)
  WHERE external_event_id IS NOT NULL;
CREATE INDEX idx_inbound_events_processing
  ON inbound_events(processing_status, received_at ASC);
CREATE INDEX idx_inbound_events_message
  ON inbound_events(message_id)
  WHERE message_id IS NOT NULL;

CREATE TABLE outbox_messages (
  id UUID PRIMARY KEY,
  message_id UUID REFERENCES messages(id) ON DELETE RESTRICT,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'web')),
  recipient_identity_id UUID NOT NULL,
  content_json JSONB NOT NULL CHECK (jsonb_typeof(content_json) = 'object'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9:._~-]{0,255}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead_letter')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 100),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  external_message_id TEXT,
  last_error TEXT CHECK (last_error IS NULL OR char_length(last_error) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  FOREIGN KEY (recipient_identity_id, channel)
    REFERENCES channel_identities(id, channel)
    ON DELETE RESTRICT,
  FOREIGN KEY (message_id, conversation_id)
    REFERENCES messages(id, conversation_id)
    ON DELETE RESTRICT,
  CHECK (updated_at >= created_at),
  CHECK (delivered_at IS NULL OR sent_at IS NOT NULL),
  CHECK (status IN ('pending', 'processing', 'failed', 'dead_letter') OR sent_at IS NOT NULL)
);

CREATE UNIQUE INDEX idx_outbox_external_message_unique
  ON outbox_messages(channel, external_message_id)
  WHERE external_message_id IS NOT NULL;
CREATE INDEX idx_outbox_available
  ON outbox_messages(available_at ASC, created_at ASC, id ASC)
  WHERE status IN ('pending', 'failed');
CREATE INDEX idx_outbox_conversation_created
  ON outbox_messages(conversation_id, created_at ASC);
CREATE INDEX idx_outbox_status_updated
  ON outbox_messages(status, updated_at DESC);
