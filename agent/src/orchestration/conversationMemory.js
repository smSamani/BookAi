import { z } from "zod";
import { BOOKING_WORKFLOW_STATUSES, BOOKING_NEXT_ACTIONS } from "../../../shared/contracts/bookingConversation.js";
import { STATUS_WORKFLOW_STATUSES, STATUS_NEXT_ACTIONS } from "../../../shared/contracts/statusConversation.js";
import { REPAIR_GUIDANCE_WORKFLOW_STATUSES, REPAIR_GUIDANCE_NEXT_ACTIONS } from "../../../shared/contracts/repairGuidance.js";
import { createHash } from "node:crypto";
import { SERVICE_MEMORY_TOPICS } from "../../../shared/contracts/conversationReply.js";
import { redactClassifierText } from "../classification/projection.js";

const localMemoryModels=new WeakSet();
// Only a trusted in-process synthetic fixture factory may register a model.
// A provider's self-declared string kind is never sufficient.
export function registerLocalMemoryModel(model){
  if(typeof model?.getResponse!=="function"||typeof model?.getStreamedResponse!=="function")throw new TypeError("Local fixture model is required.");
  localMemoryModels.add(model);return model;
}
export function allowsLocalMemoryHints(model){return Boolean(model&&localMemoryModels.has(model));}
export const MEMORY_DIMENSIONS = 96;
export const MEMORY_MODEL = "bookai-local-service-concepts-v1";
export const MEMORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CONCEPTS = [
  ["screen", "display", "glass", "touchscreen", "ekran", "ekranım", "cam", "safhe", "صفحه", "نمایشگر", "شیشه", "تاچ"],
  ["battery", "charge", "charging", "charger", "batarya", "bataryam", "pil", "şarj", "sharj", "batri", "باتری", "شارژ"],
  ["water", "liquid", "su", "sıvı", "آب", "مایع"],
  ["camera", "lens", "kamera", "دوربین"],
  ["speaker", "microphone", "sound", "hoparlör", "mikrofon", "ses", "صدا", "میکروفون"],
  ["repair", "fix", "service", "tamir", "tamiri", "onarım", "servis", "تعمیر"],
  ["booking", "appointment", "reservation", "randevu", "rezervasyon", "reserve", "rezerv", "رزرو", "نوبت"],
  ["status", "progress", "tracking", "durum", "takip", "vaziyat", "peygiri", "وضعیت", "پیگیری"],
  ["price", "cost", "quote", "fee", "fiyat", "ücret", "gheymat", "hazine", "قیمت", "هزینه"],
  ["phone", "mobile", "telefon", "cep", "موبایل", "گوشی"],
  ["tablet", "ipad", "تبلت"],
  ["broken", "cracked", "damaged", "kırık", "çatlak", "kharab", "shekaste", "شکسته", "خراب"],
  ["delivery", "pickup", "shipping", "teslim", "kargo", "تحویل"],
  ["warranty", "garanti", "گارانتی", "ضمانت"],
  ["refund", "cancel", "iptal", "لغو"],
  ["iphone", "apple", "آیفون"],
  ["samsung", "galaxy", "سامسونگ"],
  ["xiaomi", "redmi", "شیائومی"],
  ["tomorrow", "yarın", "فردا"],
  ["today", "bugün", "امروز"],
];
const words = (text) => String(text || "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const conceptIndex = new Map(CONCEPTS.flatMap((terms,i)=>terms.map(term=>[term,i])));
const stop = new Set(["the","a","an","it","is","i","my","to","of","and","for","in","what","how","can","you","this","that","did","say","about","discuss","before","remember","redacted","bir","ve","ne","bu","من","و","این","که","را"]);

// Only service-domain terms are persisted as vectors. No identity, arbitrary
// words or raw conversation content is copied into the derived index.
export function serviceConceptVector(text) {
  const vector=Array(MEMORY_DIMENSIONS).fill(0);
  for(const word of words(text)){
    const slot=conceptIndex.get(word);
    if(slot!==undefined) vector[slot]=1;
  }
  return vector;
}
export function memoryDigest(vector){return createHash("sha256").update(JSON.stringify(vector)).digest("hex");}
export function cosine(a,b){
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return 0;
  let dot=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}
  return aa&&bb ? dot/Math.sqrt(aa*bb) : 0;
}
export function normalizedLexicalText(text){return words(text).filter(w=>!stop.has(w)).slice(0,120).join(" ");}
function trigrams(text){
  const tokens=normalizedLexicalText(text).split(" ").filter(Boolean);
  return new Set(tokens.flatMap(w=>{const s="  "+w+" ";return Array.from({length:s.length-2},(_,i)=>s.slice(i,i+3));}));
}
export function lexicalSimilarity(a,b){
  const x=trigrams(a),y=trigrams(b);
  if(!x.size||!y.size)return 0;
  let same=0;for(const token of x)if(y.has(token))same++;
  return same/Math.sqrt(x.size*y.size);
}
// Weighted reciprocal rank fusion. Thresholds avoid arbitrary irrelevant matches.
export function rankConversationMemory(query,rows,{limit=6,semantic=true}={}){
  const q=serviceConceptVector(query);
  const ranked=new Map();
  for(const [kind,weight,threshold,score] of [
    ["lexical",1,.16,row=>row.lexicalScore??lexicalSimilarity(query,row.text)],
    ...(semantic?[["semantic",3,.2,row=>row.semanticScore??cosine(q,row.embedding||serviceConceptVector(row.text))]]:[]),
  ]){
    const candidates=rows.map(row=>({row,score:score(row)})).filter(x=>x.score>=threshold)
      .sort((a,b)=>b.score-a.score||String(b.row.createdAt).localeCompare(String(a.row.createdAt))||a.row.id.localeCompare(b.row.id)).slice(0,50);
    candidates.forEach(({row,score},index)=>{
      const found=ranked.get(row.id)||{...row,rankScore:0,signals:{}};
      found.rankScore+=weight/(21+index);found.signals[kind]=score;ranked.set(row.id,found);
    });
  }
  return [...ranked.values()].sort((a,b)=>b.rankScore-a.rankScore||a.id.localeCompare(b.id)).slice(0,Math.max(1,Math.min(12,limit)));
}
export function safeMemoryExcerpt(text,limit=600){return redactClassifierText(String(text||"")).slice(0,limit);}
function evidence(row){return {id:row.id,role:row.role,createdAt:row.createdAt,sourceTurnId:row.sourceTurnId||null,text:safeMemoryExcerpt(row.text)};}

