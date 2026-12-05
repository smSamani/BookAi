-- Customer-response local evidence supports the dedicated Telegram customer channel.
-- Legacy WhatsApp evidence remains valid and unchanged.
ALTER TABLE local_agent_runs
  DROP CONSTRAINT local_agent_runs_channel_check,
  ADD CONSTRAINT local_agent_runs_channel_check CHECK (channel IN ('whatsapp', 'telegram'));
