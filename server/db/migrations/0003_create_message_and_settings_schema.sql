-- Current website chat plus extensible channel-neutral message and settings foundations.

CREATE TABLE messages (
  id UUID PRIMARY KEY,
  booking_id UUID REFERENCES bookings(id) ON DELETE RESTRICT,
  conversation_id UUID,
  channel TEXT NOT NULL CHECK (channel IN ('website', 'whatsapp', 'telegram', 'internal')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'media', 'voice', 'system')),
  sender_role TEXT CHECK (sender_role IS NULL OR sender_role IN ('customer', 'technician', 'admin', 'system')),
  sender_identity_ref TEXT,
  recipient_identity_ref TEXT,
  sender_label TEXT,
  body TEXT NOT NULL CHECK (char_length(body) <= 10000),
  external_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'queued', 'sent', 'delivered', 'failed', 'read')),
  dedupe_key TEXT,
  reply_to_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel, external_message_id),
  UNIQUE (channel, dedupe_key)
);

CREATE TABLE admin_settings (
  setting_key TEXT PRIMARY KEY CHECK (setting_key ~ '^[a-z][a-z0-9_.-]{0,127}$'),
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  value_type TEXT NOT NULL CHECK (value_type IN ('string', 'number', 'boolean', 'object', 'array', 'null')),
  is_secret_reference BOOLEAN NOT NULL DEFAULT FALSE,
  secret_reference TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  CHECK (
    (is_secret_reference = FALSE AND secret_reference IS NULL)
    OR (is_secret_reference = TRUE AND secret_reference ~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,255}$')
  ),
  CHECK (is_secret_reference = FALSE OR value_json = '{}'::jsonb)
);

CREATE INDEX idx_messages_booking_time ON messages(booking_id, created_at ASC);
CREATE INDEX idx_messages_conversation_time ON messages(conversation_id, created_at ASC);
CREATE INDEX idx_messages_status_time ON messages(status, created_at ASC);
CREATE INDEX idx_messages_sender_identity ON messages(sender_identity_ref);
CREATE INDEX idx_admin_settings_updated ON admin_settings(updated_at DESC);
