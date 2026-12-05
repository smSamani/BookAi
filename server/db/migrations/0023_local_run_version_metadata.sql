-- P8-T04 immutable behavior-version snapshots for new local Agent runs.
-- NULL is retained for historical P8-T01 rows so they are projected explicitly as legacy_unknown.

ALTER TABLE local_agent_runs
  ADD COLUMN version_metadata JSONB;

ALTER TABLE local_agent_runs
  ADD CONSTRAINT local_agent_runs_version_metadata_shape
  CHECK (
    version_metadata IS NULL
    OR (
      jsonb_typeof(version_metadata) = 'object'
      AND version_metadata->>'schemaVersion' = 'agent-behavior-version-metadata-v1'
    )
  );
