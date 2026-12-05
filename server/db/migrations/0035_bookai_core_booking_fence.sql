-- Permanent Core-owned negative evidence. A fenced key can never start a
-- booking or expire. The unique key also serializes against uncommitted Core work.
ALTER TABLE booking_idempotency_records
  DROP CONSTRAINT booking_idempotency_records_status_check,
  ADD CONSTRAINT booking_idempotency_records_status_check CHECK (status IN ('processing','completed','failed','fenced')),
  ADD CONSTRAINT bookai_core_fence_shape CHECK (status <> 'fenced' OR (
    booking_id IS NULL AND booking_reference IS NULL AND response_payload IS NULL
    AND expires_at IS NULL AND failure_code IS NOT DISTINCT FROM 'bookai_reservation_fenced'
  ));

CREATE FUNCTION bookai_preserve_core_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='fenced' THEN
    RAISE EXCEPTION 'Core booking fence is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bookai_preserve_core_fence BEFORE UPDATE OR DELETE ON booking_idempotency_records
  FOR EACH ROW EXECUTE FUNCTION bookai_preserve_core_fence();

-- Preserve pre-M14 review history, but legacy noncreation without permanent
-- Core evidence cannot release a hold and must be reviewed again.
ALTER TABLE bookai_booking_review_resolutions
  ADD COLUMN core_fence_record_id UUID REFERENCES booking_idempotency_records(id) ON DELETE RESTRICT,
  DROP CONSTRAINT bookai_booking_review_resolutions_source_turn_id_key,
  ADD CONSTRAINT bookai_review_requires_core_fence CHECK (
    (outcome='created' AND core_fence_record_id IS NULL) OR
    (outcome='not_created' AND core_fence_record_id IS NOT NULL)
  ) NOT VALID;

CREATE UNIQUE INDEX bookai_one_verified_booking_review
  ON bookai_booking_review_resolutions(source_turn_id)
  WHERE outcome='created' OR core_fence_record_id IS NOT NULL;
