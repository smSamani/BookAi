-- Separate audited manual delivery authority during human takeover.
CREATE TABLE bookai_human_replies (
  operation_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  message_id UUID NOT NULL UNIQUE,
  outbox_id UUID NOT NULL UNIQUE REFERENCES outbox_messages(id) ON DELETE RESTRICT,
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  consent_epoch TEXT NOT NULL CHECK (consent_epoch ~ '^[1-9][0-9]{0,15}$'),
  automation_generation TEXT NOT NULL CHECK (automation_generation ~ '^(0|[1-9][0-9]{0,15})$'),
  text_digest TEXT NOT NULL CHECK (text_digest ~ '^[a-f0-9]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (message_id,conversation_id) REFERENCES messages(id,conversation_id) ON DELETE RESTRICT
);
