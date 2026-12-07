import assert from "node:assert/strict";
import { Usage } from "@openai/agents-core";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createTelegramCustomerAdapter } from "../integrations/telegram/customerAdapter.js";
import { resolveTelegramCustomerConfig } from "../config/telegramCustomer.js";
import { resolveMediaProcessingConfig } from "../config/mediaProcessing.js";
import { createRuntime } from "../createRuntime.js";
import { createServer } from "../app.js";
import { createIsolatedTestDatabase,probeTestDatabase } from "../db/testDatabase.js";
import { cleanupSafeTestQueueNamespace,getSafeTestQueueConfig } from "../queues/testSafety.js";
import { createTelegramMediaHandleProtector } from "../security/telegramMediaHandleProtector.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { imageDimensions,detectSignature,validateDownloadedMedia } from "../media/validation/mediaPolicy.js";

const availability=await probeTestDatabase();
const namespace=`bookai-test-media-${randomUUID().slice(0,12)}`;
const queueEnv={NODE_ENV:"test",TEST_REDIS_URL:process.env.TEST_REDIS_URL,QUEUE_ENABLED:"true",QUEUE_NAMESPACE:namespace};
let queueConfig;try{queueConfig=getSafeTestQueueConfig({env:queueEnv,namespace});}catch{/* unavailable */}
if(process.env.REQUIRE_POSTGRES_TESTS==="true"&&!availability.available)throw new Error("Required BookAi PostgreSQL fixture unavailable.");
if(process.env.REQUIRE_REDIS_TESTS==="true"&&!queueConfig)throw new Error("Required BookAi Redis fixture unavailable.");
const secret="fixture_media_"+ "x".repeat(32),chat=310001;
const voice=Buffer.from("OggS synthetic voice bytes");
const pdf=Buffer.from("%PDF-1.4\n% SYNTHETIC_PDF_CONTENT_NOT_FOR_MODEL\n%%EOF\n");
const photo=Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x0b,0x08,0x00,0x10,0x00,0x10,0x01,0x01,0x11,0x00,0xff,0xd9]);

test("protects media handles by exact scope and parses bounded JPEG dimensions",()=>{
  const protector=createTelegramMediaHandleProtector({key:Buffer.alloc(32,19)});
  const scope={botScope:"fixture-bot",conversationId:randomUUID(),messageId:randomUUID(),consentEpoch:"3",automationGeneration:"2"};
  const encrypted=protector.protect("fixture_file_id",scope);
  assert.doesNotMatch(encrypted,/fixture_file_id/);
  assert.equal(protector.reveal(encrypted,scope),"fixture_file_id");
  assert.throws(()=>protector.reveal(encrypted,{...scope,messageId:randomUUID()}),/authenticated/);
  assert.throws(()=>protector.reveal(encrypted,{...scope,automationGeneration:"3"}),/authenticated/);
  assert.deepEqual(imageDimensions(photo,detectSignature(photo)),{width:16,height:16});
  assert.equal(imageDimensions(photo.subarray(0,8),detectSignature(photo)),null);
});

test("rejects unsupported voice captions, unapproved document formats and invalid provider paths without a file download",async()=>{
  const config=resolveTelegramCustomerConfig({env:{TELEGRAM_CUSTOMER_BOT_ENABLED:"true",TELEGRAM_CUSTOMER_BOT_TOKEN:"100001:"+"f".repeat(35),TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN:secret}});
  const mediaConfig={...resolveMediaProcessingConfig({env:{}}),enabled:true};
  let calls=0;
  const adapter=createTelegramCustomerAdapter({config,mediaConfig,fetchImpl:async()=>{
    calls++;
    return new Response(JSON.stringify({ok:true,result:{file_id:"fixture_file",file_path:"/untrusted/path",file_size:5}}),{status:200,headers:{"content-type":"application/json"}});
  }});
  try{
    const update={update_id:1,message:{message_id:1,date:1800000000,from:{id:chat,is_bot:false},chat:{id:chat,type:"private"},
      voice:{file_id:"fixture_file",duration:2},caption:"Unsupported standalone voice caption"}};
    assert.equal(adapter.acceptWebhook({payload:update,request:{headers:{"x-telegram-bot-api-secret-token":secret}}}).ignored,true);
    const {voice:discardVoice,caption:discardCaption,...base}=update.message;
    const request={headers:{"x-telegram-bot-api-secret-token":secret}};
    const accept=fields=>adapter.acceptWebhook({payload:{update_id:2,message:{...base,...fields}},request});
    const document={file_id:"fixture_pdf",mime_type:"application/pdf",file_name:"synthetic-original-name.pdf",file_size:pdf.length};
    assert.equal(accept({document:{...document,mime_type:"application/octet-stream"}}).ignored,true);
    assert.equal(accept({document:{...document,file_size:mediaConfig.maxDocumentBytes+1}}).ignored,true);
    assert.equal(accept({document,video:{file_id:"unsupported_video"}}).ignored,true);
    const accepted=accept({document,caption:"Synthetic PDF caption"});
    assert.equal(accepted.command,"media");
    assert.equal(accepted.media.contentType,"document");
    assert.equal(accepted.text,"Synthetic PDF caption");
    const invalidPdf=Buffer.from("synthetic non-PDF content");
    assert.throws(()=>validateDownloadedMedia({contentType:"document",declaredMimeType:"application/pdf",filename:"document.pdf",
      bytes:invalidPdf.length,signature:detectSignature(invalidPdf),config:mediaConfig}),/signature/);
    assert.doesNotMatch(JSON.stringify(accepted),/synthetic-original-name/);
    await assert.rejects(adapter.openMediaStream({fileId:"fixture_file",contentType:"voice",durationMs:2000}),/could not be opened/);
    assert.equal(calls,1);
  }finally{adapter.close();}
});

