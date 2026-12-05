import { createHash, randomUUID } from "node:crypto";
import { aiOperationsOverviewSchema,aiAutomationActionSchema,aiAutomationResultSchema,aiFailureReviewActionSchema,aiFailureReviewResultSchema,aiBookingReviewActionSchema,aiBookingReviewResultSchema,aiHumanReplyActionSchema,aiHumanReplyResultSchema,aiHumanMessageViewSchema } from "../../shared/contracts/aiOperations.js";
import { UNRESOLVED_BOOKING_AUTHORIZATION,hasUnresolvedBookingAuthorization,listUnresolvedBookingAuthorizations } from "../repositories/postgres/bookAiBookingAuthorization.js";
import { TELEGRAM_CONSENT_NOTICE_VERSION } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { redactSensitiveText } from "../security/redaction.js";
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
  async function opsTransaction(callback){
    try{return await withTransaction(pool,callback);}catch(error){
      if(error?.code==="55P03"||error?.cause?.code==="55P03")
        throw new AiOperationsError("operation_busy","Operation is temporarily busy; refresh and retry.",503);
      throw error;
    }
  }
  async function overview() {
    const [turns,outbox,escalations,conversations,runs,failures,drafts]=await Promise.all([
      pool.query(`SELECT turn.status AS state,count(*) AS count FROM normalized_turns turn
        JOIN conversations conversation ON conversation.id=turn.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        GROUP BY turn.status ORDER BY turn.status`),
      pool.query("SELECT status AS state,count(*) AS count FROM outbox_messages WHERE channel='telegram' GROUP BY status ORDER BY status"),
      pool.query(`SELECT ticket.status AS state,count(*) AS count FROM escalation_tickets ticket
        JOIN conversations conversation ON conversation.id=ticket.conversation_id
        JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        GROUP BY ticket.status ORDER BY ticket.status`),
      pool.query(`SELECT conversation.id,conversation.status,conversation.updated_at,conversation.automation_generation::text AS generation,COALESCE(CASE WHEN consent.status IN ('pending','granted') AND consent.notice_version<>$1 THEN 'renewal_required' ELSE consent.status END,'unknown') AS consent,
          EXISTS (SELECT 1 FROM normalized_turns submission JOIN conversations source ON source.id=submission.conversation_id WHERE source.channel_identity_id=conversation.channel_identity_id AND ${UNRESOLVED_BOOKING_AUTHORIZATION}) AS requires_booking_review,
          ARRAY(SELECT submission.id FROM normalized_turns submission JOIN conversations source ON source.id=submission.conversation_id WHERE source.channel_identity_id=conversation.channel_identity_id AND ${UNRESOLVED_BOOKING_AUTHORIZATION} ORDER BY submission.created_at,submission.id LIMIT 50) AS review_turn_ids
        FROM conversations conversation JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
        LEFT JOIN telegram_customer_consents consent ON consent.identity_id=identity.id
        ORDER BY conversation.updated_at DESC,conversation.id LIMIT 50`,[TELEGRAM_CONSENT_NOTICE_VERSION]),
      pool.query(`SELECT run.run_id,run.conversation_id,run.source_turn_id,run.workflow_type,run.workflow_version,run.directive,run.status,run.started_at,run.duration_ms,run.error_category,run.node_path,
          CASE WHEN turn.bookai_route_json->>'type' IN ('booking','status','repair_guidance','human_help','unknown') THEN turn.bookai_route_json->>'type' END AS decision_route,
          CASE WHEN turn.bookai_route_json->'classification'->>'source' IN ('rule','model','fallback') THEN turn.bookai_route_json->'classification'->>'source' END AS classification_source
        FROM local_agent_runs run LEFT JOIN normalized_turns turn ON turn.id=run.source_turn_id AND turn.conversation_id=run.conversation_id
        WHERE run.channel='telegram' ORDER BY run.started_at DESC,run.run_id LIMIT 50`),
      // No raw error/message/queue payload is selected. Only fixed categories,
      // opaque identifiers, state and time are returned to the staff UI.
      pool.query(`SELECT failure.*,review.reviewed_at FROM bookai_operation_failures failure
        LEFT JOIN bookai_failure_reviews review ON review.kind=failure.kind AND review.record_id=failure.record_id AND review.revision=failure.revision
        ORDER BY failure.updated_at DESC,failure.record_id LIMIT 50`),
      pool.query("SELECT conversation_id,workflow_id,workflow_status,scope_matches,notice_version,inactivity_deadline,updated_at FROM bookai_booking_draft_summary ORDER BY updated_at DESC,workflow_id LIMIT 50"),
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
      conversations:conversations.rows.map(row=>({conversationId:row.id,status:row.status,generation:row.generation,consent:row.consent,requiresBookingReview:row.requires_booking_review,bookingReviewTurnIds:row.review_turn_ids,updatedAt:row.updated_at.toISOString()})),
      drafts:drafts.rows.map(row=>({conversationId:row.conversation_id,workflowId:row.workflow_id,
        status:row.workflow_status,scopeMatches:row.scope_matches&&row.notice_version===TELEGRAM_CONSENT_NOTICE_VERSION,updatedAt:row.updated_at.toISOString(),inactivityDeadline:row.inactivity_deadline.toISOString()})),
      failures:failures.rows.map(row=>({kind:row.kind,recordId:row.record_id,conversationId:row.conversation_id,category:row.category,state:row.state,updatedAt:row.updated_at.toISOString(),revision:row.revision,reviewedAt:row.reviewed_at?.toISOString()??null})),
      runs:runs.rows.map(row=>({runId:row.run_id,conversationId:row.conversation_id,sourceTurnId:row.source_turn_id,
        workflowType:row.workflow_type,workflowVersion:row.workflow_version,directive:row.directive,status:row.status,
        startedAt:row.started_at.toISOString(),durationMs:row.duration_ms===null?null:Number(row.duration_ms),errorCategory:row.error_category,nodePath:row.node_path,decisionRoute:row.decision_route,classificationSource:row.classification_source})),
    });
  }

  async function changeAutomation({conversationId,staffUserId,command:raw}={}) {
    if(!fixtureEnabled) throw new AiOperationsError("fixture_disabled","Automation controls require the isolated BookAi fixture.",503);
    const command=aiAutomationActionSchema.parse(raw);
    const next=command.action==="pause"?"paused_for_human":"active";
    return opsTransaction(async client=>{
      await client.query("SET LOCAL lock_timeout='12s'");
      const locked=await client.query(`SELECT conversation.status,conversation.automation_generation::text AS generation
        FROM conversations conversation JOIN telegram_customer_consents consent ON consent.identity_id=conversation.channel_identity_id
        WHERE conversation.id=$1 FOR NO KEY UPDATE OF consent,conversation`,[conversationId]);
      const row=locked.rows[0];
      if(!row)throw new AiOperationsError("conversation_not_found","The Telegram conversation was not found.",404);
      const existing=await client.query("SELECT conversation_id,staff_user_id,action,status_after,generation_before::text AS generation_before,generation_after::text AS generation_after,booking_review_acknowledged FROM bookai_automation_events WHERE operation_id=$1",[command.operationId]);
      if(existing.rowCount){
        const prior=existing.rows[0];
        if(prior.conversation_id!==conversationId||prior.staff_user_id!==staffUserId||prior.action!==command.action||prior.generation_before!==command.expectedGeneration||prior.booking_review_acknowledged){
          throw new AiOperationsError("automation_conflict","The operation is already bound to a different request.",409);
        }
        return aiAutomationResultSchema.parse({conversationId,operationId:command.operationId,status:prior.status_after,generation:prior.generation_after,duplicate:true});
      }
      if(row.status!==command.expectedStatus||row.generation!==command.expectedGeneration)throw new AiOperationsError("automation_conflict","Conversation status changed; refresh the queue.",409);
      if(command.action==="release"&&await hasUnresolvedBookingAuthorization(client,conversationId)){
        throw new AiOperationsError("booking_review_required","Review the unresolved booking outcome in Core before releasing automation.",409);
      }
      // Release is not consent. A withdrawn customer remains ineligible and may independently opt in again.
      // Generation change fences queued automatic turns and responses on either
      // side of takeover. A fresh customer message is required after release.
      const updated=await client.query("UPDATE conversations SET status=$2,updated_at=GREATEST(updated_at,now()) WHERE id=$1 RETURNING automation_generation::text AS generation",[conversationId,next]);
      const generation=updated.rows[0].generation;
      await client.query(`INSERT INTO bookai_automation_events(operation_id,conversation_id,staff_user_id,action,status_before,status_after,generation_before,generation_after,booking_review_acknowledged)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[command.operationId,conversationId,staffUserId,command.action,row.status,next,row.generation,generation,false]);
      return aiAutomationResultSchema.parse({conversationId,operationId:command.operationId,status:next,generation,duplicate:false});
    });
  }
  // This fixture rereads the exact Core idempotency evidence. An ambiguous
  // processing record is not sufficient for a resolution. No new grants or
  // business writes; the caller must have existing Core booking read rights.
  async function resolveBookingReview({conversationId,staffUserId,command:raw}={}) {
    if(!fixtureEnabled)throw new AiOperationsError("fixture_disabled","Review requires the isolated BookAi fixture.",503);
    const command=aiBookingReviewActionSchema.parse(raw);
    return opsTransaction(async client=>{
      await client.query("SET LOCAL lock_timeout='12s'");
      const locked=await client.query(`SELECT conversation.status,conversation.automation_generation::text AS generation
        FROM conversations conversation JOIN telegram_customer_consents consent ON consent.identity_id=conversation.channel_identity_id
        WHERE conversation.id=$1 FOR NO KEY UPDATE OF consent,conversation`,[conversationId]);
      const row=locked.rows[0];
      if(!row)throw new AiOperationsError("conversation_not_found","The Telegram conversation was not found.",404);
      const existing=(await client.query("SELECT * FROM bookai_booking_review_resolutions WHERE operation_id=$1",[command.operationId])).rows[0];
      if(existing){
        if(existing.outcome==="not_created"&&!existing.core_fence_record_id)throw new AiOperationsError("booking_review_conflict","Historical noncreation review needs current Core evidence.",409);
        if(existing.oversight_conversation_id!==conversationId|| existing.source_turn_id!==command.sourceTurnId||existing.staff_user_id!==staffUserId||existing.outcome!==command.outcome||String(existing.oversight_generation)!==command.expectedGeneration)
          throw new AiOperationsError("booking_review_conflict","The operation is already bound to a different review.",409);
        return aiBookingReviewResultSchema.parse({sourceTurnId:command.sourceTurnId,outcome:existing.outcome,duplicate:true});
      }
      if(row.status!=="paused_for_human"||row.generation!==command.expectedGeneration)
        throw new AiOperationsError("booking_review_conflict","Pause and refresh the conversation before reviewing.",409);
      const pending=(await listUnresolvedBookingAuthorizations(client,conversationId)).find(item=>item.id===command.sourceTurnId);
      if(!pending||pending.status==="processing")throw new AiOperationsError("booking_review_conflict","The exact reserved turn is not ready for review.",409);
      const key=pending.authorization?.idempotencyKey;
      if(typeof key!=="string"||!key)throw new AiOperationsError("booking_review_conflict","The authorization lacks valid Core evidence.",409);
      const core=(await client.query(`SELECT record.status,record.booking_id,record.booking_reference AS recorded_reference,booking.reference AS booking_reference
        FROM booking_idempotency_records record LEFT JOIN bookings booking ON booking.id=record.booking_id
        WHERE record.idempotency_key=$1`,[key])).rows[0];
      const created=core?.status==="completed"&&Boolean(core.booking_id&&core.booking_reference&&core.recorded_reference===core.booking_reference);
      // A missing committed row is never sufficient. Core must permanently
      // fence the exact key, serializing against the unique index and any
      // concurrent booking transaction. Fence and audit commit atomically.
      const fence=command.outcome==="not_created"
        ? await createPostgresRepositories({client}).idempotencyRepository.fenceUncreatedBooking({key}):null;
      const notCreated=fence?.status==="fenced";
      if(command.outcome==="created"?!created:!notCreated)
        throw new AiOperationsError("booking_review_conflict","Core evidence does not support that reviewed outcome.",409);
      const inserted=await client.query(`INSERT INTO bookai_booking_review_resolutions(operation_id,source_turn_id,source_conversation_id,oversight_conversation_id,oversight_generation,staff_user_id,outcome,booking_reference,authorization_digest,core_fence_record_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING operation_id`,[command.operationId,pending.id,pending.conversation_id,conversationId,command.expectedGeneration,staffUserId,command.outcome,created?core.booking_reference:null,createHash("sha256").update(JSON.stringify(pending.authorization)).digest("hex"),notCreated?fence.record.id:null]);
      if(!inserted.rowCount)throw new AiOperationsError("booking_review_conflict","The exact reservation was already reviewed.",409);
      return aiBookingReviewResultSchema.parse({sourceTurnId:pending.id,outcome:command.outcome,duplicate:false});
    });
  }
  // Review is an audit acknowledgment of one observed failure revision;
  // it cannot resolve, retry, cancel, send, or release any underlying work.
  async function reviewFailure({staffUserId,command:raw}={}) {
    if(!fixtureEnabled) throw new AiOperationsError("fixture_disabled","Failure review requires the isolated BookAi fixture.",503);
    const command=aiFailureReviewActionSchema.parse(raw);
    const sourceTable={turn:"normalized_turns",outbox:"outbox_messages",media:"media_processing_jobs",
      escalation:"escalation_tickets",operator_notification:"escalation_ticket_notifications"}[command.kind];
    function result(prior,duplicate){
      if(prior.kind!==command.kind||prior.record_id!==command.recordId||prior.revision!==command.expectedRevision||prior.staff_user_id!==staffUserId)
        throw new AiOperationsError("failure_review_conflict","The operation is already bound to a different review.",409);
      return aiFailureReviewResultSchema.parse({operationId:prior.operation_id,kind:prior.kind,recordId:prior.record_id,
        revision:prior.revision,reviewedAt:prior.reviewed_at.toISOString(),duplicate});
    }
    return opsTransaction(async client=>{
      await client.query("SET LOCAL lock_timeout='12s'");
      // Table name is selected exclusively from the strict fixed enum.
      const locked=await client.query(`SELECT source.id FROM ${sourceTable} source WHERE source.id=$1
        AND EXISTS (SELECT 1 FROM bookai_operation_failures failure WHERE failure.kind=$2 AND failure.record_id=source.id)
        FOR NO KEY UPDATE OF source`,[command.recordId,command.kind]);
      const existing=await client.query("SELECT * FROM bookai_failure_reviews WHERE operation_id=$1",[command.operationId]);
      if(existing.rowCount)return result(existing.rows[0],true);
      if(!locked.rowCount)throw new AiOperationsError("failure_not_found","The current Telegram failure was not found.",404);
      const current=(await client.query("SELECT * FROM bookai_operation_failures WHERE kind=$1 AND record_id=$2",[command.kind,command.recordId])).rows[0];
      if(!current)throw new AiOperationsError("failure_not_found","The current Telegram failure was not found.",404);
      if(current.revision!==command.expectedRevision)throw new AiOperationsError("failure_review_conflict","The failure changed; refresh the queue.",409);
      const inserted=await client.query(`INSERT INTO bookai_failure_reviews(operation_id,kind,record_id,conversation_id,revision,staff_user_id)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *`,[command.operationId,command.kind,command.recordId,current.conversation_id,current.revision,staffUserId]);
      if(inserted.rowCount)return result(inserted.rows[0],false);
      const raced=await client.query("SELECT * FROM bookai_failure_reviews WHERE operation_id=$1",[command.operationId]);
      if(raced.rowCount)return result(raced.rows[0],true);
      throw new AiOperationsError("failure_review_conflict","This revision has already been reviewed; refresh the queue.",409);
    });
  }
  async function humanScope(client,conversationId){
    const row=(await client.query(`SELECT c.channel_identity_id AS identity_id,c.automation_generation::text AS generation,consent.last_command_sequence::text AS epoch
      FROM conversations c JOIN channel_identities identity ON identity.id=c.channel_identity_id AND identity.channel='telegram'
      JOIN telegram_customer_consents consent ON consent.identity_id=identity.id
      WHERE c.id=$1 AND c.status='paused_for_human' AND consent.status='granted' AND consent.notice_version=$2
      FOR NO KEY UPDATE OF consent,c`,[conversationId,TELEGRAM_CONSENT_NOTICE_VERSION])).rows[0];
    if(!row)throw new AiOperationsError("human_scope_unavailable","Current consent and human takeover are required.",409);
    return row;
  }
  async function readHumanMessages({conversationId}={}){
    if(!fixtureEnabled)throw new AiOperationsError("fixture_disabled","Human replies require isolated fixture mode.",503);
    // Single statement snapshot of the exact current authorized scope; no
    // write lock or cross-epoch projection on a read-only staff endpoint.
    const rows=(await pool.query(`WITH scope AS (
      SELECT c.id,c.automation_generation::text AS generation,consent.last_command_sequence::text AS epoch
      FROM conversations c JOIN channel_identities identity ON identity.id=c.channel_identity_id AND identity.channel='telegram'
      JOIN telegram_customer_consents consent ON consent.identity_id=identity.id
      WHERE c.id=$1 AND c.status='paused_for_human' AND consent.status='granted' AND consent.notice_version=$2
    )
    SELECT scope.generation,scope.epoch,m.* FROM scope LEFT JOIN LATERAL (
      SELECT message.id,message.direction,message.sanitized_text,message.created_at,
        CASE WHEN message.direction='inbound' THEN 'received' ELSE outbox.status END AS delivery_state
      FROM messages message LEFT JOIN bookai_human_replies reply ON reply.message_id=message.id AND reply.conversation_id=message.conversation_id
      LEFT JOIN outbox_messages outbox ON outbox.id=reply.outbox_id AND outbox.message_id=message.id
      WHERE message.conversation_id=scope.id AND message.channel='telegram' AND message.content_type='text'
        AND message.metadata_json->>'consentEpoch'=scope.epoch AND message.metadata_json->>'automationGeneration'=scope.generation
        AND ((message.direction='inbound' AND message.sender_type='customer') OR reply.message_id IS NOT NULL)
      ORDER BY message.created_at DESC,message.id DESC LIMIT 30
    ) m ON true ORDER BY m.created_at ASC,m.id ASC`,[conversationId,TELEGRAM_CONSENT_NOTICE_VERSION])).rows;
    if(!rows.length)throw new AiOperationsError("human_scope_unavailable","Current consent and human takeover are required.",409);
    return aiHumanMessageViewSchema.parse({generation:rows[0].generation,consentEpoch:rows[0].epoch,
      messages:rows.filter(m=>m.id).map(m=>({id:m.id,direction:m.direction,text:redactSensitiveText(m.sanitized_text||"").slice(0,4096),
        deliveryState:m.delivery_state??"unknown",createdAt:m.created_at.toISOString()}))});
  }
  async function queueHumanReply({conversationId,staffUserId,command:raw}={}){
    if(!fixtureEnabled)throw new AiOperationsError("fixture_disabled","Human replies require isolated fixture mode.",503);
    const command=aiHumanReplyActionSchema.parse(raw),text=redactSensitiveText(command.text);
    const digest=createHash("sha256").update(text).digest("hex");
    return opsTransaction(async client=>{
      await client.query("SET LOCAL lock_timeout='12s'");
      const row=await humanScope(client,conversationId);
      const prior=(await client.query("SELECT * FROM bookai_human_replies WHERE operation_id=$1",[command.operationId])).rows[0];
      if(prior){
        if(prior.conversation_id!==conversationId||prior.staff_user_id!==staffUserId||prior.text_digest!==digest||prior.consent_epoch!==command.expectedConsentEpoch||prior.automation_generation!==command.expectedGeneration)
          throw new AiOperationsError("human_reply_conflict","Operation already bound to a different reply.",409);
        return aiHumanReplyResultSchema.parse({outboxId:prior.outbox_id,duplicate:true});
      }
      if(row.epoch!==command.expectedConsentEpoch||row.generation!==command.expectedGeneration)
        throw new AiOperationsError("human_reply_conflict","Consent or takeover changed; refresh.",409);
      const repos=createPostgresRepositories({client}),at=new Date().toISOString();
      const message=await repos.messageRepository.createMessage({conversationId,channel:"telegram",direction:"outbound",contentType:"text",senderType:"staff",
        recipientChannelIdentityId:row.identity_id,body:text,sanitizedText:text,metadata:{control:"human_reply",consentEpoch:row.epoch,automationGeneration:row.generation},status:"queued",createdAt:at,updatedAt:at});
      const outbox=await repos.outboxRepository.createOutboxMessage({id:randomUUID(),conversationId,channel:"telegram",messageId:message.id,
        recipientIdentityId:row.identity_id,content:{type:"text",text},idempotencyKey:`bookai-human-reply:${command.operationId}`,createdAt:at,updatedAt:at});
      if(!outbox.created)throw new AiOperationsError("human_reply_conflict","Reply operation already exists.",409);
      await client.query(`INSERT INTO bookai_human_replies(operation_id,conversation_id,message_id,outbox_id,staff_user_id,consent_epoch,automation_generation,text_digest)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[command.operationId,conversationId,message.id,outbox.outbox.id,staffUserId,row.epoch,row.generation,digest]);
      return aiHumanReplyResultSchema.parse({outboxId:outbox.outbox.id,duplicate:false});
    });
  }
  return Object.freeze({overview,changeAutomation,reviewFailure,resolveBookingReview,readHumanMessages,queueHumanReply});
}
