-- P7-T08 reminder occurrences and indexed time-policy candidates.
-- Existing P7-T04 rows remain initial notifications with ordinal zero.

ALTER TABLE escalation_ticket_notifications
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'initial',
  ADD COLUMN reminder_ordinal INTEGER NOT NULL DEFAULT 0;

ALTER TABLE escalation_ticket_notifications
  ADD CONSTRAINT escalation_ticket_notifications_kind_check
    CHECK (kind IN ('initial', 'reminder')),
  ADD CONSTRAINT escalation_ticket_notifications_reminder_ordinal_check
    CHECK (
      (kind = 'initial' AND reminder_ordinal = 0)
      OR (kind = 'reminder' AND reminder_ordinal BETWEEN 1 AND 10)
    );

ALTER TABLE escalation_ticket_notifications
  DROP CONSTRAINT escalation_ticket_notifications_ticket_id_provider_key,
  ADD CONSTRAINT escalation_ticket_notifications_occurrence_unique
    UNIQUE (ticket_id, provider, kind, reminder_ordinal);

CREATE INDEX idx_escalation_ticket_notifications_policy_occurrence
  ON escalation_ticket_notifications(ticket_id, provider, kind, reminder_ordinal);

CREATE INDEX idx_escalation_tickets_time_policy
  ON escalation_tickets(status, created_at ASC, id ASC)
  WHERE status IN ('pending', 'notified');
