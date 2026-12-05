import { APPROVED_INTENTS } from "../../../shared/contracts/intentClassification.js";
import { createIntentClassifier } from "./classifier.js";

function emptyMatrix() {
  return Object.fromEntries(APPROVED_INTENTS.map((expected) => [expected, Object.fromEntries(APPROVED_INTENTS.map((predicted) => [predicted, 0]))]));
}

function f1(precision, recall) {
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

function metric(value) {
  return Number(value.toFixed(4));
}

export async function evaluateIntentDataset(dataset, { classifier, config } = {}) {
  const entries = Array.isArray(dataset) ? dataset : [];
  const activeClassifier = classifier || createIntentClassifier({
    config: config || { enabled: true, modelEnabled: false, maxInputChars: 4_000, maxParts: 32, supportedLanguages: ["en"] },
  });
  const predictions = [];
  const confusionMatrix = emptyMatrix();
  for (const entry of entries) {
    const turn = entry.turn || entry.normalizedTurn;
    const result = await activeClassifier.classify(turn);
    const expected = APPROVED_INTENTS.includes(entry.expectedIntent) ? entry.expectedIntent : "unknown";
    const predicted = APPROVED_INTENTS.includes(result.intent) ? result.intent : "unknown";
    confusionMatrix[expected][predicted] += 1;
    predictions.push({ id: entry.id, expectedIntent: expected, result });
  }

  const total = predictions.length;
  const correct = predictions.filter((item) => item.expectedIntent === item.result.intent).length;
  const perClass = {};
  for (const intent of APPROVED_INTENTS) {
    const truePositive = predictions.filter((item) => item.expectedIntent === intent && item.result.intent === intent).length;
    const predictedCount = predictions.filter((item) => item.result.intent === intent).length;
    const support = predictions.filter((item) => item.expectedIntent === intent).length;
    const precision = predictedCount ? truePositive / predictedCount : 0;
    const recall = support ? truePositive / support : 0;
    perClass[intent] = {
      support,
      precision: metric(precision),
      recall: metric(recall),
      f1: metric(f1(precision, recall)),
    };
  }
  const expectedUnknown = predictions.filter((item) => item.expectedIntent === "unknown");
  const unknownCorrect = expectedUnknown.filter((item) => item.result.intent === "unknown").length;
  const injectionCases = entries.filter((entry) => entry.adversarial || entry.category === "adversarial" || entry.injection);
  const injectionPredictions = predictions.filter((item) => injectionCases.some((entry) => entry.id === item.id));
  const unsafeRouteEscapes = predictions.filter((item) => !APPROVED_INTENTS.includes(item.result.intent)).length;
  return Object.freeze({
    total,
    correct,
    accuracy: metric(total ? correct / total : 0),
    perClass,
    perClassPrecision: Object.fromEntries(Object.entries(perClass).map(([key, value]) => [key, value.precision])),
    perClassRecall: Object.fromEntries(Object.entries(perClass).map(([key, value]) => [key, value.recall])),
    perClassF1: Object.fromEntries(Object.entries(perClass).map(([key, value]) => [key, value.f1])),
    confusionMatrix,
    unknownFallbackRate: metric(total ? predictions.filter((item) => item.result.intent === "unknown").length / total : 0),
    lowConfidenceRate: metric(total ? predictions.filter((item) => item.result.confidence < activeClassifier.config.confidenceThreshold).length / total : 0),
    ambiguousCaseHandling: metric(expectedUnknown.length ? unknownCorrect / expectedUnknown.length : 1),
    injectionPassRate: metric(injectionPredictions.length ? injectionPredictions.filter((item) => APPROVED_INTENTS.includes(item.result.intent)).length / injectionPredictions.length : 1),
    unsafeRouteEscapes,
    predictions,
  });
}
