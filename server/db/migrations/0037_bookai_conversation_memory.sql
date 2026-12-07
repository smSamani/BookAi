-- Derived, scope-bound conversation embedding cache. Source text remains in messages.
CREATE TABLE bookai_conversation_memory (
  message_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL,
  consent_epoch BIGINT NOT NULL CHECK (consent_epoch > 0),
  automation_generation BIGINT NOT NULL CHECK (automation_generation >= 0),
  vector_digest TEXT NOT NULL CHECK (vector_digest ~ '^[0-9a-f]{64}$'),
  embedding_model TEXT NOT NULL CHECK (char_length(embedding_model) BETWEEN 1 AND 100),
  embedding SMALLINT[] NOT NULL CHECK (cardinality(embedding) = 96 AND array_position(embedding,NULL) IS NULL AND embedding <@ ARRAY[0,1]::smallint[]),
  expires_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (message_id, conversation_id) REFERENCES messages(id, conversation_id) ON DELETE CASCADE
);
CREATE INDEX idx_bookai_memory_scope ON bookai_conversation_memory(conversation_id, consent_epoch, automation_generation, expires_at);
CREATE INDEX idx_bookai_memory_expiry ON bookai_conversation_memory(expires_at);

-- Derived data must follow current eligibility. Never revive it after withdrawal or takeover.
CREATE FUNCTION bookai_clear_memory_on_conversation_change() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NEW.status <> 'active' OR NEW.automation_generation <> OLD.automation_generation OR NEW.channel_identity_id <> OLD.channel_identity_id THEN
    DELETE FROM bookai_conversation_memory WHERE conversation_id = NEW.id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookai_memory_conversation_change
AFTER UPDATE OF status, automation_generation, channel_identity_id ON conversations
FOR EACH ROW EXECUTE FUNCTION bookai_clear_memory_on_conversation_change();

CREATE FUNCTION bookai_clear_memory_on_consent_change() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE target_identity UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_identity := OLD.identity_id;
  ELSIF NEW.status <> 'granted' OR NEW.last_command_sequence <> OLD.last_command_sequence OR NEW.notice_version <> OLD.notice_version THEN
    target_identity := NEW.identity_id;
  ELSE
    RETURN NEW;
  END IF;
  DELETE FROM bookai_conversation_memory memory USING conversations c
    WHERE memory.conversation_id = c.id AND c.channel_identity_id = target_identity;
  RETURN NULL;
END; $$;
CREATE TRIGGER bookai_memory_consent_change
AFTER UPDATE OF status, last_command_sequence, notice_version ON telegram_customer_consents
FOR EACH ROW EXECUTE FUNCTION bookai_clear_memory_on_consent_change();
CREATE TRIGGER bookai_memory_consent_delete
AFTER DELETE ON telegram_customer_consents
FOR EACH ROW EXECUTE FUNCTION bookai_clear_memory_on_consent_change();

-- Content changes invalidate the derived cache; source deletion uses the FK above.
CREATE FUNCTION bookai_clear_memory_on_message_change() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  DELETE FROM bookai_conversation_memory WHERE message_id = NEW.id;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookai_memory_message_change
AFTER UPDATE OF sanitized_text, metadata_json, status, sender_type, channel, sender_channel_identity_id, recipient_channel_identity_id, direction, content_type, created_at, conversation_id, external_message_id ON messages
FOR EACH ROW WHEN (OLD.sanitized_text IS DISTINCT FROM NEW.sanitized_text OR OLD.metadata_json IS DISTINCT FROM NEW.metadata_json OR OLD.status IS DISTINCT FROM NEW.status OR OLD.sender_type IS DISTINCT FROM NEW.sender_type OR OLD.channel IS DISTINCT FROM NEW.channel OR OLD.sender_channel_identity_id IS DISTINCT FROM NEW.sender_channel_identity_id OR OLD.recipient_channel_identity_id IS DISTINCT FROM NEW.recipient_channel_identity_id OR OLD.direction IS DISTINCT FROM NEW.direction OR OLD.content_type IS DISTINCT FROM NEW.content_type OR OLD.created_at IS DISTINCT FROM NEW.created_at OR OLD.conversation_id IS DISTINCT FROM NEW.conversation_id OR OLD.external_message_id IS DISTINCT FROM NEW.external_message_id)
EXECUTE FUNCTION bookai_clear_memory_on_message_change();

-- Prevent direct generation rollback from bringing an obsolete consent scope back.
CREATE FUNCTION bookai_memory_generation_monotonic() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NEW.automation_generation < OLD.automation_generation THEN
    RAISE EXCEPTION 'Automation generation cannot decrease' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bookai_memory_generation_guard
BEFORE UPDATE OF automation_generation ON conversations
FOR EACH ROW EXECUTE FUNCTION bookai_memory_generation_monotonic();
