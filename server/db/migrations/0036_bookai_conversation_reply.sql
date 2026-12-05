-- Bounded, non-authoritative conversation replies share the existing durable Outbox and run ledger.
ALTER TABLE local_agent_runs DROP CONSTRAINT local_agent_runs_workflow_type_check;
ALTER TABLE local_agent_runs ADD CONSTRAINT local_agent_runs_workflow_type_check
 CHECK (workflow_type IN ('booking','status','repair_guidance','escalation_follow_up','conversation'));
