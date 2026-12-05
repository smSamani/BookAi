import { aiOperationsOverviewSchema,aiAutomationActionSchema,aiAutomationResultSchema } from "../../shared/contracts/aiOperations.js";
import { UNRESOLVED_BOOKING_AUTHORIZATION,hasUnresolvedBookingAuthorization } from "../repositories/postgres/bookAiBookingAuthorization.js";
import { withTransaction } from "../db/transaction.js";

export class AiOperationsError extends Error {
  constructor(code,message,status) {
    super(message);
    this.name="AiOperationsError";this.code=code;this.status=status;
  }
}
function countRows(result){return result.rows.map(row=>({state:row.state,count:Number(row.count)}));}

/** Operational metadata only; no content, target, credential, raw provider error
 * or checkpoint is returned to staff. */
export function createAiOperationsService({pool,fixtureEnabled=false,workerHealth=()=>({status:"stopped"}),componentHealth={}}={}) {
  if(!pool?.query||!pool?.connect) throw new TypeError("AI operations requires PostgreSQL.");
  async function overview() {
    const [turns,outbox,escalations,conversations,runs,failures]=await Promise.all([
      pool.query(`SELECT turn.status AS state,count(*) AS count FROM normalized_turns turn
        JOIN conversations conversation ON conversation.id=turn.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        GROUP BY turn.status ORDER BY turn.status`),
      pool.query("SELECT status AS state,count(*) AS count FROM outbox_messages WHERE channel='telegram' GROUP BY status ORDER BY status"),
      pool.query(`SELECT ticket.status AS state,count(*) AS count FROM escalation_tickets ticket
        JOIN conversations conversation ON conversation.id=ticket.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        GROUP BY ticket.status ORDER BY ticket.status`),
      pool.query(`SELECT conversation.id,conversation.status,conversation.updated_at,conversation.automation_generation::text AS generation,COALESCE(consent.status,'unknown') AS consent,
          EXISTS (SELECT 1 FROM normalized_turns submission WHERE submission.conversation_id=conversation.id AND ${UNRESOLVED_BOOKING_AUTHORIZATION}) AS requires_booking_review
        FROM conversations conversation JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        LEFT JOIN telegram_customer_consents consent ON consent.identity_id=identity.id
        ORDER BY conversation.updated_at DESC,conversation.id LIMIT 50`),
      pool.query(`SELECT run.run_id,run.conversation_id,run.source_turn_id,run.workflow_type,run.workflow_version,run.directive,run.status,run.started_at,run.duration_ms,run.error_category,run.node_path,
          CASE WHEN turn.bookai_route_json->>'type' IN ('booking','status','repair_guidance','human_help','unknown') THEN turn.bookai_route_json->>'type' END AS decision_route,
          CASE WHEN turn.bookai_route_json->'classification'->>'source' IN ('rule','model','fallback') THEN turn.bookai_route_json->'classification'->>'source' END AS classification_source
        FROM local_agent_runs run LEFT JOIN normalized_turns turn ON turn.id=run.source_turn_id AND turn.conversation_id=run.conversation_id
        WHERE run.channel='telegram' ORDER BY run.started_at DESC,run.run_id LIMIT 50`),
      // No raw error/message/queue payload is selected. Only fixed categories,
      // opaque identifiers, state and time are returned to the staff UI.
      pool.query(`SELECT * FROM (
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
      ) failures ORDER BY updated_at DESC,record_id LIMIT 50`),
    ]);
    const worker=workerHealth().status;
    const componentNames=["redis","turn_assembly","outbox","media_processing"];
    const allowed=new Set(["healthy","degraded","disabled","stopped","unavailable"]);
    const components=await Promise.all(componentNames.map(async name=>{
      if(!fixtureEnabled||typeof componentHealth[name]!=="function")return {name,status:"disabled"};
      try{
        const health=await componentHealth[name]();
        return {name,status:allowed.has(health?.status)?health.status:"unavailable"};
      }catch{return {name,status:"unavailable"};}
    }));
    return aiOperationsOverviewSchema.parse({fixtureEnabled,worker,
      components:[{name:"postgres",status:"healthy"},...components,{name:"telegram_fixture",status:fixtureEnabled?"configured":"disabled"},{name:"sdk_worker",status:worker}],
      turns:countRows(turns),outbox:countRows(outbox),escalations:countRows(escalations),
      conversations:conversations.rows.map(row=>({conversationId:row.id,status:row.status,generation:row.generation,consent:row.consent,requiresBookingReview:row.requires_booking_review,updatedAt:row.updated_at.toISOString()})),
      failures:failures.rows.map(row=>({kind:row.kind,recordId:row.record_id,conversationId:row.conversation_id,category:row.category,state:row.state,updatedAt:row.updated_at.toISOString()})),
      runs:runs.rows.map(row=>({runId:row.run_id,conversationId:row.conversation_id,sourceTurnId:row.source_turn_id,
        workflowType:row.workflow_type,workflowVersion:row.workflow_version,directive:row.directive,status:row.status,
        startedAt:row.started_at.toISOString(),durationMs:row.duration_ms===null?null:Number(row.duration_ms),errorCategory:row.error_category,nodePath:row.node_path,decisionRoute:row.decision_route,classificationSource:row.classification_source})),
    });
  }

  async function changeAutomation({conversationId,staffUserId,command:raw}={}) {
    if(!fixtureEnabled) throw new AiOperationsError("fixture_disabled","Automation controls require the isolated BookAi fixture.",503);
    const command=aiAutomationActionSchema.parse(raw);
    const next=command.action==="pause"?"paused_for_human":"active";
    return withTransaction(pool,async client=>{
      const locked=await client.query(`SELECT conversation.status,conversation.automation_generation::text AS generation
        FROM conversations conversation JOIN telegram_customer_consents consent ON consent.identity_id=conversation.channel_identity_id
        WHERE conversation.id=$1 FOR NO KEY UPDATE OF consent,conversation`,[conversationId]);
      const row=locked.rows[0];
      if(!row)throw new AiOperationsError("conversation_not_found","The Telegram conversation was not found.",404);
      const existing=await client.query("SELECT conversation_id,staff_user_id,action,status_after,generation_before::text AS generation_before,generation_after::text AS generation_after,booking_review_acknowledged FROM bookai_automation_events WHERE operation_id=$1",[command.operationId]);
      if(existing.rowCount){
        const prior=existing.rows[0];
        if(prior.conversation_id!==conversationId||prior.staff_user_id!==staffUserId||prior.action!==command.action||prior.generation_before!==command.expectedGeneration||prior.booking_review_acknowledged!==command.bookingReviewAcknowledged){
          throw new AiOperationsError("automation_conflict","The operation is already bound to a different request.",409);
        }
        return aiAutomationResultSchema.parse({conversationId,operationId:command.operationId,status:prior.status_after,generation:prior.generation_after,duplicate:true});
      }
      if(row.status!==command.expectedStatus||row.generation!==command.expectedGeneration)throw new AiOperationsError("automation_conflict","Conversation status changed; refresh the queue.",409);
      if(command.action==="release"&&await hasUnresolvedBookingAuthorization(client,conversationId)&&!command.bookingReviewAcknowledged){
        throw new AiOperationsError("booking_review_required","Review the unresolved booking outcome in Core before releasing automation.",409);
      }
      // Release is not consent. A withdrawn customer remains ineligible and may independently opt in again.
      // Generation change fences queued automatic turns and responses on either
      // side of takeover. A fresh customer message is required after release.
      const updated=await client.query("UPDATE conversations SET status=$2,updated_at=GREATEST(updated_at,now()) WHERE id=$1 RETURNING automation_generation::text AS generation",[conversationId,next]);
      const generation=updated.rows[0].generation;
      await client.query(`INSERT INTO bookai_automation_events(operation_id,conversation_id,staff_user_id,action,status_before,status_after,generation_before,generation_after,booking_review_acknowledged)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[command.operationId,conversationId,staffUserId,command.action,row.status,next,row.generation,generation,command.bookingReviewAcknowledged]);
      return aiAutomationResultSchema.parse({conversationId,operationId:command.operationId,status:next,generation,duplicate:false});
    });
  }
  return Object.freeze({overview,changeAutomation});
}
