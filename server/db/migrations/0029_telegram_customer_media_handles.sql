-- Fixture-only protected provider file reference, separately scoped from chat targets.
CREATE TABLE telegram_customer_media_handles (
  message_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL,
  bot_scope TEXT NOT NULL CHECK (bot_scope ~ '^tgbot_[a-f0-9]{64}$'),
  consent_epoch TEXT NOT NULL CHECK (consent_epoch ~ '^[1-9][0-9]{0,15}$'),
  automation_generation TEXT NOT NULL CHECK (automation_generation ~ '^(0|[1-9][0-9]{0,15})$'),
  file_id_ciphertext TEXT CHECK (char_length(file_id_ciphertext) BETWEEN 1 AND 2048),
  file_id_digest TEXT NOT NULL CHECK (file_id_digest ~ '^[a-f0-9]{64}$'),
  created_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (message_id,conversation_id) REFERENCES messages(id,conversation_id) ON DELETE CASCADE
);

CREATE FUNCTION bookai_revoke_media_handles_on_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE telegram_customer_media_handles SET file_id_ciphertext=NULL WHERE conversation_id=NEW.id AND file_id_ciphertext IS NOT NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER bookai_conversation_media_revoke AFTER UPDATE OF status ON conversations
  FOR EACH ROW EXECUTE FUNCTION bookai_revoke_media_handles_on_status();

-- Clear fetchable provider references atomically with terminal media jobs.
CREATE FUNCTION bookai_revoke_terminal_media_handle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('completed','failed','dead_letter','cancelled') THEN
    UPDATE telegram_customer_media_handles handle SET file_id_ciphertext=NULL
      FROM media_assets asset WHERE asset.id=NEW.media_asset_id AND handle.message_id=asset.message_id;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER bookai_media_job_terminal_revoke AFTER UPDATE OF status ON media_processing_jobs
  FOR EACH ROW EXECUTE FUNCTION bookai_revoke_terminal_media_handle();
