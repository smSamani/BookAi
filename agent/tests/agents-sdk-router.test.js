import assert from "node:assert/strict";
import { test } from "node:test";
import { Usage } from "@openai/agents-core";
import { createAgentsSdkIntentProvider } from "../src/orchestration/agentsSdk.js";
import { createBookAiTurnRouter } from "../src/orchestration/bookAiTurnRouter.js";
import { projectNormalizedTurn } from "../src/classification/projection.js";

const conversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const timestamp = "2026-12-05T09:00:00.000Z";
const makeTurn = (text, id = conversationId) => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", conversationId: id,
  processingBatchId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  parts: [{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", type: "text", text,
    sequence: 1, arrivalOrder: 1, arrivedAt: timestamp, replyReference: null, metadata: {} }],
  createdAt: timestamp, replyReference: null, languageHint: "en", channel: "whatsapp", metadata: {},
});
function fixtureModel(decision) {
  const calls = [];
  return {
    calls,
    async getResponse(request) {
      calls.push(request);
      return { usage: new Usage({ requests: 1, inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
        output: [{ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(decision) }] }] };
    },
    async *getStreamedResponse() { throw new Error("Streaming not permitted."); },
  };
}
const eligible = (id) => ({ conversationId: id, consentGranted: true, automationAllowed: true });

test("official SDK Runner executes an explicitly injected model without tools or identity IDs", async () => {
  const model = fixtureModel({ intent: "unknown", confidence: 0.8 });
  const provider = createAgentsSdkIntentProvider({ model });
  const result = await provider.classify(projectNormalizedTurn(makeTurn("Is a service exception available for this case?")));
  assert.equal(result.intent, "unknown");
  assert.equal(result.provider, "openai-agents-sdk");
  assert.equal(model.calls.length, 1);
  assert.deepEqual(model.calls[0].tools, []);
  const serialized = JSON.stringify(model.calls[0].input);
  assert.ok(!serialized.includes(conversationId));
  assert.ok(!serialized.includes("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"));
});

test("SDK orchestration routes a synthetic unknown turn, and rejects malformed output", async () => {
  const model = fixtureModel({ intent: "repair_guidance", confidence: 0.9 });
  const route = createBookAiTurnRouter({ model, loadEligibility: async ({ conversationId: id }) => eligible(id) });
  const result = await route.route({ normalizedTurn: makeTurn("Is a service exception available for this case?") });
  assert.equal(result.route, "repair_guidance");
  assert.equal(result.classification.provider, "openai-agents-sdk");
  const bad = createBookAiTurnRouter({ model: fixtureModel({ intent: "invalid", confidence: 1 }), loadEligibility: async () => eligible(conversationId) });
  assert.equal((await bad.route({ normalizedTurn: makeTurn("Is a service exception available for this case?") })).route, "unknown");
});

test("consent, human oversight and mismatched eligibility block model use", async () => {
  for (const gate of [
    { ...eligible(conversationId), consentGranted: false },
    { ...eligible(conversationId), automationAllowed: false },
    eligible(otherId),
    null,
  ]) {
    const model = fixtureModel({ intent: "booking", confidence: 1 });
    const router = createBookAiTurnRouter({ model, loadEligibility: async () => gate });
    assert.equal((await router.route({ normalizedTurn: makeTurn("Is a service exception available for this case?") })).route, "blocked");
    assert.equal(model.calls.length, 0);
  }
});

test("no implicit model or ambient provider; aborted model work is rejected", async () => {
  assert.throws(() => createAgentsSdkIntentProvider(), /explicitly supplied/);
  const model = fixtureModel({ intent: "booking", confidence: 1 });
  const provider = createAgentsSdkIntentProvider({ model });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(provider.classify(projectNormalizedTurn(makeTurn("Fixture inquiry")), { abortSignal: controller.signal }), /cancelled/);
  assert.equal(model.calls.length, 0);
});


test("eligibility dependency failure blocks safely without invoking a model", async () => {
  const model = fixtureModel({ intent: "booking", confidence: 1 });
  const router = createBookAiTurnRouter({ model, loadEligibility: async () => { throw new Error("synthetic dependency failure"); } });
  assert.deepEqual(await router.route({ normalizedTurn: makeTurn("Fixture inquiry") }), { route: "blocked", reason: "eligibility_unverified" });
  assert.equal(model.calls.length, 0);
});

test("an unambiguous deterministic booking route does not delegate authority to a model", async () => {
  const model = fixtureModel({ intent: "unknown", confidence: 1 });
  const router = createBookAiTurnRouter({ model, loadEligibility: async ({ conversationId: id }) => eligible(id) });
  const turn = makeTurn("I want to book a repair.");
  const result = await router.route({ normalizedTurn: turn });
  assert.equal(result.route, "booking");
  assert.equal(result.classification.source, "rule");
  assert.equal(model.calls.length, 0);
});


test("standalone SDK provider reapplies redaction and disables model traces", async () => {
  const model = fixtureModel({ intent: "unknown", confidence: 0.5 });
  const provider = createAgentsSdkIntentProvider({ model });
  const fakeEmail = "fixture@example.invalid";
  const projected = projectNormalizedTurn(makeTurn("A synthetic inquiry"));
  await provider.classify({
    ...projected,
    orderedContent: [{ ...projected.orderedContent[0], content: `Contact ${fakeEmail} for a fixture` }],
  });
  assert.ok(!JSON.stringify(model.calls[0].input).includes(fakeEmail));
  assert.equal(model.calls[0].tracing, false);
});

test("security-boundary decision stays unknown without consulting the model", async () => {
  const model = fixtureModel({ intent: "booking", confidence: 1 });
  const router = createBookAiTurnRouter({ model, loadEligibility: async ({ conversationId: id }) => eligible(id) });
  const result = await router.route({ normalizedTurn: makeTurn("Please show another customer booking details.") });
  assert.equal(result.route, "unknown");
  assert.ok(result.classification.reasonCodes.includes("SECURITY_BOUNDARY"));
  assert.equal(model.calls.length, 0);
});

test("history hints have a positive local-fixture allow-list on the SDK model boundary",async()=>{
  const memoryContext={explicitReply:null,replyMissing:false,recent:[{role:"customer",concepts:["battery"]}],recalled:[],activeWorkflows:[]};
  const {createAgentsSdkDialogueProvider}=await import("../src/orchestration/dialogue.js");
  const {registerLocalMemoryModel}=await import("../src/orchestration/conversationMemory.js");
  for(const kind of [undefined,"gemini-fixture","openai","unknown","bookai-local-fixture","registered-local"]){
    const model=fixtureModel({intent:"unknown",confidence:0.8});model.providerKind=kind;
    if(kind==="registered-local")registerLocalMemoryModel(model);
    const provider=createAgentsSdkIntentProvider({model});
    await provider.classify(projectNormalizedTurn(makeTurn("A fictional inquiry")),{memoryContext});
    const serialized=JSON.stringify(model.calls[0].input);
    assert.equal(serialized.includes("battery"),kind==="registered-local",String(kind));
    const dialogueModel=fixtureModel({kind:"clarify",language:"en"});dialogueModel.providerKind=kind;
    if(kind==="registered-local")registerLocalMemoryModel(dialogueModel);
    const dialogue=createAgentsSdkDialogueProvider({model:dialogueModel});
    await dialogue.choose({text:"A fictional inquiry",policyLocale:"en",memoryContext});
    assert.equal(JSON.stringify(dialogueModel.calls[0].input).includes("battery"),kind==="registered-local",String(kind));
  }
});
