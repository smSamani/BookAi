-- Immutable authorization evidence for an exact reviewed booking operation.
-- Route classification alone is never authorization to submit a booking.
ALTER TABLE normalized_turns ADD COLUMN bookai_booking_authorization_json JSONB
  CHECK (bookai_booking_authorization_json IS NULL OR (
    jsonb_typeof(bookai_booking_authorization_json)='object'
    AND octet_length(bookai_booking_authorization_json::text)<=4096
  ));

ALTER TABLE bookai_automation_events
  ADD COLUMN booking_review_acknowledged BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT bookai_booking_review_acknowledgment_release
    CHECK (action='release' OR NOT booking_review_acknowledged);
