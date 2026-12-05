-- P6-T05 explicit booking-draft lifecycle. This migration is additive and preserves 0014.

ALTER TABLE booking_drafts
  ADD COLUMN restarted_from_draft_id UUID REFERENCES booking_drafts(id) ON DELETE RESTRICT;

ALTER TABLE booking_drafts
  DROP CONSTRAINT IF EXISTS booking_drafts_status_check,
  DROP CONSTRAINT IF EXISTS booking_drafts_check;

ALTER TABLE booking_drafts
  ADD CONSTRAINT booking_drafts_status_check
    CHECK (status IN ('active', 'paused', 'expired', 'completed', 'cancelled')),
  ADD CONSTRAINT booking_drafts_resumable_expiry_check
    CHECK (status NOT IN ('active', 'paused') OR expires_at > last_activity_at),
  ADD CONSTRAINT booking_drafts_restart_not_self_check
    CHECK (restarted_from_draft_id IS NULL OR restarted_from_draft_id <> id);

DROP INDEX idx_booking_drafts_one_active_per_conversation;
CREATE UNIQUE INDEX idx_booking_drafts_one_resumable_per_conversation
  ON booking_drafts(conversation_id)
  WHERE status IN ('active', 'paused');

DROP INDEX idx_booking_drafts_expiry;
CREATE INDEX idx_booking_drafts_expiry
  ON booking_drafts(expires_at ASC, id ASC)
  WHERE status IN ('active', 'paused');

CREATE UNIQUE INDEX idx_booking_drafts_one_restart_child
  ON booking_drafts(restarted_from_draft_id)
  WHERE restarted_from_draft_id IS NOT NULL;
