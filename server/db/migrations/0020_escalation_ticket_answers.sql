-- P7-T05 durable, bounded Telegram admin answers.
-- The answer row is created in the same transaction as notified -> answered.

CREATE TABLE escalation_ticket_answers (
  id UUID PRIMARY KEY,
  ticket_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  notification_id UUID NOT NULL REFERENCES escalation_ticket_notifications(id) ON DELETE RESTRICT,
  source TEXT NOT NULL CHECK (source = 'telegram_admin'),
  provider TEXT NOT NULL CHECK (provider = 'telegram'),
  external_update_id TEXT NOT NULL CHECK (external_update_id ~ '^[0-9]{1,40}$'),
  external_chat_id TEXT NOT NULL CHECK (external_chat_id ~ '^-?[0-9]{1,20}$'),
  external_message_id TEXT NOT NULL CHECK (external_message_id ~ '^[0-9]{1,40}$'),
  external_reply_to_message_id TEXT NOT NULL CHECK (external_reply_to_message_id ~ '^[0-9]{1,40}$'),
  external_user_id TEXT NOT NULL CHECK (external_user_id ~ '^[0-9]{1,40}$'),
  answer_text TEXT NOT NULL CHECK (char_length(answer_text) BETWEEN 1 AND 4000),
  answer_fingerprint TEXT NOT NULL CHECK (answer_fingerprint ~ '^[0-9a-f]{64}$'),
  schema_version TEXT NOT NULL CHECK (schema_version = 'escalation-admin-answer-v1'),
  created_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (ticket_id, conversation_id)
    REFERENCES escalation_tickets(id, conversation_id) ON DELETE RESTRICT,
  UNIQUE (ticket_id),
  UNIQUE (provider, external_update_id),
  UNIQUE (provider, external_chat_id, external_message_id)
);

CREATE INDEX idx_escalation_ticket_answers_notification
  ON escalation_ticket_answers(notification_id);
CREATE INDEX idx_escalation_ticket_answers_ticket_created
  ON escalation_ticket_answers(ticket_id, created_at ASC, id ASC);
