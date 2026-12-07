import { GEMINI_FIXTURE_NOTICE,GEMINI_FIXTURE_NOTICE_VARIANT } from "../../shared/contracts/geminiFixtureNotice.js";
import { z } from "zod";
import { idempotencyKeySchema, isoTimestamp } from "../../shared/contracts/common.js";
import { BOOKING_DRAFT_DEFAULT_INACTIVITY_TTL_MS } from "../config/bookingDraft.js";
import { languagePolicyResultSchema } from "../../shared/contracts/customerLanguage.js";
import { intentClassifierResultSchema } from "../../shared/contracts/intentClassification.js";
import { createHash } from "node:crypto";
import { normalizedTurnSchema } from "../../shared/contracts/multimodal.js";
import { bookingWorkflowStateSchema, bookingDirectiveSchema } from "../../shared/contracts/bookingConversation.js";
import { statusWorkflowStateSchema, statusDirectiveSchema } from "../../shared/contracts/statusConversation.js";
import { repairGuidanceStateSchema, repairGuidanceDirectiveSchema } from "../../shared/contracts/repairGuidance.js";
import { conversationReplyDirectiveSchema } from "../../shared/contracts/conversationReply.js";
import { createEscalationFollowUpDirective, escalationFollowUpDirectiveSchema } from "../../shared/contracts/escalationFollowUp.js";
import { projectBookingTurn, extractBookingInput, selectDeviceFromText, selectIssuesFromText } from "../../agent/src/booking/input.js";
import { extractStatusInput } from "../../agent/src/status/input.js";
import { extractRepairGuidanceInput } from "../../agent/src/guidance/input.js";
import { createBookAiTurnRouter } from "../../agent/src/orchestration/bookAiTurnRouter.js";
import { advanceBookingWorkflow } from "../../agent/src/booking/workflow.js";
import { advanceStatusWorkflow } from "../../agent/src/status/workflow.js";
import { advanceRepairGuidanceWorkflow } from "../../agent/src/guidance/workflow.js";
import { resolveBookingFlowConfig } from "../../agent/src/booking/config.js";
import { resolveStatusFlowConfig } from "../../agent/src/status/config.js";
import { resolveRepairGuidanceConfig } from "../../agent/src/guidance/config.js";
import { createCustomerResponseFlow, createCustomerResponseRequest } from "../../agent/src/response/flow.js";
import { attachCustomerLanguageMetadata } from "../../agent/src/language/policy.js";
import { evaluateUnknownAnswerPolicy } from "../../agent/src/policies/unknownAnswerPolicy.js";
import { createTicketQuestionFingerprint } from "./ticketQuestionFingerprint.js";
import { listUnresolvedBookingAuthorizations } from "../repositories/postgres/bookAiBookingAuthorization.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createBookAiConversationMemory } from "./bookAiConversationMemory.js";
import { allowsLocalMemoryHints, projectMemoryForModel, memoryRecallRequest, recallServiceTopics } from "../../agent/src/orchestration/conversationMemory.js";
import { withTransaction } from "../db/transaction.js";
import { assertGeneratedTestSchema } from "../db/testSafety.js";

const configs = Object.freeze({
  booking: resolveBookingFlowConfig({ env: { BOOKING_FLOW_ENABLED: "true" } }),
  status: resolveStatusFlowConfig({ env: { STATUS_FLOW_ENABLED: "true" } }),
  repair_guidance: resolveRepairGuidanceConfig({ env: { REPAIR_GUIDANCE_ENABLED: "true" } }),
});
const stateSchemas = Object.freeze({ booking: bookingWorkflowStateSchema, status: statusWorkflowStateSchema, repair_guidance: repairGuidanceStateSchema });
const terminal = {
  booking: new Set(["completed", "cancelled"]),
  status: new Set(["completed", "cancelled", "expired"]),
  repair_guidance: new Set(["ready", "escalation_required", "cancelled", "failed", "expired"]),
};
const routeSchema = z.strictObject({ type: z.enum(["booking","status","repair_guidance","human_help","unknown"]),
  classification: intentClassifierResultSchema, policy: languagePolicyResultSchema, evaluatedAt: isoTimestamp, memoryRecall:z.boolean().optional(),replyClarification:z.boolean().optional() });
