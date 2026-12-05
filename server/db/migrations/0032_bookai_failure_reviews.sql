-- Safe operational projection shared by the read view and review command.
-- Revision describes the exact observed state, not authorization or retry.
CREATE VIEW bookai_operation_failures AS
SELECT failures.*, to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  || ':' || state || ':' || category AS revision
FROM (
        SELECT 'turn' AS kind,turn.id AS record_id,turn.conversation_id,turn.status AS state,turn.updated_at,
          CASE turn.failure_code WHEN 'consent_scope_blocked' THEN 'consent_or_takeover'
            WHEN 'booking_resolution_required' THEN 'booking_review_required'
            WHEN 'bookai_attempts_exhausted' THEN 'execution_exhausted' ELSE 'turn_failure' END AS category
        FROM normalized_turns turn JOIN conversations conversation ON conversation.id=turn.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram' WHERE turn.status='failed'
        UNION ALL
        SELECT 'outbox',outbox.id,outbox.conversation_id,outbox.status,outbox.updated_at,
          CASE WHEN outbox.send_phase='outcome_unknown' THEN 'ambiguous_submission' ELSE 'delivery_failure' END
        FROM outbox_messages outbox WHERE outbox.channel='telegram' AND outbox.status IN ('failed','dead_letter')
        UNION ALL
        SELECT 'media',job.id,message.conversation_id,job.status,job.updated_at,'media_failure'
        FROM media_processing_jobs job JOIN media_assets asset ON asset.id=job.media_asset_id
        JOIN messages message ON message.id=asset.message_id AND message.channel='telegram'
        WHERE job.status IN ('failed','dead_letter')
        UNION ALL
        SELECT 'escalation',ticket.id,ticket.conversation_id,ticket.status,ticket.updated_at,'operator_failure'
        FROM escalation_tickets ticket JOIN conversations conversation ON conversation.id=ticket.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        WHERE ticket.status='failed'
        UNION ALL
        SELECT 'operator_notification',notice.id,notice.conversation_id,notice.status,notice.updated_at,'operator_failure'
        FROM escalation_ticket_notifications notice JOIN conversations conversation ON conversation.id=notice.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        WHERE notice.status='failed'
) failures;

CREATE TABLE bookai_failure_reviews (
  operation_id UUID PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('turn','outbox','media','escalation','operator_notification')),
  record_id UUID NOT NULL,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE RESTRICT,
  revision TEXT NOT NULL CHECK (char_length(revision) BETWEEN 1 AND 128),
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(kind,record_id,revision)
);
