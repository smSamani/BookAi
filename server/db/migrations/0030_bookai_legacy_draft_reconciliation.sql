-- Telegram uses the consent/generation-scoped SDK checkpoint as its sole draft
-- authority. Historical legacy payloads are retained, never imported or resumed.
UPDATE booking_drafts draft
SET status='expired', draft_version=draft_version+1,
    updated_at=GREATEST(draft.updated_at, now()),
    expires_at=LEAST(draft.expires_at, now())
FROM conversations conversation JOIN channel_identities identity
  ON identity.id=conversation.channel_identity_id
WHERE draft.conversation_id=conversation.id AND identity.channel='telegram'
  AND draft.status IN ('active','paused');

CREATE FUNCTION bookai_fence_legacy_telegram_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN
    IF EXISTS (SELECT 1 FROM conversations c JOIN channel_identities i ON i.id=c.channel_identity_id
      WHERE c.id=OLD.conversation_id AND i.channel='telegram') THEN
      RAISE EXCEPTION 'Telegram legacy drafts are read-only' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM conversations c JOIN channel_identities i ON i.id=c.channel_identity_id
    WHERE c.id=NEW.conversation_id AND i.channel='telegram') THEN
    RAISE EXCEPTION 'Telegram legacy drafts are read-only' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bookai_fence_legacy_telegram_draft
  BEFORE INSERT OR UPDATE OR DELETE ON booking_drafts
  FOR EACH ROW EXECUTE FUNCTION bookai_fence_legacy_telegram_draft();

-- Metadata-only projection; scope match is not booking authorization.
-- updated_at is persisted from the validated workflow state.updatedAt, not the save clock.
-- Runtime still checks the exact source turn, current notice and review proof.
CREATE VIEW bookai_booking_draft_summary AS
SELECT state.conversation_id, state.workflow_id, state.consent_epoch,
       state.automation_generation, state.last_turn_id, state.updated_at,
       state.updated_at + interval '24 hours' AS inactivity_deadline,
       state.state_json->>'status' AS workflow_status,
       COALESCE(conversation.status='active' AND consent.status='granted'
         AND consent.last_command_sequence::text=state.consent_epoch
         AND conversation.automation_generation::text=state.automation_generation,false) AS scope_matches,
       consent.notice_version
FROM bookai_agent_workflow_states state
JOIN conversations conversation ON conversation.id=state.conversation_id
JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
LEFT JOIN telegram_customer_consents consent ON consent.identity_id=identity.id
WHERE state.workflow_type='booking';
