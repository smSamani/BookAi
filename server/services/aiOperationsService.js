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
    const [turns,outbox,escalations,conversations,runs]=await Promise.all([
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
      pool.query(`SELECT run_id,conversation_id,source_turn_id,workflow_type,workflow_version,directive,status,started_at,duration_ms,error_category,node_path
        FROM local_agent_runs WHERE channel='telegram' ORDER BY started_at DESC,run_id LIMIT 50`),
    ]);
    const worker=workerHealth().status;
    const componentNames=["redis","turn_assembly","outbox"];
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
      runs:runs.rows.map(row=>({runId:row.run_id,conversationId:row.conversation_id,sourceTurnId:row.source_turn_id,
        workflowType:row.workflow_type,workflowVersion:row.workflow_version,directive:row.directive,status:row.status,
        startedAt:row.started_at.toISOString(),durationMs:row.duration_ms===null?null:Number(row.duration_ms),errorCategory:row.error_category,nodePath:row.node_path})),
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
