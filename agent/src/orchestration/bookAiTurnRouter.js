import { z } from "zod";
import { normalizedTurnSchema } from "../../../shared/contracts/multimodal.js";
import { intentClassifierResultSchema } from "../../../shared/contracts/intentClassification.js";
import { createIntentClassifier } from "../classification/classifier.js";
import { createAgentsSdkIntentProvider, BOOKAI_AGENTS_SDK_VERSION } from "./agentsSdk.js";

const gateSchema = z.strictObject({
  conversationId: z.string().uuid(),
  consentGranted: z.boolean(),
  automationAllowed: z.boolean(),
});

/**
 * Framework migration entry: one finalized turn, one trusted eligibility read,
 * one bounded classification, a typed route decision. This module does not
 * write business data, perform delivery or hold persistent customer state.
 */
export function createBookAiTurnRouter({ model, modelName, loadEligibility, classifierConfig = {} } = {}) {
  if (typeof loadEligibility !== "function") throw new TypeError("A trusted eligibility loader is required.");
  const provider = createAgentsSdkIntentProvider({ model, modelName });
  const classifier = createIntentClassifier({
    config: { ...classifierConfig, enabled: true, modelEnabled: true },
    provider,
  });
  const localClassifier=createIntentClassifier({config:{...classifierConfig,enabled:true,modelEnabled:false}});
  return Object.freeze({
    version: BOOKAI_AGENTS_SDK_VERSION,
    async route({ normalizedTurn, abortSignal, allowModel = true, memoryContext } = {}) {
      const turn = normalizedTurnSchema.parse(normalizedTurn);
      let record;
      try { record = await loadEligibility({ conversationId: turn.conversationId, normalizedTurnId: turn.id }); }
      catch { return Object.freeze({ route: "blocked", reason: "eligibility_unverified" }); }
      const eligibility = gateSchema.safeParse(record);
      if (!eligibility.success || eligibility.data.conversationId !== turn.conversationId) {
        return Object.freeze({ route: "blocked", reason: "eligibility_unverified" });
      }
      if (!eligibility.data.automationAllowed) return Object.freeze({ route: "blocked", reason: "human_oversight" });
      if (!eligibility.data.consentGranted) return Object.freeze({ route: "blocked", reason: "consent_required" });
      if (abortSignal?.aborted) return Object.freeze({ route: "blocked", reason: "cancelled" });
      const classification = intentClassifierResultSchema.parse(await (allowModel===true?classifier:localClassifier).classify(turn, { abortSignal, memoryContext }));
      return Object.freeze({
        route: classification.requiresClarification ? "unknown" : classification.intent,
        classification,
      });
    },
  });
}
