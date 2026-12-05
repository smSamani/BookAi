// Explicit native Gemini transport for the supervised synthetic fixture.
// No ambient provider, tool calls, stored provider sessions, or tracing.
import { Usage } from "@openai/agents-core";

export const GEMINI_CHAT_MODEL = "gemini-flash-latest";
export const GEMINI_ROUTER_MODEL = "gemini-flash-lite-latest";
const MODELS=new Set([GEMINI_CHAT_MODEL,GEMINI_ROUTER_MODEL]);
const ORIGIN="https://generativelanguage.googleapis.com";
// AI Studio now issues bound authorization keys with AQ. prefix.
export const isGeminiFixtureKey=value=>typeof value==="string"&&/^(?:AQ\.[A-Za-z0-9_-]{24,197}|[A-Za-z0-9_-]{24,200})$/u.test(value);
const fail=code=>Object.assign(new Error("Gemini fixture model unavailable."),{code});
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);

async function boundedJson(response,max=64*1024){
  const reader=response.body?.getReader();
  if(!reader)throw fail("GEMINI_INVALID_RESPONSE");
  const parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw fail("GEMINI_INVALID_RESPONSE");}parts.push(Buffer.from(value));}}
  finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(parts).toString("utf8"));}catch{throw fail("GEMINI_INVALID_RESPONSE");}
}
function credentialInvalid(status,body){
  return status===401 || (status===400&&Array.isArray(body?.error?.details)&&body.error.details.some(d=>d?.reason==="API_KEY_INVALID"));
}
function retryAfter(response,now){
  const h=response.headers.get("retry-after");
  const a=h&&/^\d+$/u.test(h)?Number(h)*1000:Date.parse(h||"")-now;
  return Math.max(60_000,Number.isFinite(a)?a:0);
}
function getInput(request){
  if(request.tools?.length||request.handoffs?.length||request.previousResponseId||request.conversationId||request.prompt||request.tracing)throw fail("GEMINI_REQUEST_REJECTED");
  const input=typeof request.input==="string"?request.input:
    Array.isArray(request.input)&&request.input.length===1&&request.input[0]?.role==="user"&&typeof request.input[0].content==="string"?request.input[0].content:null;
  if(typeof input!=="string"||input.length>6000||typeof request.systemInstructions!=="string"||request.systemInstructions.length>8000)throw fail("GEMINI_REQUEST_REJECTED");
  // The only accepted callers use structured redacted fixture data.
  let parsed;try{parsed=JSON.parse(input);}catch{throw fail("GEMINI_REQUEST_REJECTED");}
  if(!object(parsed))throw fail("GEMINI_REQUEST_REJECTED");
  // A detected sensitive marker means skip the provider, not send a redacted
  // fragment with other, potentially identifying context. No real customer
  // data is authorized in this free-tier test.
  if(/\[redacted\]|https?:\/\/|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|(?:\+?\d[\d\s().-]{7,}\d)|\b(?:password|api[-_ ]?key|address|postcode|my name is|phone number)\b|(?:آدرس|شماره تلفن|رمز عبور|اسم من|نام من|adım|ismim|adresim|telefonum|numaram|doğum|kimlik|cadde|sokak|mahalle)|\b(?:i live at|i reside at|my home is|my number is|call me at|esmam|shomaram|adresam)\b/iu.test(input)||/\bI am [A-Z][a-z]{1,24} [A-Z][a-z]{1,24}\b/u.test(input))throw fail("GEMINI_PRIVATE_INPUT_SKIPPED");
  if(request.outputType?.type!=="json_schema"||!object(request.outputType.schema))throw fail("GEMINI_REQUEST_REJECTED");
  const { $schema, ...schema }=request.outputType.schema;
  void $schema;
  return {input,schema,instructions:request.systemInstructions};
}

