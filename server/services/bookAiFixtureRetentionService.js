import { assertGeneratedTestSchema, assertSafeDestructiveSql, isClearlyTestDatabaseName } from "../db/testSafety.js";
import { withTransaction } from "../db/transaction.js";

// Synthetic rehearsal only. These are not approved production/legal durations.
export const BOOKAI_FIXTURE_CHECKPOINT_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const eligible = schema => `
  SELECT state.conversation_id,state.consent_epoch,state.automation_generation,
    state.workflow_type,state.workflow_id,state.updated_at
  FROM "${schema}".bookai_agent_workflow_states state
  JOIN "${schema}".conversations conversation ON conversation.id=state.conversation_id
  JOIN "${schema}".channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
  JOIN "${schema}".telegram_customer_consents consent ON consent.identity_id=identity.id
  JOIN "${schema}".normalized_turns source ON source.id=state.last_turn_id AND source.conversation_id=state.conversation_id
  WHERE state.updated_at <= $1
    AND (state.consent_epoch::numeric < consent.last_command_sequence
      OR state.automation_generation::numeric < conversation.automation_generation)
    AND source.status IN ('completed','failed')
    AND NOT EXISTS (SELECT 1 FROM "${schema}".bookai_retention_holds hold WHERE hold.conversation_id=state.conversation_id)
    AND NOT EXISTS (SELECT 1 FROM "${schema}".normalized_turns turn WHERE turn.conversation_id=state.conversation_id
      AND (turn.status IN ('collecting','ready','processing') OR turn.bookai_booking_authorization_json IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM "${schema}".outbox_messages outbox WHERE outbox.conversation_id=state.conversation_id
      AND (outbox.status IN ('pending','processing') OR outbox.send_phase IN ('submission_started','outcome_unknown')))
    AND NOT EXISTS (SELECT 1 FROM "${schema}".escalation_tickets ticket WHERE ticket.conversation_id=state.conversation_id
      AND ticket.status IN ('pending','notified','answered','delivery_pending'))
  ORDER BY state.updated_at,state.conversation_id,state.consent_epoch,state.automation_generation,state.workflow_type
  LIMIT $2`;

async function assertIsolated(client) {
  const {rows:[identity]}=await client.query(`SELECT pg_catalog.current_database() AS database, pg_catalog.current_schema() AS schema,
    pg_catalog.pg_get_userbyid(namespace.nspowner)=current_user AS owned
    FROM pg_catalog.pg_namespace namespace WHERE namespace.nspname=pg_catalog.current_schema()`);
  if (!identity?.owned || !isClearlyTestDatabaseName(identity.database)) throw new TypeError("Retention rehearsal requires an owned test database schema.");
  return assertGeneratedTestSchema(identity.schema);
}

function project(row) {
  return {conversationId:row.conversation_id,consentEpoch:row.consent_epoch,automationGeneration:row.automation_generation,
    workflowType:row.workflow_type,workflowId:row.workflow_id,updatedAt:row.updated_at.toISOString()};
}

/** Offline synthetic checkpoint cleanup, never wired into runtime, API, or scheduler.
 * Preview and apply both re-evaluate eligibility, and apply serializes against
 * holds and affected workflows. No messages, bookings or replay evidence deleted. */
export function createBookAiFixtureRetentionService({pool,clock=()=>new Date()}={}) {
  if(!pool?.connect) throw new TypeError("A fixture pool is required.");
  async function run({limit=100,apply=false,confirmed=false}={}) {
    if (!Number.isInteger(limit)||limit<1||limit>100) throw new TypeError("Retention batch must be between 1 and 100.");
    if(apply&&confirmed!==true) throw new TypeError("Explicit fixture purge confirmation required.");
    const now=clock(),cutoff=new Date(now.getTime()-BOOKAI_FIXTURE_CHECKPOINT_RETENTION_DAYS*DAY_MS);
    if(!Number.isFinite(cutoff.getTime())) throw new TypeError("Invalid retention clock.");
    return withTransaction(pool,async client=>{
      const schema=await assertIsolated(client);
      // All relation names are explicitly qualified; no search_path fallback.
      await client.query('SET LOCAL search_path TO pg_catalog');
      if(apply){
        // This rehearsal is offline. Fail closed instead of waiting indefinitely
        // or racing a worker/hold change; no production caller can invoke it.
        await client.query("SET LOCAL lock_timeout='2s'");
        await client.query(`LOCK TABLE "${schema}".conversations,"${schema}".channel_identities,"${schema}".telegram_customer_consents,
          "${schema}".normalized_turns,"${schema}".bookai_agent_workflow_states,"${schema}".bookai_retention_holds,
          "${schema}".outbox_messages,"${schema}".escalation_tickets
          IN SHARE ROW EXCLUSIVE MODE`);
      }
      const {rows}=await client.query(eligible(schema),[cutoff,limit]);
      if(apply)for(const row of rows){
        await client.query(`INSERT INTO "${schema}".bookai_checkpoint_retention_events(conversation_id,consent_epoch,automation_generation,
          workflow_type,workflow_id,cutoff_at) VALUES($1,$2,$3,$4,$5,$6)`,
          [row.conversation_id,row.consent_epoch,row.automation_generation,row.workflow_type,row.workflow_id,cutoff]);
        const deleteSql=`DELETE FROM "${schema}".bookai_agent_workflow_states WHERE conversation_id=$1 AND consent_epoch=$2
          AND automation_generation=$3 AND workflow_type=$4 AND workflow_id=$5`;
        assertSafeDestructiveSql(deleteSql,schema);
        const deleted=await client.query(deleteSql,
          [row.conversation_id,row.consent_epoch,row.automation_generation,row.workflow_type,row.workflow_id]);
        if(deleted.rowCount!==1) throw new Error("Retention selection changed.");
      }
      return {mode:apply?"applied":"preview",cutoffAt:cutoff.toISOString(),checkpoints:rows.map(project)};
    });
  }
  return Object.freeze({
    preview:({limit}={})=>run({limit}),
    purge:({limit,confirmed}={})=>run({limit,confirmed,apply:true}),
  });
}