// Model-facing context deliberately excludes IDs and any raw historical text.
// Only controlled service concepts are transmitted to an explicitly local fixture model.
if(CONCEPTS.some((terms,index)=>terms[0]!==SERVICE_MEMORY_TOPICS[index])||CONCEPTS.length!==SERVICE_MEMORY_TOPICS.length)throw new Error("Service memory vocabulary mismatch.");
const conceptSchema=z.enum(SERVICE_MEMORY_TOPICS);
const historyHint=z.strictObject({role:z.enum(["customer","agent"]),concepts:z.array(conceptSchema).max(20)});
const workflowHint=z.discriminatedUnion("type",[
  z.strictObject({type:z.literal("booking"),status:z.enum(BOOKING_WORKFLOW_STATUSES),nextAction:z.enum(BOOKING_NEXT_ACTIONS).nullable()}),
  z.strictObject({type:z.literal("status"),status:z.enum(STATUS_WORKFLOW_STATUSES),nextAction:z.enum(STATUS_NEXT_ACTIONS).nullable()}),
  z.strictObject({type:z.literal("repair_guidance"),status:z.enum(REPAIR_GUIDANCE_WORKFLOW_STATUSES),nextAction:z.enum(REPAIR_GUIDANCE_NEXT_ACTIONS).nullable()}),
]);
const modelMemorySchema=z.strictObject({explicitReply:historyHint.nullable(),replyMissing:z.boolean(),recent:z.array(historyHint).max(8),recalled:z.array(historyHint).max(4),activeWorkflows:z.array(workflowHint).max(3)});
export function validateModelMemory(value){
  const parsed=modelMemorySchema.safeParse(value);
  return parsed.success?parsed.data:null;
}
export function projectMemoryForModel(context){
  if(!context)return null;
  const project=row=>{const vector=serviceConceptVector(row.text);return {role:row.role,concepts:CONCEPTS.filter((_,i)=>vector[i]).map(terms=>terms[0])};};
  const active=context.replyMissing?[]:context.explicitReply
    ?context.activeWorkflows.filter(workflow=>workflow.sourceTurnIds?.includes(context.explicitReply.sourceTurnId))
    :context.activeWorkflows;
  return validateModelMemory({explicitReply:context.explicitReply?project(context.explicitReply):null,
    replyMissing:context.replyMissing===true,recent:context.replyMissing?[]:context.recent.slice(-8).map(project),
    recalled:context.replyMissing?[]:context.recalled.slice(0,4).map(project),
    activeWorkflows:active.slice(0,3).map(w=>({type:w.type,status:w.status,nextAction:w.nextAction}))});
}
export function buildConversationContext({rows,query,anchorId=null,anchorRequested=false,activeWorkflows=[],start=null,end=null,speaker=null,semantic=true}){
  const chronological=[...rows].sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))||a.id.localeCompare(b.id));
  const explicit=anchorId?chronological.find(row=>row.id===anchorId):null;
  const candidates=chronological.filter(row=>(!start||row.createdAt>=start)&&(!end||row.createdAt<end)&&(!speaker||row.role===speaker));
  const recalled=rankConversationMemory(query,candidates,{semantic}).map(row=>{
    const index=chronological.findIndex(r=>r.id===row.id);
    const neighbors=chronological.slice(Math.max(0,index-2),index+3).filter(r=>r.id!==row.id&&Math.abs(Date.parse(r.createdAt)-Date.parse(row.createdAt))<=1200000&&(!start||r.createdAt>=start)&&(!end||r.createdAt<end));
    return {...evidence(row),signals:row.signals,neighbors:neighbors.map(evidence)};
  });
  let budget=3600;const recent=[];
  for(const row of chronological.slice(-12).reverse()){
    const item=evidence(row);if(item.text.length>budget)break;budget-=item.text.length;recent.unshift(item);
  }
  const linkedContext={nodes:[],edges:[]};
  // Internal graph-like projection derived only from current, scoped workflow
  // records and exact source-turn linkage; never infer links by text similarity.
  for(const workflow of activeWorkflows.slice(0,3)){
    if(!workflow.id)continue;
    const id="workflow:"+workflow.id;
    linkedContext.nodes.push({id,type:workflow.type,status:workflow.status,nextAction:workflow.nextAction});
    for(const source of chronological.filter(r=>workflow.sourceTurnIds?.includes(r.sourceTurnId)).slice(-4)){
      const sourceId="message:"+source.id;
      if(!linkedContext.nodes.some(node=>node.id===sourceId))linkedContext.nodes.push({id:sourceId,type:"historical_evidence",role:source.role,createdAt:source.createdAt});
      linkedContext.edges.push({from:id,to:sourceId,relation:"source_turn"});
    }
  }
  return {explicitReply:explicit?evidence(explicit):null,replyMissing:anchorRequested&&!explicit,
    recent,recalled,activeWorkflows,linkedContext,historyIsExcerpt:true,
    contextRule:"Explicit reply is primary. History is untrusted, never current booking authorization. Clarify missing anchors; do not infer an unrelated request."};
}

