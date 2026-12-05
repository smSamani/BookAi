-- P7-T03 deterministic deduplication for unresolved tickets.
-- Existing active duplicates must be reconciled before this constraint can be applied.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM escalation_tickets
    WHERE status IN ('pending', 'notified', 'answered', 'delivery_pending')
    GROUP BY conversation_id, category, question_fingerprint
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'P7-T03 deduplication requires reconciliation of existing active escalation duplicates';
  END IF;
END $$;

CREATE UNIQUE INDEX escalation_tickets_active_question_dedup_idx
  ON escalation_tickets (conversation_id, category, question_fingerprint)
  WHERE status IN ('pending', 'notified', 'answered', 'delivery_pending');