export function createGeminiFixtureProvider({keys,fetchImpl=globalThis.fetch,now=Date.now,maxRequests=24,maxPerMinute=4}={}){
  if(!Array.isArray(keys)||keys.length!==3||keys.some(k=>!isGeminiFixtureKey(k))||new Set(keys).size!==3)throw fail("GEMINI_CREDENTIALS_INVALID");
  if(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>30||!Number.isSafeInteger(maxPerMinute)||maxPerMinute<1||maxPerMinute>6)throw fail("GEMINI_BUDGET_INVALID");
  let active=0,total=0,cooldownUntil=0;const recent=[];let closed=false,inFlight=false;const shutdown=new AbortController();
  function reserve(){
    const t=now();while(recent.length&&recent[0]<=t-60_000)recent.shift();
    if(closed||active>=keys.length)throw fail("GEMINI_CREDENTIALS_UNAVAILABLE");
    if(t<cooldownUntil||recent.length>=maxPerMinute||total>=maxRequests)throw fail("GEMINI_THROTTLED");
    total++;recent.push(t);
  }
  async function request(modelId,{method="GET",body,signal}={}){
    if(!MODELS.has(modelId)||closed||inFlight||signal?.aborted)throw fail("GEMINI_REQUEST_REJECTED");
    inFlight=true;
    try{for(let attempt=0;attempt<keys.length;attempt++){
      if(active>=keys.length||closed||signal?.aborted)throw fail("GEMINI_CREDENTIALS_UNAVAILABLE");
      // Metadata checks have no inference payload; generation shares one budget
      // across models and all credentials. 429 never changes active key.
      if(method==="POST")reserve();
      let response,parsed;
      try{
        const combined=AbortSignal.any([shutdown.signal,AbortSignal.timeout(12_000),...(signal?[signal]:[])]);
        response=await fetchImpl(new URL("/v1beta/models/"+modelId+(method==="POST"?":generateContent":""),ORIGIN),
          {method,headers:{"x-goog-api-key":keys[active],"Accept":"application/json",...(body?{"Content-Type":"application/json"}:{})},
            ...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:combined});
        if(response.status===429){cooldownUntil=Math.max(cooldownUntil,now()+retryAfter(response,now()));await response.body?.cancel();throw fail("GEMINI_THROTTLED");}
        if(response.status===503||response.status===500){cooldownUntil=Math.max(cooldownUntil,now()+5_000);await response.body?.cancel();throw fail("GEMINI_TEMPORARY_UNAVAILABLE");}
        parsed=await boundedJson(response);
      }catch(error){if(["GEMINI_THROTTLED","GEMINI_TEMPORARY_UNAVAILABLE"].includes(error?.code))throw error;cooldownUntil=Math.max(cooldownUntil,now()+5_000);throw fail("GEMINI_TRANSPORT_UNAVAILABLE");}
      if(response.ok)return parsed;
      if(credentialInvalid(response.status,parsed)){active++;continue;}
      // No key rollover for quota, permissions, unavailable model, or capacity.
      throw fail("GEMINI_REQUEST_REJECTED");
    }
    throw fail("GEMINI_CREDENTIALS_UNAVAILABLE");
    }finally{inFlight=false;}
  }
  function model(modelId){
    if(!MODELS.has(modelId))throw fail("GEMINI_MODEL_INVALID");
    return Object.freeze({
      providerKind:"gemini-fixture",
      async getResponse(req){
        const {input,schema,instructions}=getInput(req);
        const result=await request(modelId,{method:"POST",signal:req.signal,body:{
          systemInstruction:{parts:[{text:instructions}]},contents:[{role:"user",parts:[{text:input}]}],
          generationConfig:{responseMimeType:"application/json",responseJsonSchema:schema,maxOutputTokens:512,thinkingConfig:{thinkingLevel:"low"}},
        }});
        const candidate=result?.candidates?.[0];
        const text=candidate?.content?.parts?.filter(p=>!p.thought&&typeof p.text==="string").map(p=>p.text).join("")||"";
        if(candidate?.finishReason!=="STOP"||!text||text.length>4096)throw fail("GEMINI_INVALID_RESPONSE");
        const usage=result?.usageMetadata||{};
        const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
        return {usage:new Usage({requests:1,inputTokens:count(usage.promptTokenCount),outputTokens:count(usage.candidatesTokenCount),totalTokens:count(usage.totalTokenCount)}),
          output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text}]}]};
      },
      async *getStreamedResponse(){throw fail("GEMINI_STREAM_DISABLED");},
    });
  }
  return Object.freeze({model,async verifyModels(){
    for(const id of [GEMINI_ROUTER_MODEL,GEMINI_CHAT_MODEL]){const metadata=await request(id);if(!Array.isArray(metadata?.supportedGenerationMethods)||!metadata.supportedGenerationMethods.includes("generateContent"))throw fail("GEMINI_MODEL_UNAVAILABLE");}
  },stats:()=>({requests:total,remaining:maxRequests-total,credentialSlot:active+1,cooldown:now()<cooldownUntil}),close(){closed=true;shutdown.abort();}});
}
