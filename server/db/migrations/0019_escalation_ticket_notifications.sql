-- P7-T04 durable Telegram notification intent and provider correlation.
-- The ticket remains the business authority; this table is only delivery state.

CREATE TABLE escalation_ticket_notifications (
  id UUID PRIMARY KEY,
  ticket_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  provider TEXT NOT NULL CHECK (provider = 'telegram'),
  destination_chat_id TEXT NOT NULL CHECK (destination_chat_id ~ '^-?[0-9]{1,20}$'),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 10),
  next_attempt_at TIMESTAMPTZ,
  lease_token UUID,
  lease_owner TEXT CHECK (lease_owner IS NULL OR lease_owner ~ '^[A-Za-z0-9._:-]{1,128}$'),
  lease_acquired_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  external_chat_id TEXT CHECK (external_chat_id IS NULL OR external_chat_id ~ '^-?[0-9]{1,20}$'),
  external_message_id TEXT CHECK (external_message_id IS NULL OR external_message_id ~ '^[0-9]{1,40}$'),
  sent_at TIMESTAMPTZ,
  last_error_code TEXT CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z][a-z0-9_.-]{0,99}$'),
  last_error_category TEXT CHECK (last_error_category IS NULL OR last_error_category ~ '^[a-z][a-z0-9_.-]{0,49}$'),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CHECK (updated_at >= created_at),
  CHECK (next_attempt_at IS NULL OR next_attempt_at >= created_at),
  CHECK (lease_acquired_at IS NULL OR lease_acquired_at >= created_at),
  CHECK (lease_expires_at IS NULL OR lease_acquired_at IS NOT NULL AND lease_expires_at >= lease_acquired_at),
  CHECK (sent_at IS NULL OR sent_at >= created_at),
  CHECK (
    (status = 'pending' AND lease_token IS NULL AND lease_owner IS NULL AND lease_acquired_at IS NULL AND lease_expires_at IS NULL)
    OR (status = 'sending' AND lease_token IS NOT NULL AND lease_owner IS NOT NULL AND lease_acquired_at IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (status = 'sent' AND sent_at IS NOT NULL AND external_chat_id IS NOT NULL AND external_message_id IS NOT NULL
        AND lease_token IS NULL AND lease_owner IS NULL AND lease_acquired_at IS NULL AND lease_expires_at IS NULL)
    OR (status = 'failed' AND lease_token IS NULL AND lease_owner IS NULL AND lease_acquired_at IS NULL AND lease_expires_at IS NULL)
  ),
  FOREIGN KEY (ticket_id, conversation_id)
    REFERENCES escalation_tickets(id, conversation_id) ON DELETE RESTRICT,
  UNIQUE (ticket_id, provider),
  UNIQUE (provider, external_chat_id, external_message_id)
);

CREATE INDEX idx_escalation_ticket_notifications_due
  ON escalation_ticket_notifications(status, next_attempt_at ASC, created_at ASC, id ASC)
  WHERE status IN ('pending', 'sending');
CREATE INDEX idx_escalation_ticket_notifications_ticket
  ON escalation_ticket_notifications(ticket_id, provider);