const bookingAuthorizationSchema=z.strictObject({
  workflowId:z.string().uuid(),reviewVersion:z.number().int().positive(),
  consentEpoch:z.string().regex(/^[1-9][0-9]{0,15}$/),automationGeneration:z.string().regex(/^(0|[1-9][0-9]{0,15})$/),
  idempotencyKey:idempotencyKeySchema,inputDigest:z.string().regex(/^[a-f0-9]{64}$/),
  evaluatedAt:isoTimestamp,authorizedAt:isoTimestamp,
});
const resultSchema = z.discriminatedUnion("type", [
  ...Object.entries({ booking:bookingDirectiveSchema, status:statusDirectiveSchema, repair_guidance:repairGuidanceDirectiveSchema,
    escalation_follow_up:escalationFollowUpDirectiveSchema,conversation:conversationReplyDirectiveSchema }).map(([type,directive]) => z.strictObject({
      type:z.literal(type), workflowId:z.string().uuid(), workflowVersion:z.number().int().nonnegative(), directive,
    })),
  z.strictObject({type:z.literal("no_response")}),
]);
function isWorkflowFollowUp(type, state, turn) {
  if (type === "booking") {
    const input = extractBookingInput(projectBookingTurn(turn));
    if (input.cancelled || input.correction) return true;
    if (input.explicitConfirmation) return Boolean(state.review && ["awaiting_confirmation", "failed"].includes(state.status));
    // Continuation is field-aware; unrelated questions do not inherit the draft.
    const matches = {
      ASK_DEVICE: () => Boolean(input.deviceQuery),
      ASK_DEVICE_DISAMBIGUATION: () => selectDeviceFromText(input.authoredText, state.device.candidateDevices).length === 1,
      ASK_ISSUE: () => selectIssuesFromText(input.authoredText, state.issues.availableIssues).length > 0,
      ASK_SERVICE_MODE: () => Boolean(input.serviceMode || input.serviceModeAmbiguous),
      ASK_POSTCODE: () => Boolean(input.postcode),
      ASK_CUSTOMER_NAME: () => Boolean(input.name),
      ASK_PHONE: () => Boolean(input.phone),
    };
    return matches[state.nextAction]?.() === true;
  }
  if (type === "status") {
    const input = extractStatusInput(turn);
    return Boolean(input.reference || input.correction || input.retryRequested || input.cancelled);
  }
  const input = extractRepairGuidanceInput(turn);
  return Boolean(input.deviceCategory || input.issueScope || input.safetyCorrection || input.cancelled || input.correction);
}
const sameGrant = (current,grant) => current?.consentEpoch === grant.consentEpoch && current.automationGeneration === grant.automationGeneration;
const HARD_POLICY = new Set(["SECURITY_BOUNDARY", "PROMPT_INJECTION", "CONTENT_UNUSABLE", "EMPTY_INPUT", "MALFORMED_INPUT"]);

/** Fixture-only persisted customer-turn consumption. The SDK decides routing,
 * deterministic application functions execute authority-bearing workflows. */
