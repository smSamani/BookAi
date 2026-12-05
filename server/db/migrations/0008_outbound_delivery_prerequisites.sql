-- Protected outbound recipient targets and durable Outbox delivery-safety state.
-- This migration is additive. Historical rows without a safe target remain non-sendable.

ALTER TABLE channel_identities
  ADD COLUMN recipient_target_ciphertext TEXT,
  ADD COLUMN recipient_target_key_version TEXT,
  ADD COLUMN recipient_target_algorithm TEXT,
  ADD COLUMN recipient_target_updated_at TIMESTAMPTZ,
  ADD CONSTRAINT channel_identity_recipient_target_length_check
    CHECK (recipient_target_ciphertext IS NULL OR char_length(recipient_target_ciphertext) BETWEEN 1 AND 8192),
  ADD CONSTRAINT channel_identity_recipient_target_version_check
    CHECK (recipient_target_key_version IS NULL OR recipient_target_key_version ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$'),
  ADD CONSTRAINT channel_identity_recipient_target_algorithm_check
    CHECK (recipient_target_algorithm IS NULL OR recipient_target_algorithm = 'aes-256-gcm'),
  ADD CONSTRAINT channel_identity_recipient_target_channel_check
    CHECK (recipient_target_ciphertext IS NULL OR channel = 'whatsapp'),
  ADD CONSTRAINT channel_identity_recipient_target_bundle_check
    CHECK (
      (recipient_target_ciphertext IS NULL
        AND recipient_target_key_version IS NULL
        AND recipient_target_algorithm IS NULL
        AND recipient_target_updated_at IS NULL)
      OR
      (recipient_target_ciphertext IS NOT NULL
        AND recipient_target_key_version IS NOT NULL
        AND recipient_target_algorithm IS NOT NULL
        AND recipient_target_updated_at IS NOT NULL)
    ),
  ADD CONSTRAINT channel_identity_recipient_target_time_check
    CHECK (recipient_target_updated_at IS NULL OR recipient_target_updated_at >= created_at);

ALTER TABLE outbox_messages
  ADD COLUMN lease_token UUID,
  ADD COLUMN lease_owner TEXT,
  ADD COLUMN lease_acquired_at TIMESTAMPTZ,
  ADD COLUMN lease_expires_at TIMESTAMPTZ,
  ADD COLUMN processing_started_at TIMESTAMPTZ,
  ADD COLUMN send_phase TEXT NOT NULL DEFAULT 'not_started';

-- Normalize historical terminal rows before adding the phase invariant. Any
-- non-reconcilable row aborts this migration without changing the schema.
UPDATE outbox_messages
SET send_phase = 'provider_accepted'
WHERE status IN ('sent', 'delivered', 'read');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM outbox_messages WHERE message_id IS NULL) THEN
    RAISE EXCEPTION '0008 requires every existing Outbox row to reference a canonical message';
  END IF;
  IF EXISTS (SELECT 1 FROM outbox_messages WHERE status = 'processing') THEN
    RAISE EXCEPTION '0008 requires existing processing Outbox rows to be reconciled before lease activation';
  END IF;
  IF EXISTS (
    SELECT message_id
    FROM outbox_messages
    WHERE status <> 'dead_letter'
    GROUP BY message_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION '0008 requires at most one active Outbox row per canonical message';
  END IF;
END
$$;

ALTER TABLE outbox_messages
  ALTER COLUMN message_id SET NOT NULL;

ALTER TABLE outbox_messages
  ADD CONSTRAINT outbox_send_phase_check
    CHECK (send_phase IN ('not_started', 'claimed', 'submission_started', 'provider_accepted', 'outcome_unknown')),
  ADD CONSTRAINT outbox_lease_owner_length_check
    CHECK (lease_owner IS NULL OR char_length(lease_owner) BETWEEN 1 AND 128),
  ADD CONSTRAINT outbox_lease_time_check
    CHECK (lease_expires_at IS NULL OR lease_acquired_at IS NOT NULL AND lease_expires_at > lease_acquired_at),
  ADD CONSTRAINT outbox_lease_state_check
    CHECK (
      (status = 'processing'
        AND lease_token IS NOT NULL
        AND lease_owner IS NOT NULL
        AND lease_acquired_at IS NOT NULL
        AND lease_expires_at IS NOT NULL
        AND processing_started_at IS NOT NULL)
      OR
      (status <> 'processing'
        AND lease_token IS NULL
        AND lease_owner IS NULL
        AND lease_acquired_at IS NULL
        AND lease_expires_at IS NULL)
    ),
  ADD CONSTRAINT outbox_status_phase_check
    CHECK (
      (status = 'pending' AND send_phase = 'not_started')
      OR (status = 'processing' AND send_phase IN ('claimed', 'submission_started'))
      OR (status IN ('sent', 'delivered', 'read') AND send_phase = 'provider_accepted')
      OR (status IN ('failed', 'dead_letter') AND send_phase IN ('not_started', 'claimed', 'submission_started', 'outcome_unknown'))
    ),
  ADD CONSTRAINT outbox_terminal_external_id_check
    CHECK (status NOT IN ('sent', 'delivered', 'read') OR external_message_id IS NOT NULL),
  ADD CONSTRAINT outbox_sent_timestamp_check
    CHECK (status NOT IN ('sent', 'delivered', 'read') OR sent_at IS NOT NULL),
  ADD CONSTRAINT outbox_delivered_timestamp_check
    CHECK (status NOT IN ('delivered', 'read') OR delivered_at IS NOT NULL),
  ADD CONSTRAINT outbox_timestamp_order_check
    CHECK (
      (sent_at IS NULL OR sent_at >= created_at)
      AND (delivered_at IS NULL OR (sent_at IS NOT NULL AND delivered_at >= sent_at))
    );

CREATE UNIQUE INDEX idx_outbox_one_active_per_message
  ON outbox_messages(message_id)
  WHERE status <> 'dead_letter';

CREATE INDEX idx_outbox_lease_expiry
  ON outbox_messages(lease_expires_at ASC, id ASC)
  WHERE status = 'processing';

CREATE OR REPLACE FUNCTION validate_outbox_canonical_message()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  canonical messages%ROWTYPE;
BEGIN
  SELECT * INTO canonical FROM messages WHERE id = NEW.message_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outbox canonical message is missing' USING ERRCODE = '23503';
  END IF;
  IF canonical.direction <> 'outbound'
    OR canonical.channel <> NEW.channel
    OR canonical.conversation_id <> NEW.conversation_id
    OR canonical.recipient_channel_identity_id IS DISTINCT FROM NEW.recipient_identity_id THEN
    RAISE EXCEPTION 'Outbox canonical message relationship is invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER outbox_canonical_message_trigger
  BEFORE INSERT OR UPDATE OF message_id, conversation_id, channel, recipient_identity_id
  ON outbox_messages
  FOR EACH ROW
  EXECUTE FUNCTION validate_outbox_canonical_message();

CREATE OR REPLACE FUNCTION protect_outbox_external_message_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.external_message_id IS NOT NULL
    AND NEW.external_message_id IS DISTINCT FROM OLD.external_message_id THEN
    RAISE EXCEPTION 'Outbox external message ID is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER outbox_external_message_id_immutable_trigger
  BEFORE UPDATE OF external_message_id
  ON outbox_messages
  FOR EACH ROW
  EXECUTE FUNCTION protect_outbox_external_message_id();
