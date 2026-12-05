import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { renderEscalationCustomerAnswer } from "../../shared/contracts/escalationAnswerDelivery.js";
import { Usage } from "@openai/agents-core";
import { createRuntime } from "../createRuntime.js";
import { createServer } from "../app.js";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { cleanupSafeTestQueueNamespace, getSafeTestQueueConfig } from "../queues/testSafety.js";
import { createAgentToolGateway } from "../../agent/src/tools/gateway.js";
import { resolveToolGatewayConfig } from "../../agent/src/tools/config.js";

const availability = await probeTestDatabase();
const namespace = `bookai-test-sdk-fixture-${process.pid}-${randomUUID().slice(0,8)}`;
const queueEnv = {NODE_ENV:"test",TEST_REDIS_URL:process.env.TEST_REDIS_URL,QUEUE_ENABLED:"true",QUEUE_NAMESPACE:namespace};
let queueConfig;
try { queueConfig = getSafeTestQueueConfig({env:queueEnv,namespace}); } catch { /* fixture unavailable */ }
if(process.env.REQUIRE_POSTGRES_TESTS==="true"&&!availability.available)throw new Error("Required BookAi PostgreSQL fixture unavailable.");
if(process.env.REQUIRE_REDIS_TESTS==="true"&&!queueConfig)throw new Error("Required BookAi Redis fixture unavailable.");
const fixtureSecret = "fixture_runtime_" + "x".repeat(32);
const fixtureUser = 300001;
const operatorUser=400001,operatorChat=-100400001,operatorSecret="fixture_operator_"+"y".repeat(32);
async function waitFor(predicate, timeoutMs=12000) {
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    const value=await predicate();
    if(value)return value;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw new Error("Timed out waiting for synthetic fixture progress.");
}
test("auto-scans persisted Telegram work after consent, with actual Redis assembly and Outbox", {
  skip:!availability.available||!queueConfig,timeout:60000
}, async()=>{
  const database=await createIsolatedTestDatabase();
  const env={...queueEnv,TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,DATABASE_SSL:"disable",
    PERSISTENCE_DRIVER:"postgres",TELEGRAM_CUSTOMER_BOT_ENABLED:"true",
    TELEGRAM_CUSTOMER_BOT_TOKEN:"100001:"+"f".repeat(35),
    TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN:fixtureSecret,
    MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,17).toString("base64"),
    TURN_ASSEMBLY_ENABLED:"true",TURN_TEXT_QUIET_WINDOW_MS:"100",TURN_MEDIA_QUIET_WINDOW_MS:"100",
    TURN_MAXIMUM_WAIT_MS:"500",TURN_PRESENCE_EXTENSION_MS:"0",
    TURN_RECONCILIATION_INTERVAL_MS:"250",OUTBOX_DISPATCHER_ENABLED:"true",OUTBOX_SCAN_INTERVAL_MS:"1000",
    TELEGRAM_ADMIN_BOT_ENABLED:"true",TELEGRAM_ADMIN_BOT_TOKEN:"200001:"+"h".repeat(35),
    TELEGRAM_WEBHOOK_SECRET_TOKEN:operatorSecret,TELEGRAM_ALLOWED_USER_IDS:String(operatorUser),
    TELEGRAM_ALLOWED_CHAT_IDS:String(operatorChat),TELEGRAM_TEST_CHAT_ID:String(operatorChat),
    TELEGRAM_ESCALATION_NOTIFICATIONS_ENABLED:"true",TELEGRAM_ESCALATION_CHAT_ID:String(operatorChat),
    ESCALATION_ANSWER_DELIVERY_ENABLED:"true",
  };
  const sends=[],operatorSends=[];
  let sequence=0,updateId=0,modelCalls=0,runtime,server,gateway;
  const telegramCustomerFetch=async(_url,options)=>{
    const input=JSON.parse(options.body);
    assert.equal(input.chat_id,String(fixtureUser));
    const message_id=++sequence;
    sends.push({message_id,text:input.text});
    return new Response(JSON.stringify({ok:true,result:{message_id,chat:{id:fixtureUser}}}),
      {status:200,headers:{"content-type":"application/json"}});
  };
  const telegramAdminFetch=async(url,options)=>{
    const method=String(url).split("/").at(-1);
    let result;
    if(method==="getMe")result={id:200001,is_bot:true,username:"fixture_operator_bot"};
    else if(method==="getWebhookInfo")result={url:"",pending_update_count:0,allowed_updates:["message"]};
    else if(method==="sendMessage"){
      const input=JSON.parse(options.body);
      assert.equal(input.chat_id,String(operatorChat));
      const message_id=500+operatorSends.length;
      operatorSends.push({message_id,text:input.text});
      result={message_id,chat:{id:operatorChat}};
    }else throw new Error("Unexpected operator mock operation");
    return new Response(JSON.stringify({ok:true,result}),{status:200,headers:{"content-type":"application/json"}});
  };
  try {
    runtime=await createRuntime({env,pool:database.pool,ownPool:false,telegramCustomerFetch,telegramAdminFetch});
    server=createServer({runtime});
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    let baseUrl=`http://127.0.0.1:${server.address().port}`;
    const identity=await runtime.services.serviceAuth.createIdentity({name:"sdk-runtime-fixture",description:"Synthetic local gateway",
      scopeIds:["catalog.read","repair_issue.read","estimate.create","booking.create","booking.status.read"]});
    const credential=await runtime.services.serviceAuth.createCredential({serviceIdentityId:identity.id,
      expiresAt:new Date(Date.now()+3600000).toISOString()});
    const makeGateway=()=>createAgentToolGateway({config:resolveToolGatewayConfig({env:{NODE_ENV:"test",
      AGENT_TOOL_GATEWAY_ENABLED:"true",CORE_API_BASE_URL:baseUrl,AGENT_SERVICE_IDENTITY_ID:identity.id,AGENT_SERVICE_TOKEN:credential.token}})});
    gateway=makeGateway();
    const model={async getResponse(){
      modelCalls++;
      return {usage:new Usage({requests:1,inputTokens:10,outputTokens:5,totalTokens:15}),
        output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:"status",confidence:0.9})}]}]};
    },async *getStreamedResponse(){throw new Error("Unexpected streaming");}};
    const post=async text=>{
      const response=await fetch(baseUrl+"/api/integrations/telegram/customer/webhook",{method:"POST",
        headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":fixtureSecret},
        body:JSON.stringify({update_id:++updateId,message:{message_id:++sequence,from:{id:fixtureUser,is_bot:false},
          chat:{id:fixtureUser,type:"private"},date:1800000000,text}})});
      assert.equal(response.status,202);
    };
    await post("/start");
    await waitFor(()=>sends.length===1);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM outbox_messages WHERE status='sent'")).rows[0].count)===1);
    await post("/consent");
    await post("Synthetic status inquiry");
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='ready'")).rows[0].count)===1);
    assert.equal(modelCalls,0);
    const start=runtime.startBookAiFixture({model,gateway,knowledgeGateway:{async getApprovedGuidance(){throw new Error("Not expected");}},intervalMs:100});
    await start;
    await waitFor(()=>sends.length===2);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='completed'")).rows[0].count)===1);
    assert.equal(modelCalls,1);
    assert.equal((await database.pool.query("SELECT directive FROM local_agent_runs")).rows[0].directive,"ASK_STATUS_REFERENCE");
    const initialOverview=await runtime.services.aiOperations.overview();
    assert.equal(initialOverview.runs[0].decisionRoute,"status");
    assert.equal(initialOverview.runs[0].classificationSource,"model");
    assert.doesNotMatch(JSON.stringify(initialOverview),/Synthetic status inquiry|fixture_secret|provider token/i);
    assert.equal(runtime.bookAiFixtureHealth().status,"healthy");
    await assert.rejects(runtime.startBookAiFixture({model,gateway,knowledgeGateway:{}}),/already/);
    const firstRuntime=runtime;
    const drain=runtime.close();
    assert.equal(runtime.close(),drain);
    await drain;
    assert.equal(firstRuntime.bookAiFixtureHealth().status,"stopped");
    await assert.rejects(firstRuntime.startBookAiFixture({model,gateway,knowledgeGateway:{}}),/closed/);
    await gateway.close();
    server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
    // Restart with the exact same generated schema and namespace: new worker
    // recovers finalized work and resumes the persisted status workflow.
    runtime=await createRuntime({env,pool:database.pool,ownPool:false,telegramCustomerFetch,telegramAdminFetch});
    server=createServer({runtime});
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    baseUrl=`http://127.0.0.1:${server.address().port}`;
    gateway=makeGateway();
    await post("Another synthetic status inquiry");
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='ready'")).rows[0].count)===1);
    assert.equal(modelCalls,1);
    await runtime.startBookAiFixture({model,gateway,knowledgeGateway:{async getApprovedGuidance(){throw new Error("Not expected");}},intervalMs:100});
    await waitFor(()=>sends.length===3);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='completed'")).rows[0].count)===2);
    assert.equal(modelCalls,2);
    assert.equal(Number((await database.pool.query("SELECT count(DISTINCT workflow_id) FROM local_agent_runs")).rows[0].count),1);
    // The independently configured mock operator bot receives the durable
    // notification and an authorized reply returns via customer Outbox.
    await post("I want to speak to a human");
    await waitFor(()=>operatorSends.length===1);
    await waitFor(async()=>(await database.pool.query("SELECT status FROM escalation_tickets")).rows[0]?.status==="notified");
    await waitFor(()=>sends.length===4);
    const answer={update_id:9001,message:{message_id:9002,date:1800000000,text:"The support team can confirm the next step.",
      from:{id:operatorUser,is_bot:false},chat:{id:operatorChat,type:"supergroup"},reply_to_message:{message_id:operatorSends[0].message_id}}};
    const adminPost=(secret,payload)=>fetch(baseUrl+"/api/integrations/telegram/admin/webhook",{method:"POST",
      headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},body:JSON.stringify(payload)});
    assert.equal((await adminPost(fixtureSecret,answer)).status,401);
    const accepted=await adminPost(operatorSecret,answer);
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).handled,true);
    await waitFor(()=>sends.length===5);
    await waitFor(async()=>(await database.pool.query("SELECT status FROM escalation_tickets")).rows[0]?.status==="completed");
    const duplicate=await adminPost(operatorSecret,answer);
    assert.equal(duplicate.status,200);
    assert.equal((await duplicate.json()).duplicate,true);
    assert.equal(operatorSends.length,1);
    assert.equal(sends.length,5);
    const locale=(await database.pool.query("SELECT language FROM conversations")).rows[0].language;
    assert.equal(sends.at(-1).text,renderEscalationCustomerAnswer(answer.message.text,locale));
    assert.equal(Number((await database.pool.query(`SELECT count(*) FROM outbox_messages outbox JOIN messages message ON message.id=outbox.message_id
      WHERE outbox.channel='telegram' AND message.metadata_json->>'source'='escalation_answer_delivery'`)).rows[0].count),1);


    // Opt-out never stores or routes the subsequent customer text.
    await post("/stop");
    await post("Not consented");
    assert.equal(Number((await database.pool.query("SELECT count(*) FROM messages WHERE direction='inbound'")).rows[0].count),3);
    assert.equal(modelCalls,2);
  }finally{
    await runtime?.close();
    await gateway?.close();
    server?.closeAllConnections?.();
    if(server)await new Promise(resolve=>server.close(resolve));
    await database.cleanup();
    await cleanupSafeTestQueueNamespace({config:queueConfig});
  }
});
