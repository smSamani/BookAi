import { randomUUID } from "node:crypto";
import { Usage } from "@openai/agents-core";
import { createBookAiTurnRouter } from "../../agent/src/orchestration/bookAiTurnRouter.js";
import { aiRouteLabRequestSchema,aiRouteLabResultSchema } from "../../shared/contracts/aiOperations.js";

const cases=Object.freeze({
  missing_consent:{text:"Synthetic routing inquiry",consentGranted:false,automationAllowed:true,expected:"blocked",model:"status"},
  human_takeover:{text:"Synthetic routing inquiry",consentGranted:true,automationAllowed:false,expected:"blocked",model:"status"},
  human_request:{text:"I want to speak to a human",consentGranted:true,automationAllowed:true,expected:"human_help",model:"status"},
  sdk_status:{text:"Synthetic routing inquiry",consentGranted:true,automationAllowed:true,expected:"status",model:"status"},
});

export async function runBookAiRouteLab(input) {
  const {scenario}=aiRouteLabRequestSchema.parse(input);
  const fixture=cases[scenario];
  let modelInvocations=0;
  const model={
    async getResponse(){
      modelInvocations++;
      return {usage:new Usage({requests:1,inputTokens:10,outputTokens:5,totalTokens:15}),
        output:[{type:"message",role:"assistant",status:"completed",content:[{type:"output_text",text:JSON.stringify({intent:fixture.model,confidence:0.9})}]}]};
    },
    async *getStreamedResponse(){throw new Error("Unexpected synthetic streaming.");},
  };
  const conversationId=randomUUID(),at=new Date().toISOString();
  const router=createBookAiTurnRouter({model,loadEligibility:async()=>({conversationId,consentGranted:fixture.consentGranted,automationAllowed:fixture.automationAllowed})});
  const result=await router.route({normalizedTurn:{id:randomUUID(),conversationId,processingBatchId:randomUUID(),channel:"telegram",
    parts:[{id:randomUUID(),type:"text",text:fixture.text,sequence:0,arrivalOrder:0,arrivedAt:at,replyReference:null,metadata:{}}],
    createdAt:at,replyReference:null,languageHint:"en",metadata:{}}});
  return aiRouteLabResultSchema.parse({scenario,expectedRoute:fixture.expected,actualRoute:result.route,
    modelInvocations,passed:result.route===fixture.expected&&modelInvocations===(scenario==="sdk_status"?1:0)});
}
