import test from "node:test";
import assert from "node:assert/strict";
import {buildConversationContext,cosine,projectMemoryForModel,rankConversationMemory,serviceConceptVector} from "../src/orchestration/conversationMemory.js";

const row=(id,text,minute,role="customer")=>({id,text,role,createdAt:new Date(Date.UTC(2026,11,7,12,minute)).toISOString(),embedding:serviceConceptVector(text)});
const rows=[row("a","My iPhone display cracked",0),row("b","Can you repair it?",1,"agent"),row("c","Battery will not charge",2),row("d","My Samsung warranty",45)];
test("domain semantic recall ranks paraphrases across languages and fuses lexical evidence",()=>{
  assert.equal(cosine(serviceConceptVector("screen"),serviceConceptVector("ekran")),1);
  const hits=rankConversationMemory("broken screen",rows);
  assert.equal(hits[0].id,"a");
  assert.ok(hits[0].signals.semantic>0);
  assert.equal(rankConversationMemory("battery",rows)[0].id,"c");
  assert.ok(rankConversationMemory("battery",rows)[0].signals.lexical>0);
  assert.equal(rankConversationMemory("battery",rows,{semantic:false})[0].id,"c");
  assert.deepEqual(rankConversationMemory("unrelated forest",rows),[]);
});
test("explicit anchor, bounded recent excerpt, temporal/speaker retrieval and neighbors",()=>{
  const c=buildConversationContext({rows,query:"screen",anchorId:"c",anchorRequested:true,start:rows[0].createdAt,end:rows[3].createdAt,speaker:"customer"});
  assert.equal(c.explicitReply.id,"c");
  assert.equal(c.recalled[0].id,"a");
  assert.deepEqual(c.recalled[0].neighbors.map(x=>x.id),["b","c"]);
  assert.ok(c.recent.length<=12);
  const missing=projectMemoryForModel(buildConversationContext({rows,query:"screen",anchorRequested:true,activeWorkflows:[{id:"unrelated",type:"booking",status:"collecting",nextAction:"ASK_DEVICE"}]}));
  assert.equal(missing.replyMissing,true);assert.deepEqual(missing.recent,[]);assert.deepEqual(missing.recalled,[]);assert.deepEqual(missing.activeWorkflows,[]);
});
test("memory projection never forwards raw history, IDs, arbitrary names or private details",()=>{
  const c=buildConversationContext({rows:[row("private-id","Alice secret name, battery and alice@example.test",0)],query:"battery",activeWorkflows:[{type:"booking",status:"collecting",nextAction:"ASK_PHONE",customerName:"Alice"}]});
  const text=JSON.stringify(projectMemoryForModel(c));
  assert.match(text,/battery/);assert.match(text,/ASK_PHONE/);
  for(const forbidden of ["private-id","Alice","alice@example","customerName"])assert.ok(!text.includes(forbidden));
});

test("recall recognizes service history questions without committing a new task",async()=>{
  const {memoryRecallRequest,recallServiceTopics,validateModelMemory}=await import("../src/orchestration/conversationMemory.js");
  const {renderConversationReply}=await import("../../shared/contracts/conversationReply.js");
  const request=memoryRecallRequest("What did we discuss about screen?");
  assert.deepEqual(request,{topic:true});
  const c=buildConversationContext({rows,query:"screen"});
  const topics=recallServiceTopics(c,request);
  assert.ok(topics.includes("screen"));
  assert.equal(memoryRecallRequest("Please book a repair"),null);
  assert.equal(validateModelMemory({recent:[{text:"customer record"}]}),null);
  const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  assert.match(renderConversationReply({action:"CONVERSATION_REPLY",conversationId:id,workflowId:id,version:1,kind:"recall",language:"en",topics}),/past discussion topics/);
});

test("synthetic multilingual service retrieval benchmark and exact workflow evidence links",()=>{
  const corpus=[
    row("screen","display glass",0),row("battery","charger charging",1),row("water","liquid water",2),
    row("camera","lens camera",3),row("sound","speaker microphone sound",4),row("booking","appointment reservation",5),
    row("tracking","progress tracking",6),row("price","fee quote",7),row("delivery","shipping pickup",8),
    row("warranty","warranty",9),row("refund","refund cancel",10),
  ];
  const cases=[["ekran","screen"],["safhe","screen"],["باتری","battery"],["şarj","battery"],
    ["آب","water"],["kamera","camera"],["ses","sound"],["randevu","booking"],["پیگیری","tracking"],
    ["gheymat","price"],["kargo","delivery"],["garanti","warranty"],["iptal","refund"]];
  for(const [query,expected] of cases)assert.equal(rankConversationMemory(query,corpus)[0]?.id,expected,query);
  const evidence=corpus.map(x=>({...x,sourceTurnId:x.id==="battery"?"scoped-turn":"other"}));
  const context=buildConversationContext({rows:evidence,query:"battery",activeWorkflows:[{id:"workflow-id",type:"booking",status:"collecting",nextAction:"ASK_DEVICE",sourceTurnIds:["scoped-turn"]}]});
  assert.deepEqual(context.linkedContext.edges,[{from:"workflow:workflow-id",to:"message:battery",relation:"source_turn"}]);
  assert.ok(!JSON.stringify(projectMemoryForModel(context)).includes("workflow-id"));
});
