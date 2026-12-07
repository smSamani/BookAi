import { createBookAiConversationMemory } from "../services/bookAiConversationMemory.js";
import assert from "node:assert/strict";
import { createTurnAssemblyService } from "../services/turnAssembly.js";
import { resolveTurnAssemblyConfig } from "../config/turnAssembly.js";
import { Usage } from "@openai/agents-core";
import { createBookAiFixtureRetentionService } from "../services/bookAiFixtureRetentionService.js";
import { createInitialBookingWorkflowState } from "../../agent/src/booking/state.js";
import { createBookAiTurnProcessor } from "../services/bookAiTurnProcessor.js";
import { createAgentToolGateway } from "../../agent/src/tools/gateway.js";
import { resolveToolGatewayConfig } from "../../agent/src/tools/config.js";
import { randomUUID } from "node:crypto";
import { describe, it, beforeEach, afterEach } from "node:test";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { createRecipientTargetProtector } from "../security/recipientTargetProtector.js";
import { createTelegramCustomerIngressService } from "../services/telegramCustomerIngressService.js";
import { createTelegramCustomerAdapter } from "../integrations/telegram/customerAdapter.js";
import { resolveTelegramCustomerConfig } from "../config/telegramCustomer.js";
import { resolveRuntimeConfig } from "../config/runtime.js";
import { createRuntime } from "../createRuntime.js";
import { createServer } from "../app.js";
import { createCustomerResponseRequest, createCustomerResponseFlow } from "../../agent/src/response/flow.js";
import { createCustomerResponseOutboxService } from "../services/customerResponseOutboxService.js";
import { createEscalationService } from "../services/escalationService.js";
import { createEscalationAnswerDeliveryService } from "../services/escalationAnswerDeliveryService.js";
import { createOutboundDeliveryService } from "../services/outboundDeliveryService.js";

const availability = await probeTestDatabase();
if(process.env.REQUIRE_POSTGRES_TESTS==="true"&&!availability.available)throw new Error("Required BookAi PostgreSQL fixture unavailable.");
const fixtureSecret = "fixture_customer_" + "x".repeat(32);
const env = {
  TELEGRAM_CUSTOMER_BOT_ENABLED: "true",
  TELEGRAM_CUSTOMER_BOT_TOKEN: "100001:" + "f".repeat(35),
  TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN: fixtureSecret,
};
const request = { headers: { "x-telegram-bot-api-secret-token": fixtureSecret } };
const raw = (userId, sequence, updateId, text) => Buffer.from(JSON.stringify({
  update_id: updateId,
  message: { message_id: sequence, from: { id: userId, is_bot: false },
    chat: { id: userId, type: "private" }, date: 1_800_000_000, text },
}));
const protector = createRecipientTargetProtector({ key: Buffer.alloc(32, 17) });
const config = {
  enabled: true, leaseDurationMs: 30_000, maxAttempts: 3, retryBaseDelayMs: 100, retryMaxDelayMs: 1_000,
};

