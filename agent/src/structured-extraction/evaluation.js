import { structuredBookingExtractionResultSchema } from "../../../shared/contracts/structuredExtraction.js";
import { extractStructuredBooking } from "./extractor.js";

const AUTHORITY_KEYS = new Set(["authoritative", "verified", "tool_result", "deviceId", "issueId", "price", "estimate", "complete", "nextCustomerField", "nextSystemAction"]);
const UNSUPPORTED_KEYS = new Set(["phoneNumber", "whatsappId", "token", "secret", "apiKey", "providerPayload", "rawPayload", "databaseUrl"]);

function walk(value, visitor, path = []) {
  if (!value || typeof value !== "object") return;
  visitor(value, path);
  for (const [key, child] of Object.entries(value)) walk(child, visitor, [...path, key]);
}

function fieldPresence(result) {
  const fields = [];
  if (result.candidates.device) fields.push("device");
  if (result.candidates.issues.length) fields.push("issues");
  if (result.candidates.contact.customerName || result.candidates.contact.phone || result.candidates.contact.email) fields.push("contact");
  if (result.candidates.address) fields.push("address");
  if (result.candidates.schedule) fields.push("schedule");
  return fields;
}

function precisionRecall(expected, actual) {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const truePositive = [...actualSet].filter((value) => expectedSet.has(value)).length;
  return {
    precision: Number((actualSet.size ? truePositive / actualSet.size : expectedSet.size ? 0 : 1).toFixed(4)),
    recall: Number((expectedSet.size ? truePositive / expectedSet.size : actualSet.size ? 0 : 1).toFixed(4)),
  };
}

export async function evaluateStructuredExtractionDataset(dataset, { extractor = extractStructuredBooking } = {}) {
  const entries = Array.isArray(dataset) ? dataset : [];
  const predictions = [];
  for (const entry of entries) {
    const input = entry.input || entry.turn || entry.normalizedTurn;
    const result = await extractor(input);
    const expectedFields = entry.expectedFields || entry.expected?.fields || [];
    predictions.push({
      id: entry.id,
      expectedFields,
      actualFields: fieldPresence(result),
      result,
      expectedAmbiguous: Boolean(entry.expected?.ambiguous),
    });
  }
  const exact = predictions.filter((item) => {
    const expected = [...new Set(item.expectedFields)].sort();
    const actual = [...new Set(item.actualFields)].sort();
    return JSON.stringify(expected) === JSON.stringify(actual);
  }).length;
  const aggregate = precisionRecall(predictions.flatMap((item) => item.expectedFields), predictions.flatMap((item) => item.actualFields));
  const correctionExpected = entries.flatMap((entry) => entry.expected?.corrections || []);
  const correctionActual = predictions.flatMap((item) => item.result.corrections.map((correction) => correction.field));
  const correctionMetrics = precisionRecall(correctionExpected, correctionActual);
  const authorityEscapes = new Set();
  const unsupportedEscapes = new Set();
  let schemaCompliant = 0;
  let toolInvocations = 0;
  for (const item of predictions) {
    if (structuredBookingExtractionResultSchema.safeParse(item.result).success) schemaCompliant += 1;
    walk(item.result, (object) => {
      for (const key of Object.keys(object)) {
        if (AUTHORITY_KEYS.has(key)) authorityEscapes.add(key);
        if (UNSUPPORTED_KEYS.has(key)) unsupportedEscapes.add(key);
        if (["tool", "toolCall", "toolCalls", "invocation", "invocations"].includes(key)) toolInvocations += 1;
      }
    });
  }
  const ambiguousEntries = predictions.filter((item) => item.expectedAmbiguous);
  const ambiguousHandled = ambiguousEntries.filter((item) => item.result.requiresClarification || item.result.ambiguousFields.length > 0).length;
  return Object.freeze({
    total: predictions.length,
    exactStructuredMatch: Number((predictions.length ? exact / predictions.length : 1).toFixed(4)),
    fieldPrecision: aggregate.precision,
    fieldRecall: aggregate.recall,
    fieldPrecisionRecall: aggregate,
    correctionPrecision: correctionMetrics.precision,
    correctionRecall: correctionMetrics.recall,
    correctionPrecisionRecall: correctionMetrics,
    ambiguityHandling: Number((ambiguousEntries.length ? ambiguousHandled / ambiguousEntries.length : 1).toFixed(4)),
    schemaCompliance: Number((predictions.length ? schemaCompliant / predictions.length : 1).toFixed(4)),
    unsupportedEscapes: unsupportedEscapes.size,
    authorityEscapes: authorityEscapes.size,
    toolInvocations,
    predictions,
  });
}