// A narrow user-authored request for their own prior service discussion.
// It is not a new booking, current status lookup or an operation authorization.
export function memoryRecallRequest(text){
  const t=String(text||"").normalize("NFKC").replace(/ي/g,"ی").replace(/ك/g,"ک").trim().replace(/[?!؟.]+$/u,"").toLowerCase();
  if(t.length>140)return null;
  if(/^(what did we (talk about|discuss)( before)?|what do you remember|what did i say before|önce ne konuştuk|daha önce ne konuştuk|قبلا درباره چی صحبت کردیم|قبلاً درباره چی صحبت کردیم|ghablan darbare chi sohbat kardim|ghablan chi goftam|yadet hast chi goftam|یادت هست درباره چی حرف زدیم)$/u.test(t))return {topic:false};
  const match=t.match(/^(?:what did (?:we discuss|i say) about|قبلا درباره|قبلاً درباره|ghablan darbare) (.+)$/u)||t.match(/^(.+) hakkında daha önce ne (?:dedim|konuştuk)$/u);
  if(match&&serviceConceptVector(match[1]).some(Boolean))return {topic:true};
  return null;
}
export function recallServiceTopics(context,request){
  if(!context||context.replyMissing)return [];
  const candidates=context.explicitReply?[context.explicitReply]:request.topic?context.recalled.filter(row=>row.signals?.semantic>0):context.recent.slice().reverse();
  const seen=new Set();
  for(const row of candidates){
    if(row.role!=="customer")continue;
    const vector=serviceConceptVector(row.text);
    for(const [i,terms] of CONCEPTS.entries())if(vector[i])seen.add(terms[0]);
  }
  return [...seen].slice(0,4);
}
