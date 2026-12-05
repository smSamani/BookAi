-- Allow authenticated direct channel contacts to exist before explicit customer linkage.
-- Existing linked rows, ownership constraints, and messaging history remain intact.

ALTER TABLE channel_identities
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE conversations
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE conversations
  ADD CONSTRAINT conversations_channel_identity_fk
    FOREIGN KEY (channel_identity_id) REFERENCES channel_identities(id)
    ON DELETE RESTRICT;

CREATE INDEX idx_channel_identities_unlinked_lookup
  ON channel_identities(channel, external_user_id_hash)
  WHERE customer_id IS NULL;

CREATE INDEX idx_conversations_unlinked_identity_updated
  ON conversations(channel_identity_id, updated_at DESC)
  WHERE customer_id IS NULL;
