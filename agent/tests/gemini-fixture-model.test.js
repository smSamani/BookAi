import assert from "node:assert/strict";
import { test } from "node:test";
import { createGeminiFixtureProvider,GEMINI_ROUTER_MODEL,GEMINI_CHAT_MODEL,isGeminiFixtureKey } from "../src/orchestration/geminiFixtureModel.js";
import { createAgentsSdkIntentProvider } from "../src/orchestration/agentsSdk.js";
import { createAgentsSdkDialogueProvider } from "../src/orchestration/dialogue.js";
import { renderConversationReply } from "../../shared/contracts/conversationReply.js";
const keys=["A".repeat(35),"B".repeat(35),"C".repeat(35)];
const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const result=(text)=>({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(text)}]}}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:4,totalTokenCount:14}});
function response(status,body,headers={}){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json",...headers}});}
function input(content="salâm khoobid?"){return {normalizedTurnId:id,languageHint:"en",orderedContent:[{kind:"text",content,generated:false,sourceMessageId:id}]};}
test("Gemini exact aliases use the real SDK Runner and typed, no-tool input; conversation replies are fixed",async()=>{
  const calls=[];
  const provider=createGeminiFixtureProvider({keys,fetchImpl:async(url,options)=>{
    assert.equal(url.origin,"https://generativelanguage.googleapis.com");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers["x-goog-api-key"],keys[0]);
    const body=options.body?JSON.parse(options.body):undefined;
    calls.push({path:url.pathname,body});
    if(options.method==="GET")return response(200,{supportedGenerationMethods:["generateContent"]});
    assert.equal(body.tools,undefined);assert.equal(body.generationConfig.responseMimeType,"application/json");
    assert.ok(!JSON.stringify(body).includes(id));
    return response(200,result(url.pathname.includes("lite")?{intent:"unknown",confidence:0.5}:{language:"fa-Latn",kind:"greeting"}));
  }});
  await provider.verifyModels();
  const router=createAgentsSdkIntentProvider({model:provider.model(GEMINI_ROUTER_MODEL),modelName:GEMINI_ROUTER_MODEL});
  assert.equal((await router.classify(input())).intent,"unknown");
  const dialogue=createAgentsSdkDialogueProvider({model:provider.model(GEMINI_CHAT_MODEL)});
  const selected=await dialogue.choose({text:"salam khoobid?",policyLocale:"en"});
  assert.deepEqual(selected,{language:"fa-Latn",kind:"greeting"});
  assert.match(renderConversationReply({conversationId:id,workflowId:id,action:"CONVERSATION_REPLY",version:1,...selected}),/^Salam/);
  assert.equal(calls.length,4);
  assert.equal(provider.stats().requests,2);
});
test("credential standby for invalid key only; 429 freezes both models, never rotates to evade quota",async()=>{
  const calls=[];let time=0;
  const provider=createGeminiFixtureProvider({keys,now:()=>time,fetchImpl:async(url,options)=>{
    calls.push(options.headers["x-goog-api-key"]);
    if(calls.length===1)return response(401,{error:{status:"UNAUTHENTICATED"}});
    return response(429,{error:{status:"RESOURCE_EXHAUSTED"}},{"retry-after":"120"});
  }});
  const classifier=createAgentsSdkIntentProvider({model:provider.model(GEMINI_ROUTER_MODEL),modelName:GEMINI_ROUTER_MODEL});
  await assert.rejects(classifier.classify(input()));
  const dialogue=createAgentsSdkDialogueProvider({model:provider.model(GEMINI_CHAT_MODEL)});
  assert.equal((await dialogue.choose({text:"salam",policyLocale:"en"})).kind,"greeting");
  assert.deepEqual(calls,[keys[0],keys[1]]);
  assert.equal(provider.stats().credentialSlot,2);assert.equal(provider.stats().cooldown,true);
  time=61_000;
  await assert.rejects(classifier.classify(input()));
  assert.equal(calls.length,2);
  time=121_000;await assert.rejects(classifier.classify(input()));
  assert.deepEqual(calls,[keys[0],keys[1],keys[1]]);
});
test("private markers, budget cap, and noncredential failures do not cause generation or key hopping",async()=>{
  let calls=0;const provider=createGeminiFixtureProvider({keys,maxRequests:1,fetchImpl:async(_url,options)=>{
    calls++;assert.equal(options.headers["x-goog-api-key"],keys[0]);return response(503,{error:{status:"UNAVAILABLE"}});
  }});
  const classifier=createAgentsSdkIntentProvider({model:provider.model(GEMINI_ROUTER_MODEL)});
  await assert.rejects(classifier.classify(input("My email is person@example.test")));
  assert.equal(calls,0);
  await assert.rejects(classifier.classify(input("I need help")));
  await assert.rejects(classifier.classify(input("I need help")));
  assert.equal(calls,1);assert.equal(provider.stats().remaining,0);assert.equal(provider.stats().credentialSlot,1);
});
test("structured invalid credential can roll over; generic 400 and 403 cannot",async()=>{
  for(const [failure,expectSlots] of [
    [response(400,{error:{details:[{reason:"API_KEY_INVALID"}]}}),[1,2]],
    [response(400,{error:{status:"INVALID_ARGUMENT"}}),[1]],
    [response(403,{error:{status:"PERMISSION_DENIED"}}),[1]],
  ]){
    const slots=[];
    const provider=createGeminiFixtureProvider({keys,fetchImpl:async(_url,options)=>{
      slots.push(keys.indexOf(options.headers["x-goog-api-key"])+1);
      return slots.length===1?failure:response(200,result({intent:"unknown",confidence:0.5}));
    }});
    const classifier=createAgentsSdkIntentProvider({model:provider.model(GEMINI_ROUTER_MODEL)});
    if(expectSlots.length===2)await classifier.classify(input());else await assert.rejects(classifier.classify(input()));
    assert.deepEqual(slots,expectSlots);
  }
});

test("common multilingual private-input markers skip Gemini without spending a request",async()=>{
  let calls=0;
  const provider=createGeminiFixtureProvider({keys,fetchImpl:async()=>{calls++;return response(200,result({intent:"unknown",confidence:0.5}));}});
  const classifier=createAgentsSdkIntentProvider({model:provider.model(GEMINI_ROUTER_MODEL)});
  for(const text of ["Benim adım Fixture Example","Adresim Fictional Caddesi 12","I live at 12 Fictional Street","I am Fixture Example","نام من نمونه است"]){
    await assert.rejects(classifier.classify(input(text)));
  }
  assert.equal(calls,0);assert.equal(provider.stats().requests,0);
});

test("Google bound authorization key format is accepted without weakening header validation",async()=>{
  const authKeys=["AQ."+"A".repeat(50),"AQ."+"B".repeat(50),"AQ."+"C".repeat(50)];
  for(const key of authKeys)assert.equal(isGeminiFixtureKey(key),true);
  for(const bad of ["AQ."+"A".repeat(50)+"\n","AQ."+ "A".repeat(25)+".extra","Bearer "+authKeys[0],authKeys[0]+":value"])assert.equal(isGeminiFixtureKey(bad),false);
  const provider=createGeminiFixtureProvider({keys:authKeys,fetchImpl:async(_url,options)=>{
    assert.equal(options.headers["x-goog-api-key"],authKeys[0]);return response(200,{supportedGenerationMethods:["generateContent"]});
  }});
  await provider.verifyModels();
});
