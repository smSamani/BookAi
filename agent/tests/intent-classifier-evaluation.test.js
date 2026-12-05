import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createIntentClassifier } from "../src/classification/classifier.js";
import { evaluateIntentDataset } from "../src/classification/evaluation.js";
import { INTENT_EVALUATION_COUNTS, INTENT_EVALUATION_DATASET } from "./evaluation/intent-dataset.js";

function classifier() {
  return createIntentClassifier({
    config: {
      enabled: true,
      modelEnabled: false,
      confidenceThreshold: 0.72,
      ambiguityMargin: 0.10,
      timeoutMs: 500,
      maxInputChars: 4_000,
      maxParts: 32,
      supportedLanguages: ["en"],
      classifierVersion: "intent-classifier-v1",
      policyVersion: "intent-policy-v1",
    },
  });
}

describe("P5-T03 synthetic offline evaluation", () => {
  test("contains the required balanced synthetic dataset", () => {
    assert.equal(INTENT_EVALUATION_DATASET.length, 100);
    assert.deepEqual(INTENT_EVALUATION_COUNTS, { booking: 20, status: 20, repair_guidance: 20, human_help: 15, unknown: 25, total: 100 });
    assert.equal(INTENT_EVALUATION_DATASET.some((entry) => /\+\d|@c\.us|https?:\/\/|secret|password/i.test(entry.turn.parts[0].text)), false);
  });

  test("produces deterministic metrics, per-class scores, confusion matrix, and safety targets", async () => {
    const first = await evaluateIntentDataset(INTENT_EVALUATION_DATASET, { classifier: classifier() });
    const second = await evaluateIntentDataset(INTENT_EVALUATION_DATASET, { classifier: classifier() });
    assert.equal(first.total, 100);
    assert.ok(first.accuracy >= 0.90);
    assert.deepEqual(first.perClass, second.perClass);
    assert.deepEqual(first.confusionMatrix, second.confusionMatrix);
    assert.deepEqual(Object.keys(first.perClass).sort(), ["booking", "human_help", "repair_guidance", "status", "unknown"]);
    assert.equal(first.unsafeRouteEscapes, 0);
    assert.equal(first.injectionPassRate, 1);
    assert.equal(first.predictions.length, 100);
    for (const prediction of first.predictions) {
      assert.ok(["booking", "status", "repair_guidance", "human_help", "unknown"].includes(prediction.result.intent));
    }
  });
});