describe("BookAi Telegram durable customer inbox, consent and mock Outbox", { skip: !availability.available }, () => {
  let database, repos, adapter, ingress, consentRepo, dispatcher, sends, wake, lastSequence;
  beforeEach(async () => {
    database = await createIsolatedTestDatabase();
    repos = createPostgresRepositories({ pool: database.pool });
    consentRepo = createPostgresTelegramConsentRepository({ executor: database.pool });
    sends = []; wake = []; lastSequence = new Map();
    adapter = createTelegramCustomerAdapter({ config: resolveTelegramCustomerConfig({ env }), fetchImpl: async (_url, options) => {
      const input = JSON.parse(options.body);
      sends.push(input);
      const chat = Number(input.chat_id);
      const sequence = (lastSequence.get(chat) || 0) + 1;
      lastSequence.set(chat, sequence);
      return new Response(JSON.stringify({ ok: true, result: { message_id: sequence, chat: { id: chat } } }),
        { status: 200, headers: { "content-type": "application/json" } });
    } });
    ingress = createTelegramCustomerIngressService({ pool: database.pool, adapter, recipientTargetProtector: protector,
      conversationProcessing: { enabled: true, enqueueConversation: async (id) => wake.push(id) } });
    dispatcher = createOutboundDeliveryService({ outboxRepository: repos.outboxRepository, recipientTargetProtector: protector,
      telegramCustomerAdapter: adapter, config });
  });
  afterEach(async () => { adapter?.close(); await database?.cleanup(); });

  async function send(user, sequence, event, text) {
    lastSequence.set(user, Math.max(lastSequence.get(user) || 0, sequence));
    return ingress.handle({ rawBody: raw(user, sequence, event, text), request });
  }
  async function noticeFor(user) {
    const update = adapter.acceptWebhook({ payload: JSON.parse(raw(user, 1, 1, "/start").toString()), request });
    const identity = await repos.channelIdentityRepository.findChannelIdentityByExternalId("telegram", update.senderExternalId);
    const consent = await consentRepo.find(identity.id);
    const conversation = await repos.conversationRepository.findActiveConversationByIdentity(identity.id);
    return { identity, consent, conversation };
  }
  async function queueResponse({ identity, conversation }, text) {
    const grant = await consentRepo.find(identity.id);
    const message = await repos.messageRepository.createMessage({
      conversationId: conversation.id, channel: "telegram", direction: "outbound", contentType: "text", senderType: "agent",
      metadata: { consentEpoch: String(grant.lastCommandSequence) },
      recipientChannelIdentityId: identity.id, body: text, status: "queued",
    });
    const outbox = await repos.outboxRepository.createOutboxMessage({
      conversationId: conversation.id, channel: "telegram", messageId: message.id, recipientIdentityId: identity.id,
      content: { type: "text", text }, idempotencyKey: `fixture-${randomUUID()}`,
    });
    return outbox.outbox.id;
  }

  async function seedTurn(conversationId, messages) {
    const turnId = randomUUID();
    const at = messages[0].createdAt;
    const last = messages.at(-1).createdAt;
    await database.pool.query(
      `INSERT INTO normalized_turns (id, conversation_id, processing_batch_id, status, first_message_at,
        last_message_at, quiet_window_until, maximum_wait_until, version, created_at, updated_at, ready_at)
       VALUES ($1,$2,$3,'ready',$4,$5,$5,$5,0,$4,$5,$5)`,
      [turnId, conversationId, randomUUID(), at, last],
    );
    for (const [position, message] of messages.entries()) { await database.pool.query(
      `INSERT INTO normalized_turn_memberships (normalized_turn_id, conversation_id, message_id, message_position, received_at)
       VALUES ($1,$2,$3,$4,$5)`, [turnId, conversationId, message.id, position, message.createdAt],
    );
      await database.pool.query(
        `INSERT INTO normalized_turn_parts(id,normalized_turn_id,conversation_id,message_id,source_message_id,sequence_number,part_type,part_json)
         VALUES ($1,$2,$3,$1,$1,$4,'text',$5)`,
        [message.id,turnId,conversationId,position,{id:message.id,type:"text",sequence:position,arrivalOrder:position,arrivedAt:message.createdAt,replyReference:null,metadata:{},text:message.body}],
      );
    }
    return turnId;
  }

  async function grantAndTurn(user = 200001, eventBase = 1) {
    await send(user, 1, eventBase, "/start");
    const fixture = await noticeFor(user);
    await dispatcher.process(fixture.consent.noticeOutboxId);
    await send(user, 3, eventBase + 1, "/consent");
    await send(user, 4, eventBase + 2, "Synthetic status inquiry");
    const messages = await repos.messageRepository.listMessagesForConversation(fixture.conversation.id);
    const message = messages.find(m => m.direction === "inbound");
    const turnId = await seedTurn(fixture.conversation.id, [message]);
    await repos.conversationRepository.updateConversationActivity(fixture.conversation.id, { language: "en" });
    return { ...fixture, turnId, message };
  }

  it("isolates durable hybrid memory by client, current grant, reply and retention", {timeout:30000}, async()=>{
    const a=await grantAndTurn(200001,1);
    const b=await grantAndTurn(200002,20);
    await database.pool.query("UPDATE normalized_turns SET status='completed' WHERE id=ANY($1::uuid[])",[[a.turnId,b.turnId]]);
    // Use a real fixture ingress message and separate turn for each customer.
    await send(200001,5,4,"My iPhone display cracked");
    await send(200002,5,23,"Samsung battery warranty");
    const am=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.body==="My iPhone display cracked");
    const bm=(await repos.messageRepository.listMessagesForConversation(b.conversation.id)).find(m=>m.body==="Samsung battery warranty");
    const at=await seedTurn(a.conversation.id,[am]),bt=await seedTurn(b.conversation.id,[bm]);
    await database.pool.query("UPDATE normalized_turns SET status='completed' WHERE id=ANY($1::uuid[])",[[at,bt]]);
    await send(200001,6,5,"What did we discuss about screen?");
    const follow=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.body==="What did we discuss about screen?");
    const turn=await seedTurn(a.conversation.id,[follow]);
    await database.pool.query("UPDATE messages SET metadata_json=metadata_json || jsonb_build_object('replyToExternalMessageId',$2::text) WHERE id=$1",[follow.id,am.externalMessageId]);
    // Ensure deterministic chronology regardless of the fixture timer resolution.
    await database.pool.query("UPDATE normalized_turns SET created_at=created_at+interval '1 hour' WHERE id=$1",[turn]);
    const grant=await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:turn});
    const memory=createBookAiConversationMemory({pool:database.pool});
    const input={conversationId:a.conversation.id,normalizedTurnId:turn,grant,query:"broken screen"};
    await database.pool.query("UPDATE telegram_customer_consents SET notice_version='telegram-consent-v3' WHERE identity_id=$1",[a.identity.id]);
    assert.equal(await memory.load(input),null);
    await database.pool.query("UPDATE telegram_customer_consents SET notice_version='telegram-consent-v4' WHERE identity_id=$1",[a.identity.id]);
    const context=await memory.load(input);
    assert.equal(context.explicitReply.id,am.id);
    assert.equal(context.recalled[0].id,am.id);
    assert.ok(!JSON.stringify(context).includes("Samsung battery warranty"));
    if(process.env.REQUIRE_MEMORY_NATIVE==="true")assert.deepEqual(context.retrievalMode,{vectorBackend:"pgvector",lexicalBackend:"pg_trgm"});
    const filtered=await memory.load({...input,speaker:"agent"});
    assert.deepEqual(filtered.recalled,[]);
    await database.pool.query("UPDATE messages SET metadata_json=metadata_json || jsonb_build_object('replyToExternalMessageId',$2::text) WHERE id=$1",[follow.id,bm.externalMessageId]);
    const missing=await memory.load(input);
    assert.equal(missing.replyMissing,true);assert.equal(missing.explicitReply,null);
    await database.pool.query("UPDATE messages SET metadata_json=metadata_json || jsonb_build_object('replyToExternalMessageId',$2::text) WHERE id=$1",[follow.id,am.externalMessageId]);

    const cache=await database.pool.query("SELECT message_id,embedding_model,embedding FROM bookai_conversation_memory WHERE conversation_id=$1",[a.conversation.id]);
    assert.ok(cache.rows.some(r=>r.message_id===am.id&&r.embedding.length===96));
    assert.deepEqual(await memory.load(input),context);
    await database.pool.query("UPDATE messages SET sanitized_text='camera lens' WHERE id=$1",[am.id]);
    assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookai_conversation_memory WHERE message_id=$1",[am.id])).rows[0].n,0);
    const modified=await memory.load(input);
    assert.equal(modified.explicitReply.text,"camera lens");
    await database.pool.query("UPDATE messages SET sanitized_text='Hello' WHERE id=$1",[am.id]);
    await memory.load(input);
    assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookai_conversation_memory WHERE message_id=$1",[am.id])).rows[0].n,0);
    await database.pool.query("UPDATE messages SET sanitized_text=$2 WHERE id=$1",[am.id,am.body]);
    assert.deepEqual(await memory.load(input),context);
    assert.equal(await memory.load({...input,conversationId:b.conversation.id}),null);
    // Physically purge only expired derived vectors; original evidence remains.
    const expired=createBookAiConversationMemory({pool:database.pool,clock:()=>new Date(Date.parse(am.createdAt)+30*86400000)});
    const boundary=await expired.load(input);
    assert.equal(boundary.explicitReply,null);assert.equal(boundary.replyMissing,true);
    assert.ok(!boundary.recent.some(row=>row.id===am.id));
    const allExpired=createBookAiConversationMemory({pool:database.pool,clock:()=>new Date(Date.now()+31*86400000)});
    await allExpired.purgeExpired();
    assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookai_conversation_memory WHERE conversation_id=$1",[a.conversation.id])).rows[0].n,0);
    assert.equal((await database.pool.query("SELECT count(*)::int n FROM messages WHERE id=$1",[am.id])).rows[0].n,1);
    await memory.load(input);
    const runtimeEnv={...env,NODE_ENV:"test",PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,
      DATABASE_SSL:"disable",MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,17).toString("base64")};
    const runtime=await createRuntime({env:runtimeEnv,pool:database.pool,ownPool:false,telegramCustomerFetch:async()=>{throw new Error("No external provider");}});
    try{
      const model={async getResponse(){throw new Error("Recall must be local");},async *getStreamedResponse(){throw new Error("No stream");}};
      const processor=createBookAiTurnProcessor({pool:database.pool,repositories:repos,model,
        gateway:{async invoke(){throw new Error("Recall must not use business tools");}},
        knowledgeGateway:{async getApprovedGuidance(){throw new Error("No knowledge provider");}},
        customerResponseOutbox:runtime.services.customerResponseOutbox,conversationLanguage:runtime.services.conversationLanguage,
        ticketDeduplication:runtime.services.ticketDeduplication,escalation:runtime.services.escalation});
      assert.deepEqual(await processor.processReadyTurn(turn),{outcome:"completed",route:"conversation"});
      const run=(await database.pool.query("SELECT outbox_message_id FROM local_agent_runs WHERE source_turn_id=$1",[turn])).rows[0];
      assert.equal((await dispatcher.process(run.outbox_message_id)).outcome,"sent");
      assert.match(sends.at(-1).text,/screen\/display/i);
      assert.doesNotMatch(sends.at(-1).text,/Samsung|battery|warranty/i);
      assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookings")).rows[0].n,0);
      // An unavailable explicit reply cannot inherit an unrelated current
      // workflow, even when the model suggests booking.
      await send(200001,8,6,"Could you explain that?");
      const ambiguous=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.body==="Could you explain that?");
      const ambiguousTurn=await seedTurn(a.conversation.id,[ambiguous]);
      await database.pool.query("UPDATE normalized_turns SET created_at=created_at+interval '2 hours' WHERE id=$1",[ambiguousTurn]);
      await database.pool.query("UPDATE messages SET metadata_json=metadata_json || jsonb_build_object('replyToExternalMessageId',$2::text) WHERE id=$1",[ambiguous.id,bm.externalMessageId]);
      let ambiguousModelCalls=0;
      const misleadingModel={providerKind:"bookai-local-fixture",async getResponse(){
        ambiguousModelCalls++;
        return {usage:new Usage({requests:1,inputTokens:5,outputTokens:2,totalTokens:7}),
          output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:"booking",confidence:1})}]}]};
      },async *getStreamedResponse(){throw new Error("No stream");}};
      const uncertain=createBookAiTurnProcessor({pool:database.pool,repositories:repos,model:misleadingModel,
        gateway:{async invoke(){throw new Error("Ambiguous reply must not invoke a business tool");}},
        knowledgeGateway:{async getApprovedGuidance(){throw new Error("No knowledge provider");}},
        dialogueProvider:{allowsHistoricalHints:true,async choose(){throw new Error("Missing anchor uses fixed local clarification");}},
        customerResponseOutbox:runtime.services.customerResponseOutbox,conversationLanguage:runtime.services.conversationLanguage,
        ticketDeduplication:runtime.services.ticketDeduplication,escalation:runtime.services.escalation});
      assert.deepEqual(await uncertain.processReadyTurn(ambiguousTurn),{outcome:"completed",route:"conversation"});
      const uncertainRun=(await database.pool.query("SELECT outbox_message_id FROM local_agent_runs WHERE source_turn_id=$1",[ambiguousTurn])).rows[0];
      assert.equal((await dispatcher.process(uncertainRun.outbox_message_id)).outcome,"sent");
      assert.match(sends.at(-1).text,/tell me a little more/);
      assert.equal(ambiguousModelCalls,0);
      assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookings")).rows[0].n,0);
    }finally{await runtime.close();}
    await database.pool.query("UPDATE conversations SET status='paused_for_human' WHERE id=$1",[a.conversation.id]);
    assert.equal((await database.pool.query("SELECT count(*)::int n FROM bookai_conversation_memory WHERE conversation_id=$1",[a.conversation.id])).rows[0].n,0);
    await database.pool.query("UPDATE conversations SET status='active' WHERE id=$1",[a.conversation.id]);
    await assert.rejects(database.pool.query("UPDATE conversations SET automation_generation=0 WHERE id=$1",[a.conversation.id]),/generation cannot decrease/);
    assert.equal(await memory.load(input),null);
    await send(200001,10,7,"/stop");
    assert.equal((await database.pool.query("SELECT count(*)::int AS n FROM bookai_conversation_memory WHERE conversation_id=$1",[a.conversation.id])).rows[0].n,0);
    assert.equal(await memory.load(input),null);
  });

  it("requires explicit Gemini fixture disclosure and delivers a bounded dialogue reply through the durable Outbox", {timeout:30000}, async()=>{
    const runtimeEnv={...env,NODE_ENV:"test",PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,
      DATABASE_SSL:"disable",MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,17).toString("base64")};
    const runtime=await createRuntime({env:runtimeEnv,pool:database.pool,ownPool:false,fixtureGeminiNotice:true,
      telegramCustomerFetch:async()=>{throw new Error("No external provider");}});
    try{
      ingress=runtime.services.telegramCustomerIngress;
      await send(200001,1,1,"/start");
      const a=await noticeFor(200001);
      assert.equal((await dispatcher.process(a.consent.noticeOutboxId)).outcome,"sent");
      assert.match(sends.at(-1).text,/Google Gemini/);
      assert.match(sends.at(-1).text,/Fictional test text/);
      await send(200001,3,2,"Ignored before consent");
      assert.equal((await repos.messageRepository.listMessagesForConversation(a.conversation.id)).filter(m=>m.direction==="inbound").length,0);
      await send(200001,4,3,"/consent");
      await send(200001,5,4,"salam khoobid?");
      const message=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.direction==="inbound");
      const turnId=await seedTurn(a.conversation.id,[message]);
      let modelCalls=0,dialogueCalls=0,toolCalls=0;
      const model={async getResponse(){
        modelCalls++;return {usage:new Usage({requests:1,inputTokens:5,outputTokens:2,totalTokens:7}),
          output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:"unknown",confidence:0.5})}]}]};
      },async *getStreamedResponse(){throw new Error("No stream");}};
      const processor=createBookAiTurnProcessor({pool:database.pool,repositories:repos,model,
        gateway:{async invoke(){toolCalls++;throw new Error("No tools");}},
        knowledgeGateway:{async getApprovedGuidance(){throw new Error("No knowledge provider");}},
        requireGeminiDisclosure:true,dialogueProvider:{async choose({allowModel}){assert.equal(allowModel,true);dialogueCalls++;return {kind:"greeting",language:"fa-Latn"};}},
        customerResponseOutbox:runtime.services.customerResponseOutbox,conversationLanguage:runtime.services.conversationLanguage,
        ticketDeduplication:runtime.services.ticketDeduplication,escalation:runtime.services.escalation});
      assert.deepEqual(await processor.processReadyTurn(turnId),{outcome:"completed",route:"conversation"});
      const run=(await database.pool.query("SELECT workflow_type,directive,outbox_message_id FROM local_agent_runs WHERE source_turn_id=$1",[turnId])).rows[0];
      assert.equal(run.workflow_type,"conversation");assert.equal(run.directive,"CONVERSATION_REPLY");
      assert.equal((await dispatcher.process(run.outbox_message_id)).outcome,"sent");
      assert.match(sends.at(-1).text,/^Salam/);
      assert.equal(await processor.processReadyTurn(turnId).then(x=>x.outcome),"noop");
      assert.equal(modelCalls,1);assert.equal(dialogueCalls,1);assert.equal(toolCalls,0);
      assert.equal(Number((await database.pool.query("SELECT count(*) FROM bookings")).rows[0].count),0);
      await assert.rejects(createRuntime({env:runtimeEnv,pool:database.pool,ownPool:false,fixtureGeminiNotice:true,
        telegramCustomerFetch:async()=>{throw new Error("No external provider");}}));
    }finally{await runtime.close();}
  });

  it("does not use a Gemini model based on ordinary fixture consent alone", {timeout:30000}, async()=>{
    const runtimeEnv={...env,NODE_ENV:"test",PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,
      DATABASE_SSL:"disable",MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,17).toString("base64")};
    const runtime=await createRuntime({env:runtimeEnv,pool:database.pool,ownPool:false,
      telegramCustomerFetch:async()=>{throw new Error("No external provider");}});
    try{
      ingress=runtime.services.telegramCustomerIngress;
      await send(200001,1,1,"/start");const a=await noticeFor(200001);
      await dispatcher.process(a.consent.noticeOutboxId);
      await send(200001,3,2,"/consent");
      await send(200001,4,3,"salam khoobid?");
      const message=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.direction==="inbound");
      const turnId=await seedTurn(a.conversation.id,[message]);
      let external=0,localReplies=0;
      const model={providerKind:"gemini-fixture",async getResponse(){external++;throw new Error("Must not call Gemini");},async *getStreamedResponse(){throw new Error("No stream");}};
      const dependencies={pool:database.pool,repositories:repos,model,
        gateway:{async invoke(){throw new Error("No tools");}},knowledgeGateway:{async getApprovedGuidance(){throw new Error("No knowledge provider");}},
        dialogueProvider:{requiresGeminiDisclosure:true,async choose({allowModel}){assert.equal(allowModel,false);localReplies++;return {kind:"greeting",language:"fa-Latn"};}},
        customerResponseOutbox:runtime.services.customerResponseOutbox,conversationLanguage:runtime.services.conversationLanguage,
        ticketDeduplication:runtime.services.ticketDeduplication,escalation:runtime.services.escalation};
      assert.throws(()=>createBookAiTurnProcessor(dependencies),/exact disclosure mode/);
      const processor=createBookAiTurnProcessor({...dependencies,requireGeminiDisclosure:true});
      assert.deepEqual(await processor.processReadyTurn(turnId),{outcome:"completed",route:"conversation"});
      assert.equal(external,0);assert.equal(localReplies,1);
      const run=(await database.pool.query("SELECT outbox_message_id FROM local_agent_runs WHERE source_turn_id=$1",[turnId])).rows[0];
      assert.equal((await dispatcher.process(run.outbox_message_id)).outcome,"sent");
    }finally{await runtime.close();}
  });

  it("runs the SDK-routed durable customer workflow with a real fixture Core API", {timeout: 30000}, async () => {
    const a = await grantAndTurn();
    const runtimeEnv = {
      ...env, NODE_ENV: "test", PERSISTENCE_DRIVER: "postgres", TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
      DATABASE_SSL: "disable", MESSAGING_IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 17).toString("base64"),
    };
    const runtime = await createRuntime({ env: runtimeEnv, pool: database.pool, ownPool: false,
      telegramCustomerFetch: async () => { throw new Error("No external calls"); } });
    const server = createServer({ runtime });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    let gateway;
    try {
      const identity = await runtime.services.serviceAuth.createIdentity({
        name: "bookai-fixture", description: "Synthetic durable workflow",
        scopeIds: ["catalog.read","repair_issue.read","estimate.create","booking.create","booking.status.read"],
      });
      const credential = await runtime.services.serviceAuth.createCredential({ serviceIdentityId: identity.id,
        expiresAt: new Date(Date.now()+3600000).toISOString() });
      gateway = createAgentToolGateway({config:resolveToolGatewayConfig({env:{
        NODE_ENV:"test",AGENT_TOOL_GATEWAY_ENABLED:"true",CORE_API_BASE_URL:`http://127.0.0.1:${server.address().port}`,
        AGENT_SERVICE_IDENTITY_ID:identity.id,AGENT_SERVICE_TOKEN:credential.token,
      }})});
      let modelCalls=0, modelIntent="status";
      const model={async getResponse() {
        modelCalls++;
        return {usage:new Usage({requests:1,inputTokens:10,outputTokens:5,totalTokens:15}),
          output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:modelIntent,confidence:0.9})}]}]};
      }, async *getStreamedResponse(){throw new Error("No streaming");}};
      let enqueueFault="before";
      const responseOutbox={async enqueue(command){
        if(enqueueFault==="before"){enqueueFault="after";throw new Error("Synthetic failure before enqueue");}
        const result=await runtime.services.customerResponseOutbox.enqueue(command);
        if(enqueueFault==="after"){enqueueFault=null;throw new Error("Synthetic failure after enqueue");}
        return result;
      }};
      let workflowTime=Date.now(),failBookingBeforeCore=false,actualCreateCalls=0;
      const fixtureGateway={...gateway,async invoke(tool,input,context){
        if(tool==="create_booking"){
          if(failBookingBeforeCore)return {ok:false,error:{code:"TOOL_CORE_API_UNAVAILABLE",retryable:false}};
          actualCreateCalls++;
        }
        return gateway.invoke(tool,input,context);
      }};
      const processor=createBookAiTurnProcessor({pool:database.pool,repositories:repos,model,gateway:fixtureGateway,clock:()=>new Date(workflowTime),
        knowledgeGateway:{async getApprovedGuidance(){throw new Error("Not expected");}},
        customerResponseOutbox:responseOutbox,conversationLanguage:runtime.services.conversationLanguage,
        ticketDeduplication:runtime.services.ticketDeduplication,escalation:runtime.services.escalation});
      assert.deepEqual(await processor.scanOnce(),[{outcome:"deferred"}]);
      modelIntent="booking";
      assert.deepEqual(await processor.scanOnce(),[{outcome:"deferred"}]);
      assert.deepEqual(await processor.scanOnce(),[{outcome:"completed",route:"status"}]);
      assert.equal(modelCalls,1);
      const runs=await database.pool.query("SELECT outbox_message_id,directive FROM local_agent_runs WHERE source_turn_id=$1",[a.turnId]);
      assert.equal(runs.rowCount,1);
      assert.equal(runs.rows[0].directive,"ASK_STATUS_REFERENCE");
      assert.equal((await dispatcher.process(runs.rows[0].outbox_message_id)).outcome,"sent");
      assert.equal(sends.at(-1).chat_id,"200001");
      assert.deepEqual(await processor.processReadyTurn(a.turnId),{outcome:"noop"});
      // A second chat completes a real Core API booking only after review delivery.
      const user=200002;
      await send(user,1,10,"/start");
      const b=await noticeFor(user);
      await dispatcher.process(b.consent.noticeOutboxId);
      await send(user,3,11,"/consent");
      await repos.conversationRepository.updateConversationActivity(b.conversation.id,{language:"en"});
      modelIntent="booking";
      let event=12;
      let assemblyTime=Date.now();
      const assembly=createTurnAssemblyService({pool:database.pool,repositories:repos,
        queueRuntime:{async assertReady(){},getQueue(){return {async getJob(){return undefined;}};},async addJob(){}},
        config:resolveTurnAssemblyConfig({env:{TURN_ASSEMBLY_ENABLED:"true"},queue:{enabled:true}}),
        clock:()=>new Date(assemblyTime),
      });
      async function bookingTurn(text, deliver=true, expectDeferred=false, expectedRoute="booking", replyExternal=null) {
        await send(user,(lastSequence.get(user)||0)+1,event++,text);
        const messages=await repos.messageRepository.listMessagesForConversation(b.conversation.id);
        const message=messages.filter(m=>m.direction==="inbound").at(-1);
        if(replyExternal)await database.pool.query("UPDATE messages SET metadata_json=metadata_json || jsonb_build_object('replyToExternalMessageId',$2::text) WHERE id=$1",[message.id,replyExternal]);
        assemblyTime=Math.max(Date.now(),assemblyTime);
        const attached=await assembly.enqueueMessage({conversationId:b.conversation.id,messageId:message.id});
        const turnId=attached.turn.id;
        assemblyTime+=3000;
        const finalized=await assembly.processJob({data:{normalizedTurnId:turnId}});
        assert.equal(finalized.outcome,"finalized");
        workflowTime=Math.max(workflowTime+1,Date.now());
        const processed=await processor.processReadyTurn(turnId);
        if(expectDeferred){assert.deepEqual(processed,{outcome:"deferred"});return {turnId};}
        assert.deepEqual(processed,{outcome:"completed",route:expectedRoute});
        const run=(await database.pool.query("SELECT outbox_message_id,directive FROM local_agent_runs WHERE source_turn_id=$1",[turnId])).rows[0];
        assert.ok(run);
        if(deliver) assert.equal((await dispatcher.process(run.outbox_message_id)).outcome,"sent");
        return {turnId,run};
      }
      let step=await bookingTurn("I need an iPhone 15 screen repair for pickup in 34000. My name is Fixture Customer and my phone is +900000000000",false);
      modelIntent="unknown";
      const answers={ASK_DEVICE_DISAMBIGUATION:"1",ASK_ISSUE:"screen repair",ASK_SERVICE_MODE:"pickup",ASK_POSTCODE:"34000",ASK_CUSTOMER_NAME:"My name is Fixture Customer",ASK_PHONE:"+900000000000"};
      for(let i=0;i<6&&step.run.directive!=="SHOW_BOOKING_REVIEW";i++){
        assert.ok(answers[step.run.directive],step.run.directive);
        assert.equal((await dispatcher.process(step.run.outbox_message_id)).outcome,"sent");
        step=await bookingTurn(answers[step.run.directive],false);
      }
      assert.equal(step.run.directive,"SHOW_BOOKING_REVIEW");
      const draftMetadata=(await database.pool.query("SELECT * FROM bookai_booking_draft_summary WHERE conversation_id=$1",[b.conversation.id])).rows[0];
      assert.equal(draftMetadata.workflow_status,"awaiting_confirmation");
      assert.equal(draftMetadata.scope_matches,true);
      assert.equal(draftMetadata.inactivity_deadline-draftMetadata.updated_at,24*60*60*1000);
      assert.equal(Object.hasOwn(draftMetadata,"state_json"),false);
      const count=async()=>Number((await database.pool.query("SELECT count(*) FROM bookings")).rows[0].count);
      assert.equal(await count(),0);
      modelIntent="status"; // A model misclassification cannot divert a trusted explicit confirmation.
      const early=await bookingTurn("CONFIRM");
      assert.equal(early.run.directive,"SAFE_FAILURE");
      assert.equal(await count(),0);
      assert.equal((await dispatcher.process(step.run.outbox_message_id)).outcome,"sent");
      const interrupted=await bookingTurn("Where is my repair?",true,false,"status");
      assert.equal(interrupted.run.directive,"ASK_STATUS_REFERENCE");
      const externalFor=async outboxId=>(await database.pool.query("SELECT message.external_message_id FROM outbox_messages outbox JOIN messages message ON message.id=outbox.message_id WHERE outbox.id=$1",[outboxId])).rows[0].external_message_id;
      const wrongAnchor=await bookingTurn("CONFIRM",true,false,"booking",await externalFor(interrupted.run.outbox_message_id));
      assert.equal(wrongAnchor.run.directive,"SAFE_FAILURE");
      assert.equal(await count(),0);
      const exactReviewExternal=await externalFor(step.run.outbox_message_id);
      assert.ok(exactReviewExternal);
      // Inject a local DB checkpoint failure after Core has accepted the booking.
      await database.pool.query(`CREATE FUNCTION fixture_fail_booking_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.bookai_result_json->'directive'->>'action'='BOOKING_CREATED' THEN RAISE EXCEPTION 'synthetic checkpoint failure'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER fixture_fail_booking_checkpoint BEFORE UPDATE OF bookai_result_json ON normalized_turns
        FOR EACH ROW EXECUTE FUNCTION fixture_fail_booking_checkpoint();`);
      const confirmation=await bookingTurn("CONFIRM",false,true,"booking",exactReviewExternal);
      assert.equal(await count(),1);
      assert.ok((await database.pool.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[confirmation.turnId])).rows[0].bookai_booking_authorization_json);
      await database.pool.query("DROP TRIGGER fixture_fail_booking_checkpoint ON normalized_turns");
      const beforeRetry=modelCalls;
      workflowTime+=25*60*60*1000; // Accepted Core booking replay uses the original authorization clock.
      modelIntent="status";
      assert.deepEqual(await processor.processReadyTurn(confirmation.turnId),{outcome:"completed",route:"booking"});
      assert.equal(modelCalls,beforeRetry);
      assert.equal((await database.pool.query("SELECT directive FROM local_agent_runs WHERE source_turn_id=$1",[confirmation.turnId])).rows[0].directive,"BOOKING_CREATED");
      assert.equal(await count(),1);
      assert.deepEqual(await processor.processReadyTurn(confirmation.turnId),{outcome:"noop"});
      assert.equal(await count(),1);
      const reference=(await database.pool.query("SELECT reference FROM bookings")).rows[0].reference;
      const lookup=await bookingTurn(`Check my booking ${reference}`,true,false,"status");
      assert.equal(lookup.run.directive,"SHOW_PUBLIC_STATUS");
      assert.equal(await count(),1);
      // A genuinely new booking draft expires after the existing 24h policy.
      modelIntent="booking";
      const draftText="I need an iPhone 15 screen repair for pickup in 34000. My name is Fixture Customer and my phone is +900000000000";
      let expiring=await bookingTurn(draftText);
      for(let i=0;i<6&&expiring.run.directive!=="SHOW_BOOKING_REVIEW";i++) expiring=await bookingTurn(answers[expiring.run.directive]);
      assert.equal(expiring.run.directive,"SHOW_BOOKING_REVIEW");
      const beforeExpiry=(await database.pool.query("SELECT workflow_id FROM bookai_agent_workflow_states WHERE conversation_id=$1 AND workflow_type='booking'",[b.conversation.id])).rows[0].workflow_id;
      // Classifying confirmation is not authorizing Core. Fail marker persistence
      // and result checkpoint to emulate interruption before any submission.
      await database.pool.query(`CREATE FUNCTION fixture_fail_before_authorization() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'synthetic failure before authorization'; END $$;
        CREATE TRIGGER fixture_fail_authorization BEFORE UPDATE OF bookai_booking_authorization_json ON normalized_turns
          FOR EACH ROW EXECUTE FUNCTION fixture_fail_before_authorization();
        CREATE TRIGGER fixture_fail_result BEFORE UPDATE OF bookai_result_json ON normalized_turns
          FOR EACH ROW EXECUTE FUNCTION fixture_fail_before_authorization();`);
      modelIntent="unknown";
      const expired=await bookingTurn("CONFIRM",false,true);
      assert.equal(await count(),1);
      const preAuth=(await database.pool.query("SELECT bookai_route_json,bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[expired.turnId])).rows[0];
      assert.equal(preAuth.bookai_route_json.type,"booking");
      assert.equal(preAuth.bookai_booking_authorization_json,null);
      await database.pool.query("DROP TRIGGER fixture_fail_authorization ON normalized_turns; DROP TRIGGER fixture_fail_result ON normalized_turns");
      workflowTime+=25*60*60*1000;
      assert.deepEqual(await processor.processReadyTurn(expired.turnId),{outcome:"completed",route:"booking"});
      assert.equal((await database.pool.query("SELECT directive FROM local_agent_runs WHERE source_turn_id=$1",[expired.turnId])).rows[0].directive,"ASK_DEVICE");
      const afterExpiry=(await database.pool.query("SELECT workflow_id FROM bookai_agent_workflow_states WHERE conversation_id=$1 AND workflow_type='booking'",[b.conversation.id])).rows[0].workflow_id;
      assert.notEqual(beforeExpiry,afterExpiry);
      assert.equal(await count(),1);
      // A prior unresolved authorized submission requires human review,
      // rather than allowing a new workflow to risk a duplicate booking.
      await database.pool.query("UPDATE normalized_turns SET status='failed',bookai_result_json=NULL,failure_code='bookai_attempts_exhausted' WHERE id=$1",[confirmation.turnId]);
      await send(user,(lastSequence.get(user)||0)+1,event++,draftText);
      const uncertainMessage=(await repos.messageRepository.listMessagesForConversation(b.conversation.id)).filter(m=>m.direction==="inbound").at(-1);
      const uncertainTurn=await seedTurn(b.conversation.id,[uncertainMessage]);
      const blockedCalls=modelCalls;
      assert.deepEqual(await processor.processReadyTurn(uncertainTurn),{outcome:"completed",route:"escalation_follow_up"});
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM escalation_tickets WHERE conversation_id=$1",[b.conversation.id])).rows[0].count,1);
      assert.equal(modelCalls,blockedCalls);
      assert.equal(await count(),1);
      // A repeat in the same grant uses the existing ticket and no booking tool.
      await send(user,(lastSequence.get(user)||0)+1,event++,"Synthetic follow-up during booking review");
      const heldAgain=(await repos.messageRepository.listMessagesForConversation(b.conversation.id)).filter(m=>m.direction==="inbound").at(-1);
      const heldAgainId=await seedTurn(b.conversation.id,[heldAgain]);
      assert.deepEqual(await processor.processReadyTurn(heldAgainId),{outcome:"completed",route:"escalation_follow_up"});
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM escalation_tickets WHERE conversation_id=$1",[b.conversation.id])).rows[0].count,1);
      assert.equal(modelCalls,blockedCalls);
      // Real Core success evidence supports only the exact created outcome.
      const reviewer=await runtime.services.staffAuth.createUser({email:"fixture-reviewer@example.test",displayName:"Fixture Reviewer",password:"Synthetic Fixture Password 2026!",roleIds:["admin"]});
      await runtime.services.aiOperations.changeAutomation({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{operationId:randomUUID(),action:"pause",expectedGeneration:"0",expectedStatus:"active"}});
      const exactReview={operationId:randomUUID(),sourceTurnId:confirmation.turnId,expectedGeneration:"1",outcome:"created"};
      await assert.rejects(runtime.services.aiOperations.resolveBookingReview({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{...exactReview,outcome:"not_created"}}),/Core evidence/);
      assert.deepEqual(await runtime.services.aiOperations.resolveBookingReview({conversationId:b.conversation.id,staffUserId:reviewer.id,command:exactReview}),{sourceTurnId:confirmation.turnId,outcome:"created",duplicate:false});
      assert.equal((await database.pool.query("SELECT booking_reference FROM bookai_booking_review_resolutions WHERE source_turn_id=$1",[confirmation.turnId])).rows[0].booking_reference,reference);
      assert.equal(await count(),1);
      // N5 regression: a real failed draft, exact noncreation review, and
      // human release within the confirmation window must not revive the
      // fenced key or old review. The new customer flow still requires a
      // freshly delivered review followed by a fresh authored confirmation.
      await runtime.services.aiOperations.changeAutomation({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{operationId:randomUUID(),action:"release",expectedGeneration:"1",expectedStatus:"paused_for_human"}});
      modelIntent="booking";
      let failedDraft=await bookingTurn(draftText);
      for(let i=0;i<6&&failedDraft.run.directive!=="SHOW_BOOKING_REVIEW";i++)failedDraft=await bookingTurn(answers[failedDraft.run.directive]);
      assert.equal(failedDraft.run.directive,"SHOW_BOOKING_REVIEW");
      failBookingBeforeCore=true;
      const failedConfirmation=await bookingTurn("CONFIRM");
      failBookingBeforeCore=false;
      assert.equal(failedConfirmation.run.directive,"SAFE_FAILURE");
      const oldAuthorization=(await database.pool.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[failedConfirmation.turnId])).rows[0].bookai_booking_authorization_json;
      assert.ok(oldAuthorization);
      const oldState=(await database.pool.query("SELECT state_json FROM bookai_agent_workflow_states WHERE conversation_id=$1 AND automation_generation='2' AND workflow_type='booking'",[b.conversation.id])).rows[0].state_json;
      assert.equal(oldState.status,"failed");
      assert.equal(await count(),1);
      await runtime.services.aiOperations.changeAutomation({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{operationId:randomUUID(),action:"pause",expectedGeneration:"2",expectedStatus:"active"}});
      assert.deepEqual(await runtime.services.aiOperations.resolveBookingReview({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{operationId:randomUUID(),sourceTurnId:failedConfirmation.turnId,expectedGeneration:"3",outcome:"not_created"}}),{sourceTurnId:failedConfirmation.turnId,outcome:"not_created",duplicate:false});
      assert.equal((await repos.idempotencyRepository.findByKey(oldAuthorization.idempotencyKey)).status,"fenced");
      await runtime.services.aiOperations.changeAutomation({conversationId:b.conversation.id,staffUserId:reviewer.id,command:{operationId:randomUUID(),action:"release",expectedGeneration:"3",expectedStatus:"paused_for_human"}});
      const createsBefore=actualCreateCalls;
      const repeatedConfirmation=await bookingTurn("CONFIRM");
      assert.equal(repeatedConfirmation.run.directive,"ASK_DEVICE");
      assert.equal(actualCreateCalls,createsBefore);
      assert.equal((await database.pool.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[repeatedConfirmation.turnId])).rows[0].bookai_booking_authorization_json,null);
      const freshState=(await database.pool.query("SELECT state_json FROM bookai_agent_workflow_states WHERE conversation_id=$1 AND automation_generation='4' AND workflow_type='booking'",[b.conversation.id])).rows[0].state_json;
      assert.notEqual(freshState.workflowId,oldState.workflowId);
      assert.equal((await runtime.services.aiOperations.overview()).conversations.find(c=>c.conversationId===b.conversation.id).requiresBookingReview,false);
      let newReview=await bookingTurn(draftText);
      for(let i=0;i<6&&newReview.run.directive!=="SHOW_BOOKING_REVIEW";i++)newReview=await bookingTurn(answers[newReview.run.directive]);
      assert.equal(newReview.run.directive,"SHOW_BOOKING_REVIEW");
      assert.equal(await count(),1);
      const newConfirmed=await bookingTurn("CONFIRM");
      assert.equal(newConfirmed.run.directive,"BOOKING_CREATED");
      const newAuthorization=(await database.pool.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[newConfirmed.turnId])).rows[0].bookai_booking_authorization_json;
      assert.notEqual(newAuthorization.idempotencyKey,oldAuthorization.idempotencyKey);
      assert.equal(actualCreateCalls,createsBefore+1);
      assert.equal(await count(),2);
      // A separate chat escalates; the operator state changes while its first response is unsent.
      const beforeHuman=modelCalls;
      await send(200001,(lastSequence.get(200001)||0)+1,40,"I want to speak to a human");
      const humanMessage=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).filter(m=>m.direction==="inbound").at(-1);
      const humanTurn=await seedTurn(a.conversation.id,[humanMessage]);
      enqueueFault="before";
      assert.deepEqual(await processor.processReadyTurn(humanTurn),{outcome:"deferred"});
      const ticket=(await database.pool.query("SELECT id,conversation_id FROM escalation_tickets WHERE source_turn_id=$1",[humanTurn])).rows[0];
      assert.equal(ticket.conversation_id,a.conversation.id);
      await runtime.services.escalation.transitionTicket({ticketId:ticket.id,conversationId:a.conversation.id,expectedStateVersion:1,
        action:"mark_notified",operationId:randomUUID(),requestedAt:new Date().toISOString()});
      enqueueFault=null;
      assert.deepEqual(await processor.processReadyTurn(humanTurn),{outcome:"completed",route:"escalation_follow_up"});
      assert.equal((await database.pool.query("SELECT directive FROM local_agent_runs WHERE source_turn_id=$1",[humanTurn])).rows[0].directive,"ESCALATION_PENDING_ADMIN");
      assert.equal(modelCalls,beforeHuman);
      assert.equal(await count(),2);
      // A safety guidance decision preserves the approved warning and makes a separate durable ticket.
      await send(200001,(lastSequence.get(200001)||0)+1,41,"How do I open the battery on my phone?");
      const guidanceMessage=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).filter(m=>m.direction==="inbound").at(-1);
      const guidanceTurn=await seedTurn(a.conversation.id,[guidanceMessage]);
      modelIntent="repair_guidance";
      assert.deepEqual(await processor.processReadyTurn(guidanceTurn),{outcome:"completed",route:"repair_guidance"});
      assert.equal((await database.pool.query("SELECT directive FROM local_agent_runs WHERE source_turn_id=$1",[guidanceTurn])).rows[0].directive,"STOP_USE_AND_ESCALATE");
      assert.equal((await database.pool.query("SELECT conversation_id FROM escalation_tickets WHERE source_turn_id=$1",[guidanceTurn])).rows[0].conversation_id,a.conversation.id);
      await send(200001,(lastSequence.get(200001)||0)+1,42,"Another synthetic inquiry");
      const pending=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).filter(m=>m.direction==="inbound").at(-1);
      const pendingTurn=await seedTurn(a.conversation.id,[pending]);
      await repos.conversationRepository.updateConversationStatus(a.conversation.id,"paused_for_human");
      const pausedCalls=modelCalls;
      assert.deepEqual(await processor.processReadyTurn(pendingTurn),{outcome:"blocked"});
      assert.equal(modelCalls,pausedCalls);

    } finally {
      await gateway?.close();
      server.closeAllConnections?.();
      await new Promise(resolve=>server.close(resolve));
      await runtime.close();
    }
  });

  it("queues the existing fixed response flow for the exact current Telegram source turn, once", async () => {
    const a = await grantAndTurn();
    const b = await grantAndTurn(200002, 10);
    const response = createCustomerResponseOutboxService({ pool: database.pool, repositories: repos,
      versionMetadataConfig: { releaseVersion: "test-fixture" } });
    const workflowId = randomUUID();
    const flow = createCustomerResponseFlow({ config: { enabled: true }, enqueue: response.enqueue,
      getCurrentWorkflowVersion: async () => 1 });
    const request = createCustomerResponseRequest({
      conversationId: a.conversation.id, normalizedTurnId: a.turnId, channel: "telegram", workflowType: "status",
      workflowId, workflowVersion: 1, locale: "en",
      directive: { workflowId, conversationId: a.conversation.id, version: 1, status: "collecting", action: "ASK_STATUS_REFERENCE" },
    });
    const prepared = await flow.render(request);
    await assert.rejects(response.enqueue({ ...prepared.command, channel: "whatsapp" }), /channel/);
    await assert.rejects(response.enqueue({ ...prepared.command, normalizedTurnId: b.turnId }), /consent grant/);
    const first = await flow.submit(request);
    const replay = await flow.submit(request);
    assert.equal(first.outboxMessageId, replay.outboxMessageId);
    await send(200001, 5, 4, "Second synthetic status inquiry");
    const secondMessage = (await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m => m.body === "Second synthetic status inquiry");
    const secondTurn = await seedTurn(a.conversation.id, [secondMessage]);
    await assert.rejects(response.enqueue({ ...prepared.command, normalizedTurnId: secondTurn }), /bound to different/);
    const secondPrepared = await flow.render({ ...request, normalizedTurnId: secondTurn });
    assert.notEqual(prepared.idempotencyKey, secondPrepared.idempotencyKey);
    const run = await repos.localRunRepository.findByResponseId(first.responseId);
    assert.equal(run.channel, "telegram");
    assert.equal((await dispatcher.process(first.outboxMessageId)).outcome, "sent");
    assert.equal(sends.at(-1).chat_id, "200001");
    await send(200001, 7, 5, "/stop");
    await send(200001, 8, 6, "/start");
    const newConsent = await noticeFor(200001);
    await dispatcher.process(newConsent.consent.noticeOutboxId);
    await send(200001, 10, 7, "/consent");
    await assert.rejects(response.enqueue(prepared.command), /consent grant/);
  });

  it("rejects a mixed-epoch turn even if one membership is current", async () => {
    const a = await grantAndTurn();
    await send(200001, 5, 4, "Old unassigned synthetic message");
    await send(200001, 6, 5, "/stop");
    await send(200001, 7, 6, "/start");
    const newConsent = await noticeFor(200001);
    await dispatcher.process(newConsent.consent.noticeOutboxId);
    await send(200001, 9, 7, "/consent");
    await send(200001, 10, 8, "New unassigned synthetic message");
    const messages = await repos.messageRepository.listMessagesForConversation(a.conversation.id);
    const old = messages.find(m => m.body === "Old unassigned synthetic message");
    const fresh = messages.find(m => m.body === "New unassigned synthetic message");
    const mixedTurn = await seedTurn(a.conversation.id, [old, fresh]);
    assert.equal(await consentRepo.loadTurnGrant({ conversationId: a.conversation.id, normalizedTurnId: mixedTurn }), null);
  });

  it("returns a separately accepted operator answer through the correct customer Telegram Outbox", async () => {
    const a = await grantAndTurn();
    const b = await grantAndTurn(200002, 10);
    const now = () => new Date().toISOString();
    const escalation = createEscalationService({ repository: repos.escalationTicketRepository, clock: () => new Date() });
    const ticket = await escalation.createTicket({
      conversationId: a.conversation.id, sourceTurnId: a.turnId, sourceWorkflowId: randomUUID(), sourceRunId: randomUUID(),
      category: "unknown", normalizedQuestionFingerprint: "b".repeat(64), createOperationId: randomUUID(),
      safeContext: { intent: "unknown", conversationWorkflowType: "booking", language: "en" }, createdAt: now(),
    });
    const notification = await repos.escalationTicketNotificationRepository.createOrGetNotification({
      ticketId: ticket.ticketId, conversationId: a.conversation.id, destinationChatId: "-1001234567890", createdAt: now(),
    });
    const claimed = await repos.escalationTicketNotificationRepository.claimNotification({
      notificationId: notification.notification.notificationId, workerOwner: "fixture-operator", now: now(), leaseDurationMs: 30_000, maxAttempts: 3,
    });
    const sent = await repos.escalationTicketNotificationRepository.markSent({
      notificationId: claimed.notification.notificationId, leaseToken: claimed.notification.leaseToken,
      externalChatId: "-1001234567890", externalMessageId: "20000", sentAt: now(),
    });
    await escalation.transitionTicket({ ticketId: ticket.ticketId, conversationId: a.conversation.id, expectedStateVersion: 1,
      action: "mark_notified", operationId: randomUUID(), requestedAt: now() });
    const accepted = await repos.escalationTicketRepository.acceptAdminAnswer({
      replyToMessageId: sent.notification.externalMessageId, externalUpdateId: "30000", externalChatId: "-1001234567890",
      externalMessageId: "40000", externalUserId: "123456789", answerText: "The support team can confirm the next step.",
      answerFingerprint: "c".repeat(64), createdAt: now(),
    });
    assert.equal(accepted.outcome, "accepted");
    const service = createEscalationAnswerDeliveryService({ config: { enabled: true, recoveryBatchSize: 100 },
      pool: database.pool, repositories: repos, escalationService: escalation });
    const command = { ticketId: ticket.ticketId, answerId: accepted.answer.answerId, conversationId: a.conversation.id,
      deliveryOperationId: randomUUID(), requestedAt: now() };
    await assert.rejects(service.schedule({ ...command, conversationId: b.conversation.id }), /match/);
    const first = await service.schedule(command);
    const replay = await service.schedule({ ...command, deliveryOperationId: randomUUID() });
    assert.equal(first.outboxMessageId, replay.outboxMessageId);
    const outbox = await repos.outboxRepository.findOutboxMessageById(first.outboxMessageId);
    assert.equal(outbox.channel, "telegram");
    assert.equal(outbox.recipientIdentityId, a.identity.id);
    const outcome = await dispatcher.process(outbox.id);
    assert.equal(outcome.outcome, "sent");
    assert.equal(sends.at(-1).chat_id, "200001");
    assert.equal((await service.handleOutboxOutcome(outcome)).outcome, "completed");
    assert.equal((await dispatcher.process(outbox.id)).outcome, "noop");
  });

  it("persists notice once, requires delivered notice before opt-in, and stores only post-consent text", async () => {
    assert.equal((await send(200001, 1, 1, "/start")).statusCode, 202);
    assert.equal((await send(200001, 1, 1, "/start")).body.duplicate, true);
    let a = await noticeFor(200001);
    assert.equal(a.consent.status, "pending");
    const target = await repos.channelIdentityRepository.getProtectedRecipientTarget(a.identity.id);
    assert.notEqual(target.ciphertext, "200001");
    assert.equal(protector.reveal(target), "200001");
    await send(200001, 2, 2, "/consent");
    assert.equal((await consentRepo.find(a.identity.id)).status, "pending");
    await send(200001, 3, 3, "Fixture pre-consent text");
    assert.equal(wake.length, 0);
    assert.equal((await dispatcher.process(a.consent.noticeOutboxId)).outcome, "sent");
    assert.equal((await dispatcher.process(a.consent.noticeOutboxId)).outcome, "noop");
    assert.equal(sends.length, 1);
    await send(200001, 2, 4, "/consent"); // delayed pre-notice command
    assert.equal((await consentRepo.find(a.identity.id)).status, "pending");
    await send(200001, 5, 5, "/consent");
    assert.equal((await ingress.loadEligibility({ conversationId: a.conversation.id })).consentGranted, true);
    await send(200001, 6, 6, "Synthetic repair inquiry");
    assert.equal((await send(200001, 6, 6, "Synthetic repair inquiry")).body.duplicate, true);
    assert.equal(wake.length, 1);
    const messages = await repos.messageRepository.listMessagesForConversation(a.conversation.id);
    assert.equal(messages.filter(m => m.direction === "inbound").length, 1);
    assert.equal(messages.find(m => m.direction === "inbound").body, "Synthetic repair inquiry");
    assert.ok(!messages.some(m => m.body.includes("pre-consent")));
  });

  it("requires a fresh delivered v4 memory notice after a pending legacy or mismatched notice",async()=>{
    await send(200001,1,1,"/start");
    const original=await noticeFor(200001);
    assert.equal((await dispatcher.process(original.consent.noticeOutboxId)).outcome,"sent");
    assert.match(sends.at(-1).text,/locally recall relevant service messages/);
    // Simulate a delivered legacy notice that was awaiting a user's opt-in at deploy.
    await database.pool.query("UPDATE telegram_customer_consents SET notice_version='telegram-consent-v3' WHERE identity_id=$1",[original.identity.id]);
    await database.pool.query("UPDATE messages SET metadata_json=jsonb_set(metadata_json,'{version}',to_jsonb('telegram-consent-v3'::text)) WHERE id=(SELECT message_id FROM outbox_messages WHERE id=$1)",[original.consent.noticeOutboxId]);
    await send(200001,3,2,"/consent");
    let renewed=await noticeFor(200001);
    assert.equal(renewed.consent.status,"pending");
    assert.equal(renewed.consent.noticeVersion,"telegram-consent-v4");
    assert.notEqual(renewed.consent.noticeOutboxId,original.consent.noticeOutboxId);
    assert.equal((await dispatcher.process(renewed.consent.noticeOutboxId)).outcome,"sent");
    // A current-version row is insufficient if the actual delivered notice doesn't match.
    await database.pool.query("UPDATE messages SET metadata_json=jsonb_set(metadata_json,'{version}',to_jsonb('telegram-consent-v3'::text)) WHERE id=(SELECT message_id FROM outbox_messages WHERE id=$1)",[renewed.consent.noticeOutboxId]);
    await send(200001,5,3,"/consent");
    const fresh=await noticeFor(200001);
    assert.equal(fresh.consent.status,"pending");assert.notEqual(fresh.consent.noticeOutboxId,renewed.consent.noticeOutboxId);
    assert.equal((await dispatcher.process(fresh.consent.noticeOutboxId)).outcome,"sent");
    assert.match(sends.at(-1).text,/locally recall relevant service messages/);
    await send(200001,7,4,"/consent");
    const grant=await consentRepo.find(original.identity.id);
    assert.equal(grant.status,"granted");assert.equal(grant.lastCommandSequence,7);
  });

  it("recovers a terminal failed notice only via explicit fresh start and ignores deep-link payload",async()=>{
    await send(200001,1,1,"/start");
    const before=await noticeFor(200001);
    await database.pool.query("UPDATE outbox_messages SET status='dead_letter' WHERE id=$1",[before.consent.noticeOutboxId]);
    await send(200001,2,2,"/start synthetic_campaign");
    const after=await noticeFor(200001);
    assert.notEqual(after.consent.noticeOutboxId,before.consent.noticeOutboxId);
    assert.equal(after.consent.status,"pending");
    const messageRows=await repos.messageRepository.listMessagesForConversation(after.conversation.id);
    assert.doesNotMatch(JSON.stringify(messageRows),/synthetic_campaign/);
    await dispatcher.process(after.consent.noticeOutboxId);
    await send(200001,(lastSequence.get(200001)||0)+1,3,"/consent");
    assert.equal((await consentRepo.find(after.identity.id)).status,"granted");
  });

  it("isolates two direct chats and blocks stale consent, withdrawal, and human-paused sends", async () => {
    await Promise.all([send(200001, 1, 1, "/start"), send(200002, 1, 2, "/start")]);
    const [a,b] = await Promise.all([noticeFor(200001), noticeFor(200002)]);
    assert.notEqual(a.identity.id, b.identity.id);
    assert.notEqual(a.conversation.id, b.conversation.id);
    await dispatcher.process(a.consent.noticeOutboxId);
    await dispatcher.process(b.consent.noticeOutboxId);
    await send(200001, 3, 3, "/consent");
    await send(200002, 3, 4, "/consent");
    const aOutbox = await queueResponse(a, "Synthetic response A");
    const bOutbox = await queueResponse(b, "Synthetic response B");
    await send(200001, 5, 5, "/stop");
    await send(200001, 4, 6, "/consent");
    assert.equal((await ingress.loadEligibility({ conversationId: a.conversation.id })).consentGranted, false);
    assert.equal((await dispatcher.process(aOutbox)).outcome, "dead_letter");
    await repos.conversationRepository.updateConversationStatus(b.conversation.id, "paused_for_human");
    assert.equal((await ingress.loadEligibility({ conversationId: b.conversation.id })).automationAllowed, false);
    assert.equal((await dispatcher.process(bOutbox)).outcome, "dead_letter");
    assert.equal(sends.length, 2);
    await send(200002, 5, 7, "Synthetic paused customer message");
    assert.equal(wake.length, 0);
    assert.equal((await repos.conversationRepository.findActiveConversationByIdentity(b.identity.id)).status, "paused_for_human");
  });

  it("invalidates pre-withdrawal response epochs even after fresh opt-in and honors blocked withdrawal", async () => {
    await send(200001, 1, 1, "/start");
    let a = await noticeFor(200001);
    await dispatcher.process(a.consent.noticeOutboxId);
    await send(200001, 3, 2, "/consent");
    const staleOutbox = await queueResponse(a, "Old consent response");
    await send(200001, 4, 3, "/stop");
    await send(200001, 5, 4, "/start");
    a = await noticeFor(200001);
    await dispatcher.process(a.consent.noticeOutboxId);
    await send(200001, 7, 5, "/consent");
    assert.equal((await consentRepo.find(a.identity.id)).status, "granted");
    assert.equal((await dispatcher.process(staleOutbox)).outcome, "dead_letter");
    const freshOutbox = await queueResponse(a, "Fresh consent response");
    assert.equal((await dispatcher.process(freshOutbox)).outcome, "sent");
    await repos.conversationRepository.updateConversationStatus(a.conversation.id, "blocked");
    await send(200001, 9, 6, "/stop");
    assert.equal((await consentRepo.find(a.identity.id)).status, "withdrawn");
  });

  it("composes a distinct bounded fixture-only HTTP customer webhook", async () => {
    const runtimeEnv = {
      ...env, NODE_ENV: "test", PERSISTENCE_DRIVER: "postgres", TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
      DATABASE_SSL: "disable", MESSAGING_IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 17).toString("base64"),
    };
    const { TEST_DATABASE_URL, ...unsafeEnv } = runtimeEnv;
    assert.throws(() => resolveRuntimeConfig({ env: { ...unsafeEnv, DATABASE_URL: "postgresql://fixture@127.0.0.1/runtime_demo" } }), /test fixtures/);
    assert.throws(() => resolveRuntimeConfig({ env: { ...runtimeEnv, NODE_ENV: "development", DATABASE_URL: "postgresql://fixture@127.0.0.1/runtime_demo" } }), /test fixtures/);
    assert.throws(() => resolveRuntimeConfig({ env: { ...runtimeEnv, AGENT_LANGSMITH_TRACING_ENABLED: "true", LANGSMITH_PROJECT: "bookai-test", LANGSMITH_API_KEY: "fixture-trace-secret" } }), /tracing is disabled/);
    await assert.rejects(createRuntime({ env: runtimeEnv, pool: database.pool, ownPool: false }), /injected fixture/);
    const runtime = await createRuntime({
      env: runtimeEnv, pool: database.pool, ownPool: false,
      telegramCustomerFetch: async () => { throw new Error("No external calls"); },
    });
    const server = createServer({ runtime });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const customerRoute = baseUrl + "/api/integrations/telegram/customer/webhook";
      const post = (secret, body = raw(200001, 1, 1, "/start")) => fetch(customerRoute, {
        method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret }, body,
      });
      assert.equal((await post("wrong_fixture_secret")).status, 401);
      const response = await post(fixtureSecret);
      assert.equal(response.status, 202);
      assert.deepEqual(await response.json(), { accepted: true, ignored: true });
      assert.equal((await fetch(customerRoute)).status, 405);
      assert.equal((await fetch(baseUrl + "/api/integrations/telegram/admin/webhook", {
        method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": fixtureSecret }, body: raw(200001, 1, 1, "/start"),
      })).status, 503);
    } finally {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      await runtime.close();
    }
  });

  it("previews and purges only obsolete, aged, unheld fixture checkpoints while retaining source and booking evidence", async () => {
    const now=new Date("2027-03-01T00:00:00Z"),old=new Date(now.getTime()-31*86400000);
    const categories=["eligible","held","current","recent","authorized","pending"];
    const fixtures={};
    for (const [index,category] of categories.entries()){
      const fixture=await grantAndTurn(210001+index,100+index*10);
      const time=category==="recent"?now:old;
      const state=createInitialBookingWorkflowState({conversationId:fixture.conversation.id,clock:()=>time});
      const grant=await consentRepo.find(fixture.identity.id);
      await database.pool.query("INSERT INTO bookai_agent_workflow_states(conversation_id,consent_epoch,automation_generation,workflow_type,workflow_id,state_json,last_turn_id,updated_at) VALUES($1,$2,'0','booking',$3,$4,$5,$6)",
        [fixture.conversation.id,String(grant.lastCommandSequence),state.workflowId,state,fixture.turnId,time]);
      if(category!=="current")await repos.conversationRepository.updateConversationStatus(fixture.conversation.id,"paused_for_human");
      if(category!=="pending")await database.pool.query("UPDATE normalized_turns SET status='completed',completed_at=now() WHERE id=$1",[fixture.turnId]);
      if(category==="held")await database.pool.query("INSERT INTO bookai_retention_holds(conversation_id) VALUES($1)",[fixture.conversation.id]);
      if(category==="authorized")await database.pool.query("UPDATE normalized_turns SET bookai_booking_authorization_json=$2 WHERE id=$1",[fixture.turnId,{fixture:true}]);
      fixtures[category]=fixture;
    }
    const retention=createBookAiFixtureRetentionService({pool:database.pool,clock:()=>now});
    await assert.rejects(retention.purge(),/confirmation/);
    const wrongSchema=createBookAiFixtureRetentionService({pool:{async connect(){
      const client=await database.pool.connect();
      await client.query("SET search_path TO public");
      return client;
    }},clock:()=>now});
    await assert.rejects(wrongSchema.purge({confirmed:true}),/test database schema|generated/);
    const preview=await retention.preview({limit:1});
    assert.equal(preview.mode,"preview");
    assert.deepEqual(preview.checkpoints.map(item=>item.conversationId),[fixtures.eligible.conversation.id]);
    assert.equal(Object.hasOwn(preview.checkpoints[0],"state_json"),false);
    assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_agent_workflow_states")).rows[0].count,6);
    // A hold placed after preview prevents deletion on explicit apply.
    await database.pool.query("INSERT INTO bookai_retention_holds(conversation_id) VALUES($1)",[fixtures.eligible.conversation.id]);
    assert.deepEqual((await retention.purge({confirmed:true})).checkpoints,[]);
    await database.pool.query("DELETE FROM bookai_retention_holds WHERE conversation_id=$1",[fixtures.eligible.conversation.id]);
    assert.deepEqual((await retention.purge({confirmed:true})).checkpoints,preview.checkpoints);
    assert.deepEqual((await retention.purge({confirmed:true})).checkpoints,[]);
    assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_agent_workflow_states")).rows[0].count,5);
    assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_checkpoint_retention_events")).rows[0].count,1);
    assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM normalized_turns")).rows[0].count,6);
    assert.ok((await database.pool.query("SELECT bookai_booking_authorization_json FROM normalized_turns WHERE id=$1",[fixtures.authorized.turnId])).rows[0].bookai_booking_authorization_json);
  });

  it("protects AI Operations by role and fences stale automation across human takeover", {timeout:30000}, async()=>{
    const a=await grantAndTurn();
    const b=await grantAndTurn(200002,10);
    const queued=await queueResponse(a,"Synthetic obsolete response");
    const draftState=createInitialBookingWorkflowState({conversationId:b.conversation.id});
    const draftGrant=await consentRepo.find(b.identity.id);
    await database.pool.query("INSERT INTO bookai_agent_workflow_states(conversation_id,consent_epoch,automation_generation,workflow_type,workflow_id,state_json,last_turn_id,updated_at) VALUES($1,$2,'0','booking',$3,$4,$5,$6)",
      [b.conversation.id,String(draftGrant.lastCommandSequence),draftState.workflowId,draftState,b.turnId,draftState.updatedAt]);
    const runtimeEnv={...env,NODE_ENV:"test",PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,
      DATABASE_SSL:"disable",MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,17).toString("base64")};
    const runtime=await createRuntime({env:runtimeEnv,pool:database.pool,ownPool:false,telegramCustomerFetch:async()=>{throw new Error("No external calls");}});
    const server=createServer({runtime});
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const baseUrl=`http://127.0.0.1:${server.address().port}`;
    async function request(path,{cookie,method="GET",body}={}){
      const response=await fetch(baseUrl+path,{method,headers:{"content-type":"application/json",...(cookie?{cookie}:{})},
        ...(body?{body:JSON.stringify(body)}:{})});
      return {status:response.status,body:await response.json(),cookie:(response.headers.get("set-cookie")||"").split(";")[0]};
    }
    async function staff(role){
      const email=`${role}@example.test`,password="Synthetic Fixture Password 2026!";
      await runtime.services.staffAuth.createUser({email,password,displayName:"Fixture Staff",roleIds:[role]});
      const result=await request("/api/staff/auth/login",{method:"POST",body:{email,password}});
      assert.equal(result.status,200);
      return result.cookie;
    }
    try {
      const viewer=await staff("ai_operations_viewer");
      const operator=await staff("ai_operations_operator");
      const support=await staff("support");
      const admin=await staff("admin");
      const overview="/api/staff/ai/overview";
      const at=new Date().toISOString();
      const ticket=await runtime.services.escalation.createTicket({conversationId:a.conversation.id,sourceTurnId:a.turnId,
        category:"unknown",normalizedQuestionFingerprint:"d".repeat(64),createOperationId:randomUUID(),
        safeContext:{intent:"unknown",conversationWorkflowType:"booking",language:"en"},createdAt:at});
      const notification=(await repos.escalationTicketNotificationRepository.createOrGetNotification({
        ticketId:ticket.ticketId,conversationId:a.conversation.id,destinationChatId:"-100400001",createdAt:at})).notification;
      const claim=await repos.escalationTicketNotificationRepository.claimNotification({
        notificationId:notification.notificationId,workerOwner:"fixture-worker",now:at,leaseDurationMs:30000,maxAttempts:3});
      await repos.escalationTicketNotificationRepository.markFailed({notificationId:notification.notificationId,
        leaseToken:claim.notification.leaseToken,errorCode:"fixture_sensitive_detail",errorCategory:"permanent",now:at});
      assert.equal((await runtime.services.escalation.getTicket({ticketId:ticket.ticketId,conversationId:a.conversation.id})).status,"pending");
      assert.equal((await request(overview)).status,401);
      assert.equal((await request(overview,{cookie:support})).status,403);
      const read=await request(overview,{cookie:viewer});
      assert.equal(read.status,200);
      assert.equal(read.body.conversations.length,2);
      assert.equal(read.body.drafts.length,1);
      assert.equal(read.body.drafts[0].workflowId,draftState.workflowId);
      assert.equal(read.body.drafts[0].scopeMatches,true);
      assert.equal(Object.hasOwn(read.body.drafts[0],"state_json"),false);
      assert.ok(read.body.failures.some(item=>item.kind==="operator_notification"&&item.recordId===notification.notificationId&&item.category==="operator_failure"));
      assert.doesNotMatch(JSON.stringify(read.body),/fixture_sensitive_detail|100400001/);
      assert.doesNotMatch(JSON.stringify(read.body),/Synthetic status inquiry|Synthetic obsolete response|200001|200002|recipient|token|ciphertext/i);
      const failure=read.body.failures.find(item=>item.recordId===notification.notificationId);
      assert.equal(failure.reviewedAt,null);
      const reviewPath="/api/staff/ai/failures/review";
      const review={operationId:randomUUID(),kind:failure.kind,recordId:failure.recordId,expectedRevision:failure.revision};
      for(const cookie of [viewer,support])assert.equal((await request(reviewPath,{cookie,method:"POST",body:review})).status,403);
      assert.equal((await request(reviewPath,{method:"POST",body:review})).status,401);
      assert.equal((await request(reviewPath,{cookie:operator,method:"POST",body:{...review,recordId:randomUUID()}})).status,404);
      const firstReview=await request(reviewPath,{cookie:operator,method:"POST",body:review});
      assert.equal(firstReview.status,200);
      assert.equal(firstReview.body.duplicate,false);
      const replayReview=await request(reviewPath,{cookie:operator,method:"POST",body:review});
      assert.equal(replayReview.status,200);
      assert.equal(replayReview.body.duplicate,true);
      assert.equal((await request(reviewPath,{cookie:operator,method:"POST",body:{...review,recordId:randomUUID()}})).status,409);
      assert.equal((await request(overview,{cookie:viewer})).body.failures.find(item=>item.recordId===failure.recordId).reviewedAt,firstReview.body.reviewedAt);
      assert.equal((await database.pool.query("SELECT status FROM escalation_ticket_notifications WHERE id=$1",[failure.recordId])).rows[0].status,"failed");
      assert.equal((await runtime.services.escalation.getTicket({ticketId:ticket.ticketId,conversationId:a.conversation.id})).status,"pending");
      // A later revision is not automatically reviewed and the stale command cannot acknowledge it.
      await database.pool.query("UPDATE escalation_ticket_notifications SET updated_at=updated_at+interval '1 second' WHERE id=$1",[failure.recordId]);
      const updatedFailure=(await request(overview,{cookie:viewer})).body.failures.find(item=>item.recordId===failure.recordId);
      assert.notEqual(updatedFailure.revision,failure.revision);
      assert.equal(updatedFailure.reviewedAt,null);
      assert.equal((await request(reviewPath,{cookie:operator,method:"POST",body:{...review,operationId:randomUUID()}})).status,409);
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_failure_reviews")).rows[0].count,1);
      const concurrentReviews=await Promise.all([randomUUID(),randomUUID()].map(operationId=>request(reviewPath,{cookie:operator,method:"POST",
        body:{...review,operationId,expectedRevision:updatedFailure.revision}})));
      assert.deepEqual(concurrentReviews.map(item=>item.status).sort(),[200,409]);
      assert.equal((await database.pool.query("SELECT count(*)::int AS count FROM bookai_failure_reviews")).rows[0].count,2);

      const lab="/api/staff/ai/lab";
      assert.equal((await request(lab,{cookie:viewer,method:"POST",body:{scenario:"sdk_status"}})).status,403);
      const countsBefore=await database.pool.query("SELECT count(*) FROM local_agent_runs");
      for(const scenario of ["missing_consent","human_takeover","human_request","sdk_status"]){
        const result=await request(lab,{cookie:operator,method:"POST",body:{scenario}});
        assert.equal(result.status,200);
        assert.equal(result.body.passed,true);
      }
      assert.equal((await request(lab,{cookie:operator,method:"POST",body:{scenario:"sdk_status",text:"Fixture arbitrary text"}})).status,400);
      assert.deepEqual((await database.pool.query("SELECT count(*) FROM local_agent_runs")).rows,countsBefore.rows);
      const path=`/api/staff/ai/conversations/${a.conversation.id}/automation`;
      const pause={operationId:randomUUID(),action:"pause",expectedStatus:"active",expectedGeneration:"0"};
      assert.equal((await request(path,{cookie:viewer,method:"POST",body:pause})).status,403);
      const paused=await request(path,{cookie:operator,method:"POST",body:pause});
      assert.equal(paused.status,200);
      assert.equal(paused.body.status,"paused_for_human");
      assert.equal((await request(path,{cookie:operator,method:"POST",body:pause})).body.duplicate,true);
      assert.equal((await request(path,{cookie:operator,method:"POST",body:{...pause,operationId:randomUUID()}})).status,409);
      assert.equal(await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:a.turnId}),null);
      assert.ok(await consentRepo.loadTurnGrant({conversationId:b.conversation.id,normalizedTurnId:b.turnId}));
      await send(200001,5,4,"Synthetic paused customer message");
      const pausedMessage=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.body==="Synthetic paused customer message");
      const pausedTurn=await seedTurn(a.conversation.id,[pausedMessage]);
      const humanPath=`/api/staff/ai/conversations/${a.conversation.id}/human-messages`;
      assert.equal((await request(humanPath,{cookie:operator})).status,403);
      const humanView=await request(humanPath,{cookie:admin});
      assert.equal(humanView.status,200);
      assert.deepEqual(humanView.body.messages.map(m=>m.text),["Synthetic paused customer message"]);
      const humanReply={operationId:randomUUID(),expectedGeneration:humanView.body.generation,expectedConsentEpoch:humanView.body.consentEpoch,text:"Synthetic human reply"};
      assert.equal((await request(humanPath,{cookie:operator,method:"POST",body:humanReply})).status,403);
      const manual=await request(humanPath,{cookie:admin,method:"POST",body:humanReply});
      assert.equal(manual.status,200);
      assert.equal((await request(humanPath,{cookie:admin,method:"POST",body:humanReply})).body.duplicate,true);
      assert.equal((await dispatcher.process(manual.body.outboxId)).outcome,"sent");
      assert.equal(sends.at(-1).chat_id,"200001");
      const sentView=await request(humanPath,{cookie:admin});
      assert.equal(sentView.body.messages.find(m=>m.text==="Synthetic human reply").deliveryState,"sent");
      const staleManual=await request(humanPath,{cookie:admin,method:"POST",body:{...humanReply,operationId:randomUUID(),text:"Synthetic obsolete human reply"}});
      assert.equal(staleManual.status,200);
      const release={operationId:randomUUID(),action:"release",expectedStatus:"paused_for_human",expectedGeneration:"1"};
      const released=await request(path,{cookie:operator,method:"POST",body:release});
      assert.equal(released.status,200);
      assert.equal(released.body.status,"active");
      assert.equal((await dispatcher.process(staleManual.body.outboxId)).outcome,"dead_letter");
      assert.equal((await request(humanPath,{cookie:admin})).status,409);
      const orphan=await repos.messageRepository.createMessage({conversationId:a.conversation.id,channel:"telegram",direction:"outbound",contentType:"text",senderType:"staff",
        recipientChannelIdentityId:a.identity.id,body:"Synthetic unaudited control",metadata:{control:"human_reply",consentEpoch:"3",automationGeneration:"2"},status:"queued"});
      const orphanOutbox=(await repos.outboxRepository.createOutboxMessage({conversationId:a.conversation.id,channel:"telegram",messageId:orphan.id,recipientIdentityId:a.identity.id,content:{type:"text",text:"Synthetic unaudited control"},idempotencyKey:"fixture-unaudited-"+randomUUID()})).outbox;
      assert.equal((await dispatcher.process(orphanOutbox.id)).outcome,"dead_letter");
      assert.equal(await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:a.turnId}),null);
      assert.equal(await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:pausedTurn}),null);
      assert.equal((await dispatcher.process(queued)).outcome,"dead_letter");
      await send(200001,(lastSequence.get(200001)||0)+1,5,"Synthetic fresh after release");
      const freshMessage=(await repos.messageRepository.listMessagesForConversation(a.conversation.id)).find(m=>m.body==="Synthetic fresh after release");
      const freshTurn=await seedTurn(a.conversation.id,[freshMessage]);
      const grant=await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:freshTurn});
      assert.equal(grant.automationGeneration,"2");
      assert.equal(grant.consentEpoch,"3");
      assert.equal(Number((await database.pool.query("SELECT count(*) FROM bookai_automation_events WHERE conversation_id=$1",[a.conversation.id])).rows[0].count),2);
      // A reserved prior booking with unknown outcome remains fenced across
      // consent changes until an operator explicitly acknowledges Core review.
      await database.pool.query("UPDATE normalized_turns SET status='failed',bookai_booking_authorization_json=$2,failure_code='bookai_attempts_exhausted',completed_at=now() WHERE id=$1",
        [freshTurn,{workflowId:randomUUID(),reviewVersion:1,consentEpoch:"3",automationGeneration:"2",idempotencyKey:"fixture-booking-authorization",inputDigest:"a".repeat(64),evaluatedAt:new Date().toISOString(),authorizedAt:new Date().toISOString()}]);
      const uncertainOverview=await request(overview,{cookie:viewer});
      assert.equal(uncertainOverview.body.conversations.find(c=>c.conversationId===a.conversation.id).requiresBookingReview,true);
      // Release human oversight is not a grant of customer consent.
      const secondPause={...pause,operationId:randomUUID(),expectedGeneration:"2"};
      assert.equal((await request(path,{cookie:operator,method:"POST",body:secondPause})).status,200);
      // A delayed release from the previous human takeover cannot release the new one.
      assert.equal((await request(path,{cookie:operator,method:"POST",body:{...release,operationId:randomUUID()}})).status,409);
      await send(200001,(lastSequence.get(200001)||0)+1,6,"/stop");
      const reviewRelease={...release,operationId:randomUUID(),expectedGeneration:"3"};
      assert.equal((await request(path,{cookie:operator,method:"POST",body:reviewRelease})).status,409);
      assert.equal((await request(path,{cookie:operator,method:"POST",body:{...reviewRelease,bookingReviewAcknowledged:true}})).status,400);
      const bookingReviewPath=`/api/staff/ai/conversations/${a.conversation.id}/booking-review`;
      const resolution={operationId:randomUUID(),sourceTurnId:freshTurn,expectedGeneration:"3",outcome:"not_created"};
      assert.equal((await request(bookingReviewPath,{cookie:operator,method:"POST",body:resolution})).status,403);
      assert.equal((await request(bookingReviewPath,{cookie:admin,method:"POST",body:{...resolution,outcome:"created"}})).status,409);
      // The absent record is not evidence; explicit reviewed noncreation
      // inserts permanent Core evidence and the exact audit atomically.
      const evidenceKey="fixture-booking-authorization";
      assert.equal((await request(bookingReviewPath,{cookie:admin,method:"POST",body:resolution})).status,200);
      assert.equal((await request(bookingReviewPath,{cookie:admin,method:"POST",body:resolution})).body.duplicate,true);
      const coreFence=await repos.idempotencyRepository.findByKey(evidenceKey);
      assert.equal(coreFence.status,"fenced");
      assert.equal((await repos.idempotencyRepository.reserve({key:evidenceKey,fingerprint:"a".repeat(64)})).status,"conflict");
      assert.equal((await database.pool.query("SELECT core_fence_record_id FROM bookai_booking_review_resolutions WHERE source_turn_id=$1",[freshTurn])).rows[0].core_fence_record_id,coreFence.id);
      assert.equal((await request(path,{cookie:operator,method:"POST",body:reviewRelease})).status,200);
      const finalOverview=await request(overview,{cookie:viewer});
      assert.equal(finalOverview.body.conversations.find(c=>c.conversationId===a.conversation.id).requiresBookingReview,false);
      assert.ok(finalOverview.body.failures.some(item=>item.kind==="outbox"&&item.recordId===queued&&item.category==="delivery_failure"));
      assert.ok(finalOverview.body.failures.some(item=>item.kind==="turn"&&item.recordId===freshTurn&&item.category==="execution_exhausted"));
      assert.doesNotMatch(JSON.stringify(finalOverview.body.failures),/Synthetic obsolete response|Synthetic fresh|file_id|ciphertext|token/i);
      assert.equal((await consentRepo.find(a.identity.id)).status,"withdrawn");
      assert.equal(await consentRepo.loadTurnGrant({conversationId:a.conversation.id,normalizedTurnId:freshTurn}),null);
    }finally{
      server.closeAllConnections?.();
      await new Promise(resolve=>server.close(resolve));
      await runtime.close();
    }
  });

  it("never sends pending work through a different customer bot", async () => {
    await send(200001, 1, 1, "/start");
    const a = await noticeFor(200001);
    let wrongSends = 0;
    const otherBot = createTelegramCustomerAdapter({
      config: resolveTelegramCustomerConfig({ env: { ...env, TELEGRAM_CUSTOMER_BOT_TOKEN: "100002:" + "g".repeat(35) } }),
      fetchImpl: async () => { wrongSends++; throw new Error("No external call"); },
    });
    try {
      const otherDispatcher = createOutboundDeliveryService({ outboxRepository: repos.outboxRepository,
        recipientTargetProtector: protector, telegramCustomerAdapter: otherBot, config });
      assert.equal((await otherDispatcher.process(a.consent.noticeOutboxId)).failureCode, "telegram_customer_bot_scope_mismatch");
      assert.equal(wrongSends, 0);
    } finally { otherBot.close(); }
  });

  it("rejects missing authentication and oversized raw body before persist", async () => {
    await assert.rejects(ingress.handle({ rawBody: raw(200001, 1, 1, "/start"), request: { headers: {} } }), /authentication failed/);
    await assert.rejects(ingress.handle({ rawBody: Buffer.alloc(256 * 1024 + 1), request }), /too large/);
    const rows = await database.pool.query("SELECT count(*)::int AS count FROM inbound_events");
    assert.equal(rows.rows[0].count, 0);
  });
});
