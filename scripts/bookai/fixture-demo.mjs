#!/usr/bin/env node
import { registerLocalMemoryModel } from "../../agent/src/orchestration/conversationMemory.js";
// Default: mock providers and explicitly local disposable fixture targets.
// Explicit Telegram test mode is a separate supervised, single-chat transport;
// the model, Core, database, and queue remain synthetic/local.
import { randomBytes, randomUUID } from "node:crypto";
import { Usage } from "@openai/agents-core";
import { createIsolatedTestDatabase } from "../../server/db/testDatabase.js";
import { cleanupSafeTestQueueNamespace, getSafeTestQueueConfig } from "../../server/queues/testSafety.js";
import { createRuntime } from "../../server/createRuntime.js";
import { createServer } from "../../server/app.js";
import { createAgentToolGateway } from "../../agent/src/tools/gateway.js";
import { resolveToolGatewayConfig } from "../../agent/src/tools/config.js";
import { createGeminiFixtureProvider,GEMINI_ROUTER_MODEL,GEMINI_CHAT_MODEL } from "../../agent/src/orchestration/geminiFixtureModel.js";
import { createAgentsSdkDialogueProvider } from "../../agent/src/orchestration/dialogue.js";
import { readGeminiFixtureKeys } from "./gemini-fixture-credentials.mjs";
import { assertDurableIngressAccepted, createTelegramTestTransport, readTestBotToken } from "./telegram-test-transport.mjs";