export function createBookAiTurnProcessor({ pool, repositories, model, modelName, gateway, knowledgeGateway,
  customerResponseOutbox, conversationLanguage, ticketDeduplication, escalation, approvedGuidanceResolver, dialogueProvider, classifierConfig, requireGeminiDisclosure=false,
  clock = () => new Date(), logger } = {}) {
  // The real configured gateway exposes its deadline; custom fixture
  // mocks remain bounded by their test harness. Keep the 12s competing
  // transaction lock wait above the configured Core submission deadline.
  if(gateway?.createBookingTimeoutMs!==undefined&&(!Number.isSafeInteger(gateway.createBookingTimeoutMs)||gateway.createBookingTimeoutMs>=12_000))
    throw new TypeError("BookAi fixture Core booking timeout must be below 12000ms.");
  if (!pool?.connect || !repositories?.normalizedTurnRepository || !gateway?.invoke || !model
    || !knowledgeGateway?.getApprovedGuidance || !customerResponseOutbox?.enqueue
    || !conversationLanguage?.resolveForTurn || !ticketDeduplication?.process || !escalation?.getTicket) {
    throw new TypeError("Explicit fixture model, typed gateways and durable BookAi services are required.");
  }
  if((model?.providerKind==="gemini-fixture"||dialogueProvider?.requiresGeminiDisclosure)&&requireGeminiDisclosure!==true)
    throw new TypeError("Gemini fixture model requires the exact disclosure mode.");
  // No model or tool gets the database executor.
  const grants = createPostgresTelegramConsentRepository({ executor: pool });
  const memory=createBookAiConversationMemory({pool,clock});
  const router = createBookAiTurnRouter({ model, modelName, classifierConfig, loadEligibility: async ({ conversationId, normalizedTurnId }) => {
    const grant = await grants.loadTurnGrant({ conversationId, normalizedTurnId });
    return { conversationId, consentGranted: Boolean(grant), automationAllowed: Boolean(grant) };
  } });

  async function allowExternalModel(scope,grant,privateFieldPending){
    if(!requireGeminiDisclosure)return true;
    if(privateFieldPending)return false;
    const current=await grants.loadTurnGrant(scope);
    if(!sameGrant(current,grant))return false;
    // Check the exact provider-specific notice and its accepted delivery,
    // bound to the current grant, before each projected free-tier dispatch.
    const proof=await pool.query(`SELECT EXISTS(
      SELECT 1 FROM conversations c
      JOIN telegram_customer_consents consent ON consent.identity_id=c.channel_identity_id
      JOIN outbox_messages o ON o.id=consent.notice_outbox_id AND o.recipient_identity_id=consent.identity_id
      JOIN messages m ON m.id=o.message_id
      WHERE c.id=$1 AND c.status='active' AND c.automation_generation::text=$2
        AND consent.status='granted' AND consent.last_command_sequence::text=$3
        AND o.channel='telegram' AND o.status IN ('sent','delivered','read')
        AND o.provider_message_sequence<consent.last_command_sequence AND m.channel='telegram'
        AND m.direction='outbound' AND m.recipient_channel_identity_id=consent.identity_id
        AND m.metadata_json->>'control'='consent_notice' AND m.metadata_json->>'fixtureProvider'=$4
        AND m.body=$5 AND o.content_json->>'text'=$5) AS accepted`,
      [scope.conversationId,grant.automationGeneration,grant.consentEpoch,GEMINI_FIXTURE_NOTICE_VARIANT,GEMINI_FIXTURE_NOTICE]);
    return proof.rows[0]?.accepted===true;
  }

  async function readStates(conversationId, grant, executor = pool) {
    const rows = await executor.query(
      "SELECT workflow_type, state_json FROM bookai_agent_workflow_states WHERE conversation_id=$1 AND consent_epoch=$2 AND automation_generation=$3 ORDER BY updated_at DESC, last_turn_id DESC",
      [conversationId,grant.consentEpoch,grant.automationGeneration],
    );
    return Object.fromEntries(rows.rows.map(row => [row.workflow_type, stateSchemas[row.workflow_type].parse(row.state_json)]));
  }

  async function saveResult(turn, grant, result, state = null) {
    const checkedResult = resultSchema.parse(result);
    const type = checkedResult.type;
    const checked = state ? stateSchemas[type].parse(state) : null;
    if (checked && checked.conversationId !== turn.conversationId) throw new Error("Workflow scope mismatch.");
    return withTransaction(pool, async client => {
      const current = await createPostgresTelegramConsentRepository({ executor: client }).loadTurnGrant({
        conversationId: turn.conversationId, normalizedTurnId: turn.id, forUpdate: true,
      });
      if (!sameGrant(current,grant)) throw new Error("Grant changed before workflow persistence.");
      if (checked) await client.query(
        `INSERT INTO bookai_agent_workflow_states(conversation_id, consent_epoch, automation_generation, workflow_type, workflow_id, state_json, last_turn_id, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (conversation_id, consent_epoch, automation_generation, workflow_type) DO UPDATE SET
           workflow_id=EXCLUDED.workflow_id, state_json=EXCLUDED.state_json, last_turn_id=EXCLUDED.last_turn_id, updated_at=EXCLUDED.updated_at`,
        [turn.conversationId,grant.consentEpoch,grant.automationGeneration,type,checked.workflowId,checked,turn.id,checked.updatedAt],
      );
      const recorded = await client.query("UPDATE normalized_turns SET bookai_result_json=$2 WHERE id=$1 AND bookai_result_json IS NULL RETURNING id",[turn.id,checkedResult]);
      if (!recorded.rowCount) throw new Error("Turn result already persisted.");
    });
  }

  function scopedGateway(turn, grant, priorBooking, evaluatedAt) {
    return Object.freeze({ enabled: true, async invoke(tool, input, context) {
      if (context?.conversationId !== turn.conversationId || context?.normalizedTurnId !== turn.id) {
        return { ok: false, error: { code: "TOOL_CONTEXT_INVALID", retryable: false } };
      }
      const scope = { conversationId: turn.conversationId, normalizedTurnId: turn.id };
      if (tool === "create_booking") {
        // Reserve the exact, still-current confirmation before any Core side effect.
        // A committed reservation is the retry boundary, not classification time.
        const reserved=await withTransaction(pool, async client => {
          const current = await createPostgresTelegramConsentRepository({ executor: client }).loadTurnGrant({ ...scope, forUpdate: true });
          if (!sameGrant(current,grant)) return { ok: false, error: { code: "TOOL_CONTEXT_INVALID", retryable: false } };
          if (!context.confirmedOperation || !["awaiting_confirmation","failed"].includes(priorBooking?.status) || !priorBooking.review
            || priorBooking.workflowId !== context.invocationId) {
            return { ok: false, error: { code: "BOOKING_CONFIRMATION_REQUIRED", retryable: false } };
          }
          // A confirmation must be authored after an accepted review of the exact current version.
          const proof = await client.query(
            `SELECT MIN(outbox.provider_message_sequence)::text AS review_sequence,
               array_agg(DISTINCT message.id::text) AS review_message_ids,
               array_agg(DISTINCT message.external_message_id) AS review_external_ids
             FROM local_agent_runs run JOIN outbox_messages outbox ON outbox.id=run.outbox_message_id
             JOIN messages message ON message.id=outbox.message_id
             WHERE run.conversation_id=$1 AND run.workflow_id=$2 AND run.workflow_version=$3
               AND run.directive='SHOW_BOOKING_REVIEW' AND outbox.channel='telegram'
               AND outbox.status IN ('sent','delivered','read') AND message.metadata_json->>'consentEpoch'=$4
               AND COALESCE(message.metadata_json->>'automationGeneration','0')=$5`,
            [turn.conversationId,priorBooking.workflowId,priorBooking.review.reviewVersion,grant.consentEpoch,grant.automationGeneration],
          );
          const reviewSequence = Number(proof.rows[0]?.review_sequence);
          const membership = await client.query(
            `SELECT message.metadata_json->>'channelSequence' AS sequence, message.reply_to_message_id::text AS reply_id,
               message.metadata_json->>'replyToExternalMessageId' AS reply_external_id
             FROM normalized_turn_memberships member JOIN messages message ON message.id=member.message_id
             WHERE member.normalized_turn_id=$1`, [turn.id],
          );
          if (!Number.isSafeInteger(reviewSequence) || reviewSequence < 1 || !membership.rowCount ||
            !membership.rows.every(row => Number.isSafeInteger(Number(row.sequence)) && Number(row.sequence)>reviewSequence
              && (!row.reply_id||proof.rows[0].review_message_ids?.includes(row.reply_id))
              && (!row.reply_external_id||proof.rows[0].review_external_ids?.includes(row.reply_external_id)))) {
            return { ok: false, error: { code: "BOOKING_CONFIRMATION_REQUIRED", retryable: false } };
          }
          // A permanent Core fence is never another submission. Normal
          // staff pause/release invalidates the historical workflow scope;
          // this is an additional fail-closed check before any new marker.
          const fenced=await client.query("SELECT 1 FROM booking_idempotency_records WHERE idempotency_key=$1 AND status='fenced'",[context.idempotencyKey]);
          if(fenced.rowCount)return {ok:false,error:{code:"BOOKING_CONFIRMATION_REQUIRED",retryable:false}};
          const inputDigest=createHash("sha256").update(JSON.stringify(input)).digest("hex");
          const candidate={workflowId:priorBooking.workflowId,reviewVersion:priorBooking.review.reviewVersion,
            consentEpoch:grant.consentEpoch,automationGeneration:grant.automationGeneration,idempotencyKey:context.idempotencyKey,inputDigest,evaluatedAt};
          const stored=(await client.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[turn.id])).rows[0]?.bookai_booking_authorization_json;
          if(stored){
            const exact=bookingAuthorizationSchema.parse(stored);
            if(Object.keys(candidate).some(key=>candidate[key]!==exact[key])) return {ok:false,error:{code:"BOOKING_CONFIRMATION_REQUIRED",retryable:false}};
            return {ok:true,authorization:exact};
          }
          const authorizedAt=new Date(clock()).toISOString();
          const reviewRequested=Date.parse(priorBooking.confirmation.requestedAt);
          if(!Number.isFinite(reviewRequested)||Date.parse(authorizedAt)-reviewRequested>configs.booking.confirmationMaxAgeMs||
             Date.parse(authorizedAt)-Date.parse(priorBooking.updatedAt)>=BOOKING_DRAFT_DEFAULT_INACTIVITY_TTL_MS){
            return {ok:false,error:{code:"BOOKING_CONFIRMATION_REQUIRED",retryable:false}};
          }
          const authorization=bookingAuthorizationSchema.parse({...candidate,authorizedAt});
          const saved=await client.query("UPDATE normalized_turns SET bookai_booking_authorization_json=$2 WHERE id=$1 AND bookai_booking_authorization_json IS NULL RETURNING id",[turn.id,authorization]);
          if(!saved.rowCount)throw new Error("Booking authorization already reserved.");
          return {ok:true,authorization};
        });
        if(!reserved.ok)return reserved;
        // Recheck the current consent/automation scope and exact durable marker
        // under locks and hold them for the bounded Core API submission.
        return withTransaction(pool, async client=>{
          const current=await createPostgresTelegramConsentRepository({executor:client}).loadTurnGrant({...scope,forUpdate:true});
          if(!sameGrant(current,grant))return {ok:false,error:{code:"TOOL_CONTEXT_INVALID",retryable:false}};
          const stored=(await client.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[turn.id])).rows[0]?.bookai_booking_authorization_json;
          const authorization=bookingAuthorizationSchema.safeParse(stored);
          if(!authorization.success||Object.keys(reserved.authorization).some(key=>authorization.data[key]!==reserved.authorization[key])){
            return {ok:false,error:{code:"BOOKING_CONFIRMATION_REQUIRED",retryable:false}};
          }
          return gateway.invoke(tool,input,context);
        });
      }
      const current = await grants.loadTurnGrant(scope);
      if (!sameGrant(current,grant)) return { ok: false, error: { code: "TOOL_CONTEXT_INVALID", retryable: false } };
      return gateway.invoke(tool, input, context);
    } });
  }

  async function finish(client, turnId, status, failureCode = null) {
    const at = new Date(clock()).toISOString();
    await client.query("UPDATE normalized_turns SET status=$2, failure_code=$3, completed_at=$4, updated_at=$4 WHERE id=$1 AND status='processing'", [turnId,status,failureCode,at]);
  }

  async function verifyFixtureSchema(executor = pool) {
    const schema = await executor.query("SELECT current_schema() AS schema");
    assertGeneratedTestSchema(schema.rows[0]?.schema);
  }

  async function processReadyTurn(turnId) {
    await verifyFixtureSchema();
    const turnRow = await repositories.normalizedTurnRepository.findById(turnId);
    if (!turnRow || !["ready","processing"].includes(turnRow.status)) return { outcome: "noop" };
    const lock = await pool.connect();
    let locked = false, phase="claim";
    try {
      await verifyFixtureSchema(lock);
      const claimed = await lock.query("SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked", [`bookai-agent:${turnRow.conversationId}`]);
      locked = claimed.rows[0]?.locked === true;
      if (!locked) return { outcome: "busy" };
      const update = await lock.query(
        `UPDATE normalized_turns turn SET status='processing', processing_started_at=$2, updated_at=$2,
           bookai_attempt_count=bookai_attempt_count+1
         WHERE turn.id=$1 AND turn.status IN ('ready','processing') AND turn.bookai_attempt_count < 3
           AND EXISTS (SELECT 1 FROM conversations conversation JOIN channel_identities identity ON identity.id=conversation.channel_identity_id
             WHERE conversation.id=turn.conversation_id AND identity.channel='telegram')
           AND NOT EXISTS (
           SELECT 1 FROM normalized_turns prior WHERE prior.conversation_id=turn.conversation_id
             AND prior.status IN ('ready','processing') AND (prior.created_at,prior.id)<(turn.created_at,turn.id)
         ) RETURNING turn.id`, [turnId,new Date(clock()).toISOString()],
      );
      if (!update.rowCount) {
        const exhausted = await lock.query(
          `UPDATE normalized_turns turn SET status='failed', failure_code='bookai_attempts_exhausted', completed_at=$2, updated_at=$2
           WHERE turn.id=$1 AND turn.status='processing' AND turn.bookai_attempt_count>=3
             AND EXISTS (SELECT 1 FROM conversations conversation JOIN channel_identities identity ON identity.id=conversation.channel_identity_id
               WHERE conversation.id=turn.conversation_id AND identity.channel='telegram')
           RETURNING turn.id`, [turnId,new Date(clock()).toISOString()],
        );
        return { outcome: exhausted.rowCount ? "failed" : "deferred" };
      }
      phase="eligibility";
      const scope = { conversationId: turnRow.conversationId, normalizedTurnId: turnId };
      const grant = await grants.loadTurnGrant(scope);
      if (!grant) { await finish(lock, turnId, "failed", "consent_scope_blocked"); return { outcome: "blocked" }; }
      // A prior authorization with no positively recorded Core outcome may
      // already have created a booking. Do not permit new automated work in
      // that scope until a human reviews and explicitly releases it.
      const held=(await listUnresolvedBookingAuthorizations(lock,turnRow.conversationId,turnId))[0];
      phase="routing";
      const parts = await repositories.normalizedTurnRepository.listParts(turnId);
      let turn = normalizedTurnSchema.parse({ id: turnId, conversationId: turnRow.conversationId,
        processingBatchId: turnRow.processingBatchId, parts: parts.map(p => p.contract),
        createdAt: turnRow.createdAt, replyReference: null, languageHint: null, channel: "telegram", metadata: {} });
      const record = (await lock.query("SELECT bookai_route_json, bookai_result_json, bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[turnId])).rows[0];
      let decision = record.bookai_route_json ? routeSchema.parse(record.bookai_route_json) : null;
      const evaluatedAt=decision?.evaluatedAt || new Date(clock()).toISOString();
      const authorization=record.bookai_booking_authorization_json?bookingAuthorizationSchema.parse(record.bookai_booking_authorization_json):null;
      const workflowEvaluatedAt=authorization?.evaluatedAt||new Date(clock()).toISOString();
      const evaluationClock=()=>new Date(workflowEvaluatedAt);
      const policy=decision?.policy || (await conversationLanguage.resolveForTurn({conversationId:turn.conversationId,normalizedTurn:turn})).policy;
      turn=attachCustomerLanguageMetadata(turn,policy);
      const states = await readStates(turn.conversationId, grant);
      const privateFieldPending=Boolean(requireGeminiDisclosure&&(
        ["ASK_CUSTOMER_NAME","ASK_PHONE","ASK_EMAIL","ASK_POSTCODE","ASK_SCHEDULE","SHOW_BOOKING_REVIEW","ASK_CONFIRMATION"].includes(states.booking?.nextAction)||
        ["ASK_STATUS_REFERENCE","ASK_STATUS_VERIFICATION","CLARIFY_STATUS_REFERENCE"].includes(states.status?.nextAction)));
      // Memory is a read-only, scope-checked hint; never feed historical text
      // into booking extraction, confirmation, or the external Gemini fixture.
      let memoryContext=null, retrievedMemory=null;
      const currentText=parts.filter(p=>p.contract?.type==="text").map(p=>p.contract.text).join(" ");
      const recall=memoryRecallRequest(currentText);
      const replyRequested=(await lock.query(`SELECT EXISTS(SELECT 1 FROM normalized_turn_memberships member
        JOIN messages message ON message.id=member.message_id AND message.conversation_id=member.conversation_id
        WHERE member.normalized_turn_id=$1 AND member.conversation_id=$2
          AND (message.reply_to_message_id IS NOT NULL OR message.metadata_json ? 'replyToExternalMessageId')) AS requested`,
      [turn.id,turn.conversationId])).rows[0]?.requested===true;
      if(!held&&!record.bookai_result_json&&(!privateFieldPending||replyRequested)){
        try{
          const context=await memory.load({...scope,grant,query:currentText,activeWorkflows:Object.entries(states)
            .filter(([type,state])=>!terminal[type].has(state.status))
            .map(([type,state])=>({type,id:state.workflowId,status:state.status,nextAction:state.nextAction||null,sourceTurnIds:state.sourceTurnIds}))});
          retrievedMemory=context;
          if(context&&!requireGeminiDisclosure&&!privateFieldPending&&allowsLocalMemoryHints(model)&&(context.recent.length||context.replyMissing||context.explicitReply))
            memoryContext=projectMemoryForModel(context);
        }catch{try{logger?.warn?.("bookai_memory_unavailable",{phase:"context"});}catch{/* Logging is non-authoritative. */}}
      }
      const replyUnavailable=replyRequested&&(!retrievedMemory||retrievedMemory.replyMissing||!retrievedMemory.explicitReply);
      if (!decision) {
        const routing = held ? {route:"human_help",classification:intentClassifierResultSchema.parse({
          intent:"human_help",confidence:1,source:"rule",requiresClarification:false,reasonCodes:["BOOKING_REVIEW_REQUIRED"],
          classifierVersion:"intent-classifier-v1",policyVersion:"intent-policy-v1",
        })} : await router.route({ normalizedTurn: turn,memoryContext,allowModel:!recall&&!replyUnavailable&&await allowExternalModel(scope,grant,privateFieldPending) });
        if (routing.route === "blocked") { await finish(lock, turnId, "failed", "consent_scope_blocked"); return { outcome: "blocked" }; }
        let type = routing.route,classification=routing.classification;
        // Explicit rule-based intent switches and a human-help route win. Otherwise
        // deterministic expected fields/confirmation take priority over model routing.
        const replyClarification=replyUnavailable&&!held&&type!=="human_help"&&!routing.classification.reasonCodes.some(code=>HARD_POLICY.has(code));
        if(replyClarification){
          type="unknown";
          classification=intentClassifierResultSchema.parse({intent:"unknown",confidence:0,source:"fallback",requiresClarification:true,
            reasonCodes:["AMBIGUOUS_INTENT","SAFE_FALLBACK"],classifierVersion:"intent-classifier-v1",policyVersion:"intent-policy-v1"});
        }else if (routing.classification.source !== "rule" && type !== "human_help" &&
          !routing.classification.reasonCodes.some(code => HARD_POLICY.has(code))) {
          for (const candidate of Object.keys(states)) {
            if (states[candidate] && !terminal[candidate].has(states[candidate].status) && isWorkflowFollowUp(candidate,states[candidate],turn)) { type = candidate; break; }
          }
        }
        const memoryRecall=Boolean(recall&&!replyClarification&&!held&&!privateFieldPending&&!routing.classification.reasonCodes.some(code=>HARD_POLICY.has(code)));
        if(memoryRecall)type="unknown";
        decision=routeSchema.parse({type, classification,policy,evaluatedAt,...(memoryRecall?{memoryRecall:true}:{}),...(replyClarification?{replyClarification:true}:{})});
        await withTransaction(pool, async client => {
          const current=await createPostgresTelegramConsentRepository({executor:client}).loadTurnGrant({...scope,forUpdate:true});
          if(!sameGrant(current,grant)) throw new Error("Grant changed before route persistence.");
          const saved=await client.query("UPDATE normalized_turns SET bookai_route_json=$2 WHERE id=$1 AND bookai_route_json IS NULL RETURNING id",[turnId,decision]);
          if(!saved.rowCount) throw new Error("Route already bound.");
        });
      }
      const question=held?"Booking outcome requires staff review":parts.map(p=>p.contract?.type==="text"?p.contract.text:"").filter(Boolean).join(" ");
      async function escalateIfNeeded({guidanceOutcome=null,sourceWorkflowId=null}={}){
        const input={conversationId:turn.conversationId,sourceTurnId:turn.id,sourceWorkflowId,
          sourceRunId:null,intentClassification:decision.classification,workflowContext:null,language:policy.locale,
          contentTrust:question?"customer_authored":"none",guidanceOutcome};
        const policyDecision=evaluateUnknownAnswerPolicy(input);
        if(policyDecision.action!=="escalate") return null;
        const fingerprint=createHash("sha256").update(held?`booking-review:${held.id}:${grant.consentEpoch}:${grant.automationGeneration}`:`${grant.consentEpoch}:${grant.automationGeneration}:${createTicketQuestionFingerprint({question,category:policyDecision.category,language:policy.locale})}`).digest("hex");
        return withTransaction(pool,async client=>{
          const current=await createPostgresTelegramConsentRepository({executor:client}).loadTurnGrant({...scope,forUpdate:true});
          if(!sameGrant(current,grant)) throw new Error("Grant changed before ticket creation.");
          const result=await ticketDeduplication.process({...input,normalizedQuestionFingerprint:fingerprint,createOperationId:turn.id});
          if(!result.ticket||!["pending","notified","answered","delivery_pending"].includes(result.ticket.status)) throw new Error("Escalation could not be scheduled.");
          return result.ticket;
        });
      }
      phase="workflow";
      let checkpoint=record.bookai_result_json ? resultSchema.parse(record.bookai_result_json) : null;
      // Never run a previously classified business path against a newly
      // discovered hold. A held turn can only produce the fixed follow-up.
      if (held && decision.type!=="human_help") {
        await finish(lock,turnId,"failed","booking_resolution_required");
        return {outcome:"blocked"};
      }
      if (!checkpoint) {
        const type=decision.type;
        // Match the existing booking draft inactivity policy without allowing
        // a later retry to change the original turn's confirmation clock.
        const bookingExpired=states.booking && Date.parse(workflowEvaluatedAt)-Date.parse(states.booking.updatedAt)>=BOOKING_DRAFT_DEFAULT_INACTIVITY_TTL_MS;
        const scoped=scopedGateway(turn,grant,bookingExpired?null:states.booking,workflowEvaluatedAt);
        if((decision.replyClarification||replyUnavailable&&!authorization&&!held&&type!=="human_help"&&!decision.classification.reasonCodes.some(code=>HARD_POLICY.has(code)))) {
          const language=/[\u0600-\u06ff]/u.test(currentText)?"fa":/(ghablan|yadet)/i.test(currentText)?"fa-Latn":policy.locale==="tr"?"tr":"en";
          const directive=conversationReplyDirectiveSchema.parse({action:"CONVERSATION_REPLY",conversationId:turn.conversationId,
            workflowId:turn.id,version:1,kind:"clarify",language});
          checkpoint={type:"conversation",workflowId:turn.id,workflowVersion:1,directive};
          await saveResult(turn,grant,checkpoint);
        }else if(decision.memoryRecall&&recall){
          const current=await grants.loadTurnGrant(scope);
          if(!sameGrant(current,grant))throw new Error("Grant changed before memory recap.");
          const language=/[\u0600-\u06ff]/u.test(currentText)?"fa":/(ghablan|yadet)/i.test(currentText)?"fa-Latn":policy.locale==="tr"?"tr":"en";
          const directive=conversationReplyDirectiveSchema.parse({action:"CONVERSATION_REPLY",conversationId:turn.conversationId,
            workflowId:turn.id,version:1,kind:"recall",language,topics:recallServiceTopics(retrievedMemory,recall)});
          checkpoint={type:"conversation",workflowId:turn.id,workflowVersion:1,directive};
          await saveResult(turn,grant,checkpoint);
        }else if (stateSchemas[type]) {
          let previousState=states[type]||null;
          const expired=previousState&&(type==="booking"?bookingExpired:Date.parse(workflowEvaluatedAt)>=Date.parse(previousState.expiresAt));
          if(previousState&&(expired||(terminal[type].has(previousState.status)&&previousState.lastAppliedTurnId!==turn.id))) previousState=null;
          const args={normalizedTurn:turn,previousState,gateway:scoped,config:configs[type],clock:evaluationClock,knowledgeGateway};
          const result=type==="booking" ? await advanceBookingWorkflow(args)
            : type==="status" ? await advanceStatusWorkflow(args) : await advanceRepairGuidanceWorkflow(args);
          checkpoint={type,workflowId:result.state.workflowId,workflowVersion:result.state.version,directive:result.directive};
          // Preserve the fixed safety response instead of replacing it with a generic follow-up.
          if(type==="repair_guidance") await escalateIfNeeded({guidanceOutcome:result.directive,sourceWorkflowId:result.state.workflowId});
          await saveResult(turn,grant,checkpoint,result.state);
        } else {
          const ticket=await escalateIfNeeded();
          if(!ticket){
            checkpoint={type:"no_response"};
            const clarification=evaluateUnknownAnswerPolicy({conversationId:turn.conversationId,sourceTurnId:turn.id,
              sourceWorkflowId:null,sourceRunId:null,intentClassification:decision.classification,workflowContext:null,language:policy.locale,
              contentTrust:question?"customer_authored":"none",guidanceOutcome:null});
            if(dialogueProvider && decision.type==="unknown" && clarification.action==="clarify" &&
               question && !decision.classification.reasonCodes.some(code=>HARD_POLICY.has(code))){
              const current=await grants.loadTurnGrant(scope);
              if(!sameGrant(current,grant))throw new Error("Grant changed before conversation reply.");
              const selected=await dialogueProvider.choose({text:question,policyLocale:policy.locale,
                activeWorkflow:retrievedMemory?.replyMissing||retrievedMemory?.explicitReply
                  ? (retrievedMemory.activeWorkflows.find(w=>w.sourceTurnIds?.includes(retrievedMemory.explicitReply?.sourceTurnId))?.type||null)
                  : (Object.keys(states).find(key=>!terminal[key].has(states[key].status))||null),memoryContext:dialogueProvider.allowsHistoricalHints===true?memoryContext:null,allowModel:await allowExternalModel(scope,grant,privateFieldPending)});
              const directive=conversationReplyDirectiveSchema.parse({action:"CONVERSATION_REPLY",conversationId:turn.conversationId,
                workflowId:turn.id,version:1,...selected,...(retrievedMemory?.replyMissing?{kind:"clarify"}:{})});
              checkpoint={type:"conversation",workflowId:turn.id,workflowVersion:1,directive};
            }
          }else {
            const workflowId=ticket.ticketId,workflowVersion=ticket.stateVersion;
            checkpoint={type:"escalation_follow_up",workflowId,workflowVersion,directive:createEscalationFollowUpDirective({
              conversationId:turn.conversationId,ticketId:workflowId,ticketState:ticket.status,stateVersion:workflowVersion,locale:policy.locale})};
          }
          await saveResult(turn,grant,checkpoint);
        }
      }
      if(checkpoint.type==="no_response"){await finish(lock,turnId,"completed");return {outcome:"no_automated_response"};}
      // A linked completed run with the exact source, directive and Outbox is
      // evidence of atomic submission, not merely an execution of the workflow.
      const existing=await lock.query(
        `SELECT run.run_id FROM local_agent_runs run
         JOIN outbox_messages outbox ON outbox.id=run.outbox_message_id AND outbox.conversation_id=run.conversation_id AND outbox.channel=run.channel
         JOIN messages message ON message.id=outbox.message_id AND message.conversation_id=run.conversation_id
         WHERE run.source_turn_id=$1 AND run.conversation_id=$2 AND run.workflow_id=$3 AND run.workflow_version=$4
           AND run.workflow_type=$5 AND run.directive=$6 AND run.response_request_id=$1 AND run.response_id IS NOT NULL
           AND run.channel='telegram' AND run.route='customer_response' AND run.status='completed'
           AND message.metadata_json->>'consentEpoch'=$7 AND message.metadata_json->>'sourceTurnId'=$1::text
           AND COALESCE(message.metadata_json->>'automationGeneration','0')=$8
           AND message.metadata_json->>'responseId'=run.response_id::text`,
        [turnId,turn.conversationId,checkpoint.workflowId,checkpoint.workflowVersion,checkpoint.type,
          checkpoint.type==="escalation_follow_up"?checkpoint.directive.responseKey:checkpoint.directive.action,grant.consentEpoch,grant.automationGeneration]);
      if(existing.rowCount){await finish(lock,turnId,"completed");return {outcome:"completed",route:checkpoint.type};}
      // Operator progress can supersede an unsent follow-up. Do not replace a
      // submitted response, but refresh its checkpoint to the active ticket.
      if(checkpoint.type==="escalation_follow_up"){
        const ticket=await escalation.getTicket({ticketId:checkpoint.workflowId,conversationId:turn.conversationId});
        if(!ticket) throw new Error("Ticket unavailable.");
        if(ticket.stateVersion!==checkpoint.workflowVersion){
          const next=["pending","notified","answered","delivery_pending"].includes(ticket.status)
            ? {type:checkpoint.type,workflowId:ticket.ticketId,workflowVersion:ticket.stateVersion,directive:createEscalationFollowUpDirective({
              conversationId:turn.conversationId,ticketId:ticket.ticketId,ticketState:ticket.status,stateVersion:ticket.stateVersion,locale:policy.locale})}
            : {type:"no_response"};
          checkpoint=resultSchema.parse(next);
          await withTransaction(pool,async client=>{
            const current=await createPostgresTelegramConsentRepository({executor:client}).loadTurnGrant({...scope,forUpdate:true});
            if(!sameGrant(current,grant)) throw new Error("Grant changed before ticket checkpoint refresh.");
            await client.query("UPDATE normalized_turns SET bookai_result_json=$2 WHERE id=$1",[turnId,checkpoint]);
          });
          if(checkpoint.type==="no_response"){await finish(lock,turnId,"completed");return {outcome:"no_automated_response"};}
        }
      }
      phase="response";
      const {type,workflowId,workflowVersion,directive}=checkpoint;
      const response = createCustomerResponseFlow({ config: { enabled: true }, enqueue: customerResponseOutbox.enqueue, approvedGuidanceResolver,
        getCurrentWorkflowVersion: async ({ workflowType, workflowId: requestedId }) => {
          if (workflowType === "escalation_follow_up") return (await escalation.getTicket({ ticketId: requestedId, conversationId: turn.conversationId }))?.stateVersion;
          if(workflowType==="conversation"){
            const row=(await pool.query("SELECT bookai_result_json FROM normalized_turns WHERE id=$1 AND conversation_id=$2",[turn.id,turn.conversationId])).rows[0];
            const current=resultSchema.safeParse(row?.bookai_result_json);
            return requestedId===turn.id&&current.success&&current.data.type==="conversation"&&current.data.workflowId===requestedId?current.data.workflowVersion:null;
          }
          const stored = (await readStates(turn.conversationId, grant))[workflowType];
          return stored?.workflowId === requestedId ? stored.version : null;
        } });
      await response.submit(createCustomerResponseRequest({ conversationId: turn.conversationId, normalizedTurnId: turn.id,
        channel: "telegram", workflowType: type, workflowId, workflowVersion, directive,
        languagePolicyResult: policy, responseRequestId: turn.id }));
      await finish(lock, turnId, "completed");
      return { outcome: "completed", route: type };
    } catch {
      try { logger?.warn?.("bookai_turn_deferred",{phase}); } catch { /* logging never changes outcome */ }
      // Keep a claimed turn recoverable: repeat processing has stable Core and Outbox idempotency.
      return { outcome: "deferred" };
    } finally {
      let unlockFailure;
      if (locked) {
        try { await lock.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [`bookai-agent:${turnRow.conversationId}`]); }
        catch (error) { unlockFailure=error; }
      }
      // A pooled connection with an unverified session lock must be discarded.
      lock.release(unlockFailure);
    }
  }

  let lastMemoryExpiry=0;
  async function scanOnce({ limit = 20 } = {}) {
    await verifyFixtureSchema();
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError("Invalid scan limit.");
    const now=new Date(clock()).getTime();
    if(now-lastMemoryExpiry>=60_000||now<lastMemoryExpiry){
      lastMemoryExpiry=now;
      try{await memory.purgeExpired();}catch{try{logger?.warn?.("bookai_memory_unavailable",{phase:"expiry"});}catch{/* No source retention is changed. */}}
    }
    const result = await pool.query(
      `SELECT turn.id FROM normalized_turns turn JOIN conversations conversation ON conversation.id=turn.conversation_id
       JOIN channel_identities identity ON identity.id=conversation.channel_identity_id
       WHERE identity.channel='telegram' AND turn.status IN ('ready','processing') ORDER BY turn.created_at,turn.id LIMIT $1`, [limit],
    );
    const outcomes = [];
    for (const row of result.rows) outcomes.push(await processReadyTurn(row.id));
    return outcomes;
  }
  return Object.freeze({ processReadyTurn, scanOnce });
}
