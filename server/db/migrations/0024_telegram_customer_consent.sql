-- Add the independent Telegram customer channel without rewriting historical migrations.
ALTER TABLE channel_identities
  DROP CONSTRAINT channel_identity_recipient_target_channel_check,
  ADD CONSTRAINT channel_identity_recipient_target_channel_check
    CHECK (recipient_target_ciphertext IS NULL OR channel IN ('whatsapp', 'telegram'));

CREATE TABLE telegram_customer_consents (
  identity_id UUID PRIMARY KEY,
  channel TEXT NOT NULL DEFAULT 'telegram' CHECK (channel = 'telegram'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'granted', 'withdrawn')),
  notice_version TEXT NOT NULL CHECK (char_length(notice_version) BETWEEN 1 AND 64),
  notice_outbox_id UUID REFERENCES outbox_messages(id) ON DELETE RESTRICT,
  last_command_sequence BIGINT NOT NULL CHECK (last_command_sequence >= 1),
  updated_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (identity_id, channel) REFERENCES channel_identities(id, channel) ON DELETE RESTRICT,
  CHECK (status = 'withdrawn' OR notice_outbox_id IS NOT NULL)
);

CREATE TABLE telegram_customer_consent_events (
  inbound_event_id UUID PRIMARY KEY REFERENCES inbound_events(id) ON DELETE RESTRICT,
  identity_id UUID NOT NULL REFERENCES telegram_customer_consents(identity_id) ON DELETE RESTRICT,
  command TEXT NOT NULL CHECK (command IN ('start', 'consent', 'stop', 'notice')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'granted', 'withdrawn')),
  notice_version TEXT NOT NULL CHECK (char_length(notice_version) BETWEEN 1 AND 64),
  message_sequence BIGINT NOT NULL CHECK (message_sequence >= 1),
  recorded_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_telegram_consent_event_identity
  ON telegram_customer_consent_events(identity_id, recorded_at DESC);


-- Retain the opt-in notice's exact private-chat sequence, never a raw chat ID.
ALTER TABLE outbox_messages
  ADD COLUMN provider_message_sequence BIGINT,
  ADD CONSTRAINT outbox_provider_sequence_check CHECK (
    provider_message_sequence IS NULL OR (channel = 'telegram' AND provider_message_sequence BETWEEN 1 AND 9007199254740991)
  );