function localUrl(value, protocols) {
  try {
    const url = new URL(value);
    if (protocols.includes(url.protocol) && ["127.0.0.1","[::1]"].includes(url.hostname) && !url.search && !url.hash) return value;
  } catch { /* fail closed without printing connection data */ }
  throw new Error("A local disposable TEST_DATABASE_URL and TEST_REDIS_URL are required.");
}
const flags = new Set(process.argv.slice(2));
for (const flag of flags) if (!["--smoke","--seed-booking","--telegram-test","--gemini-test"].includes(flag)) throw new Error("Unknown fixture flag.");
const testDatabaseUrl = localUrl(process.env.TEST_DATABASE_URL,["postgres:","postgresql:"]);
const testRedisUrl = localUrl(process.env.TEST_REDIS_URL,["redis:"]);
const smoke=flags.has("--smoke");
const liveTest=flags.has("--telegram-test");
const geminiTest=flags.has("--gemini-test");
const geminiDialogueModel=geminiTest?(process.env.BOOKAI_GEMINI_DIALOGUE_MODEL||GEMINI_CHAT_MODEL):null;
if(geminiTest&&![GEMINI_CHAT_MODEL,GEMINI_ROUTER_MODEL].includes(geminiDialogueModel))throw new Error("Unsupported Gemini fixture dialogue model.");
if(geminiTest&&!liveTest)throw new Error("Gemini test requires supervised Telegram test.");
if(liveTest&&(smoke||flags.has("--seed-booking")))throw new Error("Telegram test cannot seed synthetic chat traffic.");
let geminiProvider;
if(geminiTest){
  try {
    geminiProvider=createGeminiFixtureProvider({keys:await readGeminiFixtureKeys()});
    await geminiProvider.verifyModels();
    console.log("Verified Gemini aliases: "+GEMINI_ROUTER_MODEL+" and "+GEMINI_CHAT_MODEL+". Active dialogue: "+geminiDialogueModel+". Generation capped; no quota rollover.");
  }catch(error){
    console.error("Gemini test setup failed: "+(/^[A-Z_]+$/.test(error?.code||"")?error.code:"GEMINI_CREDENTIALS_NOT_READY"));
    geminiProvider?.close();process.exit(1);
  }
}
let transport;
if(liveTest){
  try{
    const tokenFile=process.env.BOOKAI_TELEGRAM_TEST_TOKEN_FILE;
    if(tokenFile!=="/workspace/.bookai-test/bot-token")throw new Error("Token file must be outside repository.");
    transport=createTelegramTestTransport({token:await readTestBotToken(tokenFile)});
    await transport.verify();
    console.log("Verified dedicated @BookAiTestbot, no existing webhook.");
  }catch(error){
    const reason=["Unsafe bot token file.","Invalid bot token file.","Token is not the dedicated BookAiTestbot.","Test bot has an active or unverifiable webhook; no changes made.","Token file must be outside repository."].includes(error?.message)?error.message:"Telegram bot verification could not complete.";
    console.error(reason);transport?.close();process.exit(1);
  }
}
const apiPort=smoke?0:Number(process.env.BOOKAI_FIXTURE_PORT||8787);
if (!smoke&&(!Number.isInteger(apiPort)||apiPort<1024||apiPort>65535)) throw new Error("Invalid fixture port.");
const namespace=`bookai-test-demo-${randomUUID().slice(0,12)}`;
const secret="fixture_webhook_"+randomBytes(24).toString("hex");
const password="Fixture-"+randomBytes(16).toString("base64url")+"!9a";
const staffEmail="fixture-operator@example.test";
const env={
  NODE_ENV:"test",PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:testDatabaseUrl,DATABASE_SSL:"disable",
  TEST_REDIS_URL:testRedisUrl,QUEUE_ENABLED:"true",QUEUE_NAMESPACE:namespace,
  TELEGRAM_CUSTOMER_BOT_ENABLED:"true",TELEGRAM_CUSTOMER_BOT_TOKEN:transport?.fixtureToken??("100001:"+"f".repeat(35)),
  TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN:secret,MESSAGING_IDENTITY_ENCRYPTION_KEY:randomBytes(32).toString("base64"),
  TURN_ASSEMBLY_ENABLED:"true",TURN_TEXT_QUIET_WINDOW_MS:"150",TURN_MEDIA_QUIET_WINDOW_MS:"150",
  TURN_MAXIMUM_WAIT_MS:"750",TURN_PRESENCE_EXTENSION_MS:"0",TURN_RECONCILIATION_INTERVAL_MS:"250",
  OUTBOX_DISPATCHER_ENABLED:"true",OUTBOX_SCAN_INTERVAL_MS:"1000",
  ALLOWED_ORIGINS:"http://localhost:5173,http://127.0.0.1:5173",
};
const queueConfig=getSafeTestQueueConfig({env,namespace});
let database,runtime,server,gateway,closing;
let stopRequested=false,stopResolve;
function requestStop(){stopRequested=true;transport?.close();geminiProvider?.close();stopResolve?.();}
function assertRunning(){if(stopRequested)throw new Error("Fixture interrupted.");}
process.on("SIGINT",requestStop);
process.on("SIGTERM",requestStop);
const sequence=new Map(),mockedSends=[];
let eventId=0;
function nextSequence(chat){const next=(sequence.get(chat)||0)+1;sequence.set(chat,next);return next;}
async function waitFor(predicate,timeoutMs=15000){
  const end=Date.now()+timeoutMs;
  while(Date.now()<end){
    assertRunning();
    const value=await predicate();if(value)return value;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error("Synthetic fixture scenario did not complete within its deadline.");
}
async function cleanup(){
  if(closing)return closing;
  closing=(async()=>{
    transport?.close();geminiProvider?.close();
    try{await runtime?.close();}finally{
      try{await gateway?.close();}finally{
        server?.closeAllConnections?.();
        if(server?.listening)await new Promise(resolve=>server.close(resolve));
        try{await database?.cleanup();}finally{await cleanupSafeTestQueueNamespace({config:queueConfig});}
      }
    }
  })();
  return closing;
}

try {
  database=await createIsolatedTestDatabase({env});
  assertRunning();
  runtime=await createRuntime({env,pool:database.pool,ownPool:false,fixtureGeminiNotice:geminiTest,
    telegramCustomerFetch:transport?.send??(async(_url,options)=>{
      const payload=JSON.parse(options.body),chat=Number(payload.chat_id);
      if(![300001,300002,300003].includes(chat))throw new Error("Unknown synthetic chat.");
      const message_id=nextSequence(chat);
      mockedSends.push({chat,message_id});
      return new Response(JSON.stringify({ok:true,result:{message_id,chat:{id:chat}}}),{status:200,headers:{"content-type":"application/json"}});
    })});
  assertRunning();
  await runtime.services.staffAuth.createUser({email:staffEmail,password,displayName:"Fixture Operator",roleIds:["ai_operations_operator"]});
  server=createServer({runtime});
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(apiPort,"127.0.0.1",resolve);});
  const baseUrl=`http://127.0.0.1:${server.address().port}`;
  const identity=await runtime.services.serviceAuth.createIdentity({name:"bookai-demo-fixture",description:"Synthetic local Core gateway",
    scopeIds:["catalog.read","repair_issue.read","estimate.create","booking.create","booking.status.read"]});
  const credential=await runtime.services.serviceAuth.createCredential({serviceIdentityId:identity.id,expiresAt:new Date(Date.now()+3600000).toISOString()});
  gateway=createAgentToolGateway({config:resolveToolGatewayConfig({env:{NODE_ENV:"test",AGENT_TOOL_GATEWAY_ENABLED:"true",
    CORE_API_BASE_URL:baseUrl,AGENT_SERVICE_IDENTITY_ID:identity.id,AGENT_SERVICE_TOKEN:credential.token}})});
  const model=registerLocalMemoryModel({providerKind:"bookai-local-fixture",async getResponse(request){
    const intent=JSON.stringify(request.input).includes("Synthetic status inquiry")?"status":"unknown";
    return {usage:new Usage({requests:1,inputTokens:10,outputTokens:5,totalTokens:15}),
      output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent,confidence:0.9})}]}]};
  },async *getStreamedResponse(){throw new Error("No streaming in synthetic fixture.");}});
  await runtime.startBookAiFixture({model:geminiProvider?.model(GEMINI_ROUTER_MODEL)||model,
    ...(geminiProvider?{modelName:GEMINI_ROUTER_MODEL,classifierConfig:{timeoutMs:12000,supportedLanguages:["en","tr","fa","fa-Latn"]},dialogueProvider:createAgentsSdkDialogueProvider({model:geminiProvider.model(geminiDialogueModel)})}:{}),
    gateway,knowledgeGateway:runtime.services.knowledgeGateway,intervalMs:100});
  async function post(chat,text){
    assertRunning();
    const response=await fetch(baseUrl+"/api/integrations/telegram/customer/webhook",{method:"POST",
      headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},
      body:JSON.stringify({update_id:++eventId,message:{message_id:nextSequence(chat),from:{id:chat,is_bot:false},
        chat:{id:chat,type:"private"},date:1800000000,text}})});
    if(response.status!==202)throw new Error("Synthetic webhook was not accepted.");
  }
  async function consent(chat){
    const before=mockedSends.filter(item=>item.chat===chat).length;
    await post(chat,"/start");
    await waitFor(()=>mockedSends.filter(item=>item.chat===chat).length>before);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM outbox_messages WHERE status='pending' OR status='processing'")).rows[0].count)===0);
    await post(chat,"/consent");
  }
  async function turn(chat,text){
    const before=Number((await database.pool.query("SELECT count(*) FROM local_agent_runs")).rows[0].count);
    await post(chat,text);
    return waitFor(async()=>{
      const runs=await database.pool.query(`SELECT run.directive, outbox.status FROM local_agent_runs run
        JOIN outbox_messages outbox ON outbox.id=run.outbox_message_id ORDER BY run.started_at DESC,run.run_id`);
      return runs.rowCount>before&&runs.rows[0].status==="sent"?runs.rows[0]:null;
    });
  }
  if(liveTest){
    // The official Bot API is the only live external transport. That user's
    // ordinary private text is fed into the same local ingress/Outbox/Core.
    console.log(geminiTest?"TEST ONLY. Real Gemini on fictional text only; synthetic Core and bookings, no real service.":"TEST ONLY. Synthetic bookings/model, no real service. Text only; do not send personal data.");
    console.log("Pair in @BookAiTestbot with /start "+transport.pairingCode);
    console.log("Control: session ends after 45 minutes; Ctrl+C stops it sooner and cleans its generated resources.");
    const deadline=Date.now()+45*60*1000;
    let pairedLogged=false;
    while(!stopRequested&&Date.now()<deadline){
      try{
        await transport.pollOnce(async update=>{
          const result=await fetch(baseUrl+"/api/integrations/telegram/customer/webhook",{method:"POST",
            headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},body:JSON.stringify(update),
            signal:AbortSignal.timeout(20_000)});
          await assertDurableIngressAccepted(result);
        });
        if(!pairedLogged&&transport.paired()){pairedLogged=true;console.log("One private test chat paired; other chats ignored.");}
      }catch{
        if(stopRequested)break;
        console.error("Telegram test polling deferred; no raw provider details printed.");
        await new Promise(resolve=>setTimeout(resolve,3000));
      }
    }
  }else{
  await consent(300001);await turn(300001,"Synthetic status inquiry");
  await consent(300002);await turn(300002,"I want to speak to a human");
  if(flags.has("--seed-booking")){
    await consent(300003);
    let step=await turn(300003,"I need an iPhone 15 screen repair for pickup in 34000. My name is Fixture Customer and my phone is +900000000000");
    const replies={ASK_DEVICE_DISAMBIGUATION:"1",ASK_ISSUE:"screen repair",ASK_SERVICE_MODE:"pickup",ASK_POSTCODE:"34000",ASK_CUSTOMER_NAME:"My name is Fixture Customer",ASK_PHONE:"+900000000000"};
    for(let i=0;i<6&&step.directive!=="SHOW_BOOKING_REVIEW";i++){
      const answer=replies[step.directive];if(!answer)throw new Error("Unexpected synthetic booking directive.");
      step=await turn(300003,answer);
    }
    if(step.directive!=="SHOW_BOOKING_REVIEW")throw new Error("Synthetic booking review not reached.");
    const created=await turn(300003,"CONFIRM");
    if(created.directive!=="BOOKING_CREATED")throw new Error("Synthetic confirmed booking not created.");
  }
  const overview=await runtime.services.aiOperations.overview();
  const bookingCount=Number((await database.pool.query("SELECT count(*) FROM bookings")).rows[0].count);
  if(bookingCount!==(flags.has("--seed-booking")?1:0))throw new Error("Unexpected synthetic booking count.");
  console.log(`BookAi synthetic fixture ready: ${overview.conversations.length} conversations, ${overview.runs.length} response runs, ${bookingCount} booking(s). No live provider calls.`);
  if(!smoke){
    console.log(`Local API: ${baseUrl}/api — run Vite separately; fixture staff login ${staffEmail}, temporary password ${password}`);
    console.log("Press Ctrl+C to stop and remove only this generated schema and queue namespace.");
    await new Promise(resolve=>{stopResolve=resolve;if(stopRequested)resolve();});
  }
  }
} catch {
  if(stopRequested){console.log("Synthetic fixture interrupted; cleaning generated resources.");process.exitCode=130;}
  else {console.error("The local BookAi fixture failed to start or verify. No raw connection or provider details printed.");process.exitCode=1;}
} finally {
  await cleanup().catch(()=>{console.error("Fixture cleanup failed; consult the test database and Redis namespace runbooks.");process.exitCode=1;});
  process.off("SIGINT",requestStop);
  process.off("SIGTERM",requestStop);
}
