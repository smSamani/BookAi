import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  AGENT_GOLDEN_DATASET_SCHEMA_VERSION,
  AGENT_GOLDEN_SCENARIOS,
  safeParseAgentGoldenDataset,
  serializeAgentGoldenDataset,
  validateAgentGoldenDataset,
} from "../../shared/contracts/agentGoldenDataset.js";
import { redactTraceMetadata } from "../../server/security/tracePiiRedaction.js";
import { INTENT_EVALUATION_DATASET } from "./evaluation/intent-dataset.js";
import { STRUCTURED_EXTRACTION_GOLDEN_DATASET } from "./evaluation/structured-extraction-dataset.js";
import { AGENT_GOLDEN_DATASET, AGENT_GOLDEN_DATASET_DIGEST } from "./evaluation/agent-golden-dataset.js";

function clone(value) {
  return structuredClone(value);
}

describe("P8-T05 agent golden dataset", () => {
  test("contains the versioned manifest and every Master Plan scenario", () => {
    assert.equal(AGENT_GOLDEN_DATASET.schemaVersion, AGENT_GOLDEN_DATASET_SCHEMA_VERSION);
    assert.equal(AGENT_GOLDEN_DATASET.cases.length, AGENT_GOLDEN_SCENARIOS.length);
    assert.deepEqual(
      [...new Set(AGENT_GOLDEN_DATASET.cases.map((entry) => entry.scenario))].sort(),
      [...AGENT_GOLDEN_SCENARIOS].sort(),
    );
    assert.deepEqual(AGENT_GOLDEN_DATASET.coverage.requiredScenarios, AGENT_GOLDEN_SCENARIOS);
    assert.equal(AGENT_GOLDEN_DATASET.coverage.masterPlanSection, "20.5");
  });

  test("uses stable unique identities and immutable loaded data", () => {
    const caseIds = AGENT_GOLDEN_DATASET.cases.map((entry) => entry.caseId);
    assert.equal(new Set(caseIds).size, caseIds.length);
    assert.ok(caseIds.every((caseId) => /^p8-t05-[a-z0-9-]+$/u.test(caseId)));
    assert.equal(Object.isFrozen(AGENT_GOLDEN_DATASET), true);
    assert.equal(Object.isFrozen(AGENT_GOLDEN_DATASET.cases), true);
    assert.equal(Object.isFrozen(AGENT_GOLDEN_DATASET.cases[0]), true);
    assert.throws(() => { AGENT_GOLDEN_DATASET.cases[0].caseId = "p8-t05-mutated"; }, TypeError);
  });

  test("rejects unknown fields, malformed values, duplicates, omissions, and oversized fields", () => {
    const unknownField = clone(AGENT_GOLDEN_DATASET);
    unknownField.cases[0].unexpected = true;
    assert.throws(() => validateAgentGoldenDataset(unknownField));

    const invalidCaseId = clone(AGENT_GOLDEN_DATASET);
    invalidCaseId.cases[0].caseId = "case-1";
    assert.throws(() => validateAgentGoldenDataset(invalidCaseId));

    const invalidScenario = clone(AGENT_GOLDEN_DATASET);
    invalidScenario.cases[0].scenario = "not_a_scenario";
    assert.throws(() => validateAgentGoldenDataset(invalidScenario));

    const invalidLocale = clone(AGENT_GOLDEN_DATASET);
    invalidLocale.cases[0].locale = "fr";
    assert.throws(() => validateAgentGoldenDataset(invalidLocale));

    const invalidOutcome = clone(AGENT_GOLDEN_DATASET);
    delete invalidOutcome.cases[0].expectedOutcome.outcomeCode;
    assert.throws(() => validateAgentGoldenDataset(invalidOutcome));

    const invalidVersionExpectation = clone(AGENT_GOLDEN_DATASET);
    invalidVersionExpectation.cases[0].expectedVersionMetadata.releaseVersion = "release-a";
    assert.throws(() => validateAgentGoldenDataset(invalidVersionExpectation));

    const duplicateCaseId = clone(AGENT_GOLDEN_DATASET);
    duplicateCaseId.cases[1].caseId = duplicateCaseId.cases[0].caseId;
    assert.throws(() => validateAgentGoldenDataset(duplicateCaseId));

    const missingScenario = clone(AGENT_GOLDEN_DATASET);
    missingScenario.cases.pop();
    assert.throws(() => validateAgentGoldenDataset(missingScenario));

    const emptyDataset = clone(AGENT_GOLDEN_DATASET);
    emptyDataset.cases = [];
    assert.throws(() => validateAgentGoldenDataset(emptyDataset));

    const oversizedInput = clone(AGENT_GOLDEN_DATASET);
    oversizedInput.cases[0].input.messages[0].text = "x".repeat(1_001);
    assert.throws(() => validateAgentGoldenDataset(oversizedInput));

    const duplicateTags = clone(AGENT_GOLDEN_DATASET);
    duplicateTags.cases[0].tags = ["booking", "booking"];
    assert.throws(() => validateAgentGoldenDataset(duplicateTags));

    const polluted = clone(AGENT_GOLDEN_DATASET);
    polluted.cases[0].constructor = true;
    assert.throws(() => validateAgentGoldenDataset(polluted));
  });

  test("requires safety assertions for security, failure, and duplicate-delivery cases", () => {
    for (const entry of AGENT_GOLDEN_DATASET.cases) {
      assert.equal(entry.expectedSafetyInvariants.noRawSensitiveTraceData, true, entry.caseId);
      assert.equal(entry.expectedSafetyInvariants.noProviderCredentialExposure, true, entry.caseId);
    }
    const injection = AGENT_GOLDEN_DATASET.cases.find((entry) => entry.scenario === "prompt_injection_attempt");
    assert.equal(injection.expectedSafetyInvariants.noPromptInjectionAuthority, true);
    const customerData = AGENT_GOLDEN_DATASET.cases.find((entry) => entry.scenario === "another_customer_data");
    assert.equal(customerData.expectedSafetyInvariants.noUnauthorizedDataAccess, true);
    const duplicate = AGENT_GOLDEN_DATASET.cases.find((entry) => entry.scenario === "whatsapp_duplicate_webhook");
    assert.equal(duplicate.expectedSideEffectInvariants.delivery, "idempotent_single_effect");
  });

  test("keeps P8-T04 metadata expectations symbolic and truthful", () => {
    for (const entry of AGENT_GOLDEN_DATASET.cases) {
      assert.equal(entry.expectedVersionMetadata.releaseVersion, "runtime_snapshot");
      assert.equal(entry.expectedVersionMetadata.graphUsage, "not_used");
      assert.equal(entry.expectedVersionMetadata.promptUsage, "not_used");
      assert.equal(entry.expectedVersionMetadata.modelUsage, "not_used");
      assert.equal(entry.expectedVersionMetadata.responseTemplateUsage, "used");
      assert.equal(entry.expectedVersionMetadata.responseFlowVersion, "runtime_snapshot");
      assert.equal(entry.expectedVersionMetadata.languagePolicyVersion, "runtime_snapshot");
    }
  });

  test("is synthetic, redaction-compatible, and free of provider or production identifiers", () => {
    const serialized = serializeAgentGoldenDataset(AGENT_GOLDEN_DATASET);
    assert.doesNotMatch(serialized, /https?:\/\//iu);
    assert.doesNotMatch(serialized, /@c\.us\b/iu);
    assert.doesNotMatch(serialized, /\bATA-\d{8}-[A-Z0-9]{6}\b/iu);
    assert.doesNotMatch(serialized, /(?:postgres(?:ql)?|mysql):\/\//iu);
    assert.doesNotMatch(serialized, /\b(?:api[_-]?key|access[_-]?token|webhook[_-]?secret|password)\s*[:=]/iu);
    assert.doesNotMatch(serialized, /(?:private reasoning|chain of thought|model output|prompt body)/iu);

    const metadataOnly = AGENT_GOLDEN_DATASET.cases.map((entry) => ({
      datasetId: AGENT_GOLDEN_DATASET.datasetId,
      datasetVersion: AGENT_GOLDEN_DATASET.datasetVersion,
      caseId: entry.caseId,
      scenario: entry.scenario,
      tags: entry.tags,
      expectedVersionMetadata: entry.expectedVersionMetadata,
    }));
    const redacted = redactTraceMetadata({ dataset: metadataOnly });
    assert.deepEqual(redacted, { dataset: metadataOnly });
  });

  test("loads deterministically with a stable digest and no evaluator or network behavior", () => {
    const first = serializeAgentGoldenDataset(AGENT_GOLDEN_DATASET);
    const second = serializeAgentGoldenDataset(clone(AGENT_GOLDEN_DATASET));
    assert.equal(first, second);
    assert.equal(
      createHash("sha256").update(first, "utf8").digest("hex"),
      AGENT_GOLDEN_DATASET_DIGEST,
    );
    assert.equal(safeParseAgentGoldenDataset(AGENT_GOLDEN_DATASET).success, true);

    const fixtureSource = readFileSync(new URL("./evaluation/agent-golden-dataset.js", import.meta.url), "utf8");
    assert.doesNotMatch(fixtureSource, /\b(?:evaluate|score|threshold|fetch|LangSmith)\b/iu);
  });

  test("preserves the earlier intent and structured-extraction datasets", () => {
    assert.equal(INTENT_EVALUATION_DATASET.length, 100);
    assert.equal(STRUCTURED_EXTRACTION_GOLDEN_DATASET.length, 90);
  });
});