async function waitFor(predicate,timeoutMs=12000){
  const end=Date.now()+timeoutMs;
  while(Date.now()<end){const value=await predicate();if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}
  throw new Error("Synthetic media scenario timed out.");
}
test("processes only consented private Telegram fixture voice/photos/PDF metadata and revokes delayed downloads",{
  skip:!availability.available||!queueConfig,timeout:45000,
},async()=>{
  const database=await createIsolatedTestDatabase();
  const root=await mkdtemp(join(tmpdir(),"bookai-media-fixture-"));
  const env={...queueEnv,PERSISTENCE_DRIVER:"postgres",TEST_DATABASE_URL:process.env.TEST_DATABASE_URL,DATABASE_SSL:"disable",
    TELEGRAM_CUSTOMER_BOT_ENABLED:"true",TELEGRAM_CUSTOMER_BOT_TOKEN:"100001:"+"f".repeat(35),
    TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN:secret,MESSAGING_IDENTITY_ENCRYPTION_KEY:Buffer.alloc(32,19).toString("base64"),
    TURN_ASSEMBLY_ENABLED:"true",TURN_TEXT_QUIET_WINDOW_MS:"100",TURN_MEDIA_QUIET_WINDOW_MS:"100",
    TURN_MAXIMUM_WAIT_MS:"750",TURN_PRESENCE_EXTENSION_MS:"0",TURN_RECONCILIATION_INTERVAL_MS:"250",
    OUTBOX_DISPATCHER_ENABLED:"true",OUTBOX_SCAN_INTERVAL_MS:"1000",
    MEDIA_PROCESSING_ENABLED:"true",MEDIA_STORAGE_DRIVER:"local",MEDIA_STORAGE_LOCAL_ROOT:root,
    MEDIA_TRANSCRIPTION_PROVIDER:"fake",MEDIA_IMAGE_DESCRIPTION_PROVIDER:"fake",
  };
  let runtime,server,sequence=0,update=0,resumeDelayed,delayedStarted=false;
  let sends=0;const methods=[],downloaded=[];
  const json=result=>new Response(JSON.stringify({ok:true,result}),{status:200,headers:{"content-type":"application/json"}});
  const fetchImpl=async(url,options)=>{
    const path=new URL(url).pathname,method=path.split("/").at(-1);
    methods.push(method);
    if(method==="sendMessage"){const body=JSON.parse(options.body);assert.equal(body.chat_id,String(chat));sends++;return json({message_id:++sequence,chat:{id:chat}});}
    if(method==="getFile"){
      const fileId=JSON.parse(options.body).file_id;
      assert.ok(["fixture_voice_file","fixture_photo_file","fixture_pdf_file","fixture_delayed_voice"].includes(fileId));
      if(fileId==="fixture_delayed_voice"){
        delayedStarted=true;await new Promise(resolve=>{resumeDelayed=resolve;});
      }
      const isPhoto=fileId==="fixture_photo_file",isPdf=fileId==="fixture_pdf_file",bytes=isPhoto?photo:isPdf?pdf:voice;
      return json({file_id:fileId,file_path:isPhoto?"photos/fixture.jpg":isPdf?"documents/synthetic-original-name.pdf":fileId==="fixture_delayed_voice"?"voice/delayed.ogg":"voice/fixture.ogg",file_size:bytes.length});
    }
    if(options.method==="GET"){
      assert.equal(options.redirect,"error");
      downloaded.push(method);
      const bytes=method.endsWith(".jpg")?photo:method.endsWith(".pdf")?pdf:voice;
      return new Response(bytes,{status:200,headers:{"content-length":String(bytes.length)}});
    }
    throw new Error("Unknown fixture transport operation.");
  };
  try{
    runtime=await createRuntime({env,pool:database.pool,ownPool:false,telegramCustomerFetch:fetchImpl});
    server=createServer({runtime});await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const post=async fields=>{
      const response=await fetch(`http://127.0.0.1:${server.address().port}/api/integrations/telegram/customer/webhook`,{
        method:"POST",headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":secret},
        body:JSON.stringify({update_id:++update,message:{message_id:++sequence,date:1800000000,from:{id:chat,is_bot:false},
          chat:{id:chat,type:"private"},...fields}})});
      assert.equal(response.status,202);
    };
    const voiceFields=file_id=>({voice:{file_id,file_unique_id:"fixture_unique",duration:2,mime_type:"audio/ogg",file_size:voice.length}});
    const pdfFields={document:{file_id:"fixture_pdf_file",file_unique_id:"fixture_unique_pdf",mime_type:"application/pdf",file_name:"synthetic-original-name.pdf",file_size:pdf.length},caption:"Synthetic repair PDF"};
    const count=async table=>Number((await database.pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count);
    await post(voiceFields("fixture_voice_file"));
    await waitFor(()=>sends===1);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM outbox_messages WHERE status='sent'")).rows[0].count)===1);
    assert.equal(await count("telegram_customer_media_handles"),0);
    assert.equal(downloaded.length,0);
    await post(pdfFields);
    assert.equal(await count("telegram_customer_media_handles"),0);
    await post({text:"/consent"});
    // Simulate an existing v2 consent in the disposable DB; PDF requires a
    // fresh delivered current notice before any attachment is accepted.
    await database.pool.query("UPDATE telegram_customer_consents SET notice_version='telegram-consent-v2'");
    assert.equal((await runtime.services.aiOperations.overview()).conversations[0].consent,"renewal_required");
    const legacyScope=(await database.pool.query(`SELECT c.id AS conversation_id,i.id AS identity_id,
      i.channel_metadata_json->>'botScope' AS bot_scope,consent.last_command_sequence::text AS epoch,
      c.automation_generation::text AS generation
      FROM conversations c JOIN channel_identities i ON i.id=c.channel_identity_id
      JOIN telegram_customer_consents consent ON consent.identity_id=i.id`)).rows[0];
    const fixtureRepos=createPostgresRepositories({pool:database.pool});
    const oldMessage=await fixtureRepos.messageRepository.createMessage({conversationId:legacyScope.conversation_id,channel:"telegram",
      direction:"inbound",contentType:"voice",senderType:"customer",senderChannelIdentityId:legacyScope.identity_id,body:"",
      metadata:{connector:"telegram_customer",consentEpoch:legacyScope.epoch,automationGeneration:legacyScope.generation},status:"failed"});
    const oldFile="synthetic_legacy_media_handle",oldScope={conversationId:legacyScope.conversation_id,messageId:oldMessage.id,
      botScope:legacyScope.bot_scope,consentEpoch:legacyScope.epoch,automationGeneration:legacyScope.generation};
    const oldHandle=createTelegramMediaHandleProtector({key:Buffer.alloc(32,19)}).protect(oldFile,oldScope);
    await database.pool.query(`INSERT INTO telegram_customer_media_handles(message_id,conversation_id,bot_scope,consent_epoch,
      automation_generation,file_id_ciphertext,file_id_digest,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())`,
      [oldScope.messageId,oldScope.conversationId,oldScope.botScope,oldScope.consentEpoch,oldScope.automationGeneration,oldHandle,
        createHash("sha256").update(oldFile).digest("hex")]);
    assert.equal((await database.pool.query("SELECT file_id_ciphertext FROM telegram_customer_media_handles WHERE message_id=$1",[oldMessage.id])).rows[0].file_id_ciphertext,oldHandle);
    await post(pdfFields);
    await waitFor(()=>sends===2);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM outbox_messages WHERE status='sent'")).rows[0].count)===2);
    assert.equal(await count("telegram_customer_media_handles"),1);
    assert.equal((await database.pool.query("SELECT file_id_ciphertext FROM telegram_customer_media_handles WHERE message_id=$1",[oldMessage.id])).rows[0].file_id_ciphertext,null);
    assert.equal((await database.pool.query("SELECT notice_version,status FROM telegram_customer_consents")).rows[0].status,"pending");
    await post({text:"/consent"});
    assert.equal((await database.pool.query("SELECT notice_version FROM telegram_customer_consents")).rows[0].notice_version,"telegram-consent-v4");
    await post(voiceFields("fixture_voice_file"));
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM media_processing_jobs WHERE status='completed'")).rows[0].count)===1);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='ready'")).rows[0].count)===1);
    await post({photo:[{file_id:"fixture_photo_file",file_unique_id:"fixture_photo_unique",width:16,height:16,file_size:photo.length}],caption:"Synthetic repair photo"});
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM media_processing_jobs WHERE status='completed'")).rows[0].count)===2);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='ready'")).rows[0].count)===2);
    await post({document:{...pdfFields.document,mime_type:"application/octet-stream"}});
    await post({video:{file_id:"unsupported_video"}});
    assert.equal(await count("telegram_customer_media_handles"),3);
    await post(pdfFields);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM media_processing_jobs WHERE status='completed'")).rows[0].count)===3);
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='ready'")).rows[0].count)===3);
    const parts=await database.pool.query("SELECT part_type,part_json FROM normalized_turn_parts");
    assert.ok(parts.rows.some(row=>row.part_type==="voice_transcript"));
    assert.ok(parts.rows.some(row=>row.part_type==="image_description"));
    const doc=parts.rows.find(row=>row.part_type==="document");
    assert.equal(doc.part_json.filename,"document.pdf");
    assert.equal(doc.part_json.mimeType,"application/pdf");
    assert.equal(doc.part_json.caption,"Synthetic repair PDF");
    const safeMetadata=await database.pool.query("SELECT * FROM media_processing_results WHERE result_type='safe_metadata'");
    assert.equal(safeMetadata.rowCount,1);
    assert.doesNotMatch(JSON.stringify(safeMetadata.rows),/SYNTHETIC_PDF_CONTENT_NOT_FOR_MODEL|synthetic-original-name|fixture_pdf_file/i);
    assert.doesNotMatch(JSON.stringify(parts.rows),/fixture_voice_file|fixture_photo_file|fixture_pdf_file|synthetic-original-name|SYNTHETIC_PDF_CONTENT_NOT_FOR_MODEL|file_id|https:\/\//i);
    assert.equal(Number((await database.pool.query("SELECT count(*) FROM telegram_customer_media_handles WHERE file_id_ciphertext IS NOT NULL")).rows[0].count),0);
    assert.deepEqual(downloaded,["fixture.ogg","fixture.jpg","synthetic-original-name.pdf"]);
    const modelInputs=[];
    const model={async getResponse(request){modelInputs.push(JSON.stringify(request));
      return {usage:new Usage({requests:1,inputTokens:10,outputTokens:5,totalTokens:15}),
        output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:"unknown",confidence:0.9})}]}]};
    },async *getStreamedResponse(){throw new Error("Unexpected streaming");}};
    await runtime.startBookAiFixture({model,gateway:{async invoke(){throw new Error("No authority-bearing tool expected for fixture media.");}},
      knowledgeGateway:{async getApprovedGuidance(){throw new Error("No knowledge lookup expected");}},intervalMs:100});
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM normalized_turns WHERE status='completed'")).rows[0].count)===3);
    assert.equal(await count("bookings"),0);
    assert.ok(modelInputs.length>=1&&modelInputs.length<=3);
    assert.ok(modelInputs.some(input=>input.includes("Synthetic repair PDF")));
    assert.doesNotMatch(modelInputs.join("\n"),/SYNTHETIC_PDF_CONTENT_NOT_FOR_MODEL|synthetic-original-name|fixture_pdf_file/i);
    await post(voiceFields("fixture_delayed_voice"));
    await waitFor(()=>delayedStarted);
    await post({text:"/stop"});
    resumeDelayed();
    await waitFor(async()=>Number((await database.pool.query("SELECT count(*) FROM media_processing_jobs WHERE status='dead_letter'")).rows[0].count)===1);
    assert.deepEqual(downloaded,["fixture.ogg","fixture.jpg","synthetic-original-name.pdf"]);
    assert.equal(Number((await database.pool.query("SELECT count(*) FROM telegram_customer_media_handles WHERE file_id_ciphertext IS NOT NULL")).rows[0].count),0);
    assert.equal(methods.filter(method=>method==="getFile").length,4);
    const overview=await runtime.services.aiOperations.overview();
    assert.ok(overview.failures.some(item=>item.kind==="media"&&item.state==="dead_letter"&&item.category==="media_failure"));
    assert.ok(overview.components.some(item=>item.name==="media_processing"));
    assert.doesNotMatch(JSON.stringify(overview),/fixture_delayed_voice|file_id|ciphertext|api.telegram.org/i);
    await post(voiceFields("fixture_voice_file"));
    assert.equal(await count("telegram_customer_media_handles"),5);
  }finally{
    resumeDelayed?.();
    await runtime?.close();
    server?.closeAllConnections?.();if(server)await new Promise(resolve=>server.close(resolve));
    await database.cleanup();
    await cleanupSafeTestQueueNamespace({config:queueConfig});
    await rm(root,{recursive:true,force:true});
  }
});
