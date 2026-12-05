-- A review is of one exact reserved booking, never a blanket generation release.
CREATE TABLE bookai_booking_review_resolutions (
  operation_id UUID PRIMARY KEY,
  source_turn_id UUID NOT NULL UNIQUE,
  source_conversation_id UUID NOT NULL,
  oversight_conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  oversight_generation BIGINT NOT NULL CHECK (oversight_generation >= 0),
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  outcome TEXT NOT NULL CHECK (outcome IN ('created','not_created')),
  booking_reference TEXT CHECK (booking_reference IS NULL OR booking_reference ~ '^ATA-[0-9]{8}-[A-Z0-9]{6}$'),
  authorization_digest TEXT NOT NULL CHECK (authorization_digest ~ '^[a-f0-9]{64}$'),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (source_turn_id,source_conversation_id) REFERENCES normalized_turns(id,conversation_id) ON DELETE RESTRICT,
  CHECK ((outcome='created')=(booking_reference IS NOT NULL))
);

-- Retain Core evidence for any reserved Telegram booking. Without this
-- invariant, missing records cannot establish a non-created fixture outcome.
CREATE FUNCTION bookai_retain_reserved_booking_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM normalized_turns turn
    JOIN conversations conversation ON conversation.id=turn.conversation_id
    JOIN channel_identities identity ON identity.id=conversation.channel_identity_id
    WHERE identity.channel='telegram' AND turn.bookai_booking_authorization_json->>'idempotencyKey'=OLD.idempotency_key
  ) THEN
    RAISE EXCEPTION 'Reserved BookAi booking evidence must be retained' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER bookai_retain_reserved_booking_evidence
  BEFORE DELETE ON booking_idempotency_records
  FOR EACH ROW EXECUTE FUNCTION bookai_retain_reserved_booking_evidence();
