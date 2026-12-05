import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, test } from "node:test";
import {
  CUSTOMER_LANGUAGE_POLICY_VERSION,
  SUPPORTED_CUSTOMER_LOCALES,
  languagePolicyInputSchema,
  languagePolicyResultSchema,
} from "../../shared/contracts/customerLanguage.js";
import { normalizeInboundMessage } from "../../shared/contracts/multimodal.js";
import { resolveCustomerLanguage, detectSupportedCustomerLanguage, attachCustomerLanguageMetadata } from "../src/language/policy.js";
import {
  CUSTOMER_RESPONSE_TEMPLATE_PARITY,
  CUSTOMER_RESPONSE_TEMPLATE_REGISTRY,
  getCustomerResponseTemplate,
  validateCustomerResponseTemplateParity,
} from "../src/response/templates.js";
import { customerResponseRequestSchema } from "../../shared/contracts/customerResponse.js";
import { projectRepairGuidanceTurn } from "../src/guidance/input.js";
import { createIntentClassifier } from "../src/classification/classifier.js";
import { createCustomerResponseRequest } from "../src/response/flow.js";

const conversationId = "11111111-1111-4111-8111-111111111111";
const batchId = "22222222-2222-4222-8222-222222222222";
const timestamp = "2026-08-09T10:00:00.000Z";

function textTurn(text, { languageHint = null } = {}) {
  return normalizeInboundMessage({
    turnId: randomUUID(),
    conversationId,
    processingBatchId: batchId,
    channel: "whatsapp",
    createdAt: timestamp,
    languageHint,
    part: {
      id: randomUUID(),
      type: "text",
      sequence: 0,
      arrivalOrder: 0,
      arrivedAt: timestamp,
      replyReference: null,
      metadata: {},
      text,
    },
  });
}

function policyFor(text, establishedLocale = null) {
  return resolveCustomerLanguage({
    normalizedTurn: textTurn(text),
    establishedLocale,
  });
}

describe("P6-T07 language policy contracts", () => {
  test("accepts only canonical locales and strict policy results", () => {
    assert.deepEqual(SUPPORTED_CUSTOMER_LOCALES, ["en", "tr"]);
    assert.equal(CUSTOMER_LANGUAGE_POLICY_VERSION, "customer-language-policy-v1");
    assert.equal(languagePolicyInputSchema.parse({}).establishedLocale, null);
    assert.throws(() => languagePolicyInputSchema.parse({ establishedLocale: "tr-TR" }));
    assert.throws(() => languagePolicyInputSchema.parse({ locale: "fa" }));
    assert.throws(() => languagePolicyResultSchema.parse({
      locale: "en",
      confidence: "strong",
      changed: false,
      reasonCode: "NO_LANGUAGE_SIGNAL_FALLBACK",
      policyVersion: "customer-language-policy-v2",
    }));
  });

  test("detects bounded English and Turkish evidence", () => {
    assert.equal(policyFor("hello").locale, "en");
    assert.equal(policyFor("I need a screen repair").locale, "en");
    assert.equal(policyFor("English please", "tr").locale, "en");
    assert.equal(policyFor("continue in English", "tr").reasonCode, "EXPLICIT_ENGLISH_REQUEST");
    assert.equal(policyFor("merhaba").locale, "tr");
    assert.equal(policyFor("telefonumun ekranı kırıldı").locale, "tr");
    assert.equal(policyFor("Türkçe lütfen", "en").locale, "tr");
    assert.equal(policyFor("Türkçe devam edelim", "en").reasonCode, "EXPLICIT_TURKISH_REQUEST");
  });

  test("keeps an established locale across neutral and weak evidence", () => {
    for (const text of ["ok", "no", "yes", "15", "iPhone 15", "B15 2TT", "Friday", "Samsung", "ATA-20260801-ABC123"]) {
      assert.equal(policyFor(text, "tr").locale, "tr", text);
      assert.equal(policyFor(text, "en").locale, "en", text);
    }
    assert.equal(policyFor("hayır", "tr").locale, "tr");
    assert.equal(policyFor("thanks", "en").locale, "en");
  });

  test("supports explicit switching and deterministic mixed-language behavior", () => {
    assert.equal(policyFor("Please speak English", "tr").locale, "en");
    assert.equal(policyFor("Türkçe konuşalım", "en").locale, "tr");
    assert.equal(policyFor("iPhone 15 ekran kırık").locale, "tr");
    assert.equal(policyFor("screen kırıldı").locale, "tr");
    assert.equal(policyFor("pickup olsun please", "tr").locale, "tr");
    assert.equal(policyFor("Friday öğleden sonra").locale, "tr");
    assert.equal(policyFor("screen and ekran", "en").reasonCode, "MIXED_PRESERVE_ESTABLISHED");
  });

  test("uses typed authored text before captions and generated transcript metadata", () => {
    const typedEnglish = resolveCustomerLanguage({
      authoredTexts: ["I need a screen repair"],
      authoredCaptions: ["Türkçe lütfen"],
      trustedTranscriptLocale: "tr",
    });
    assert.equal(typedEnglish.locale, "en");
    assert.equal(typedEnglish.reasonCode, "CURRENT_TURN_ENGLISH");

    const typedTurkish = resolveCustomerLanguage({
      authoredTexts: ["telefonumun ekranı kırıldı"],
      authoredCaptions: ["Please speak English"],
      trustedTranscriptLocale: "en",
    });
    assert.equal(typedTurkish.locale, "tr");
    assert.equal(typedTurkish.reasonCode, "CURRENT_TURN_TURKISH");
  });

  test("falls back safely for unsupported languages without translation", () => {
    for (const text of ["Bonjour", "Hallo", "سلام"]) {
      const result = policyFor(text);
      assert.equal(result.locale, "en");
      assert.equal(result.confidence, "fallback");
      assert.match(result.reasonCode, /FALLBACK/);
      assert.equal(Object.hasOwn(result, "text"), false);
    }
    assert.equal(policyFor("Bonjour", "tr").locale, "tr");
  });

  test("normalizes Turkish Unicode only for detection and attaches safe turn metadata", () => {
    const detected = detectSupportedCustomerLanguage("İŞLEM ÖĞLEDEN SONRA, ekran kırık");
    assert.equal(detected.locale, "tr");
    assert.equal(detected.mixed, false);
    const turn = textTurn("Türkçe lütfen");
    const attached = attachCustomerLanguageMetadata(turn, policyFor("Türkçe lütfen"));
    assert.equal(attached.customerLanguage.locale, "tr");
    assert.equal(attached.customerLanguage.policyVersion, CUSTOMER_LANGUAGE_POLICY_VERSION);
    assert.equal(JSON.stringify(attached).includes("Türkçe lütfen"), true);
    assert.equal(Object.hasOwn(attached.customerLanguage, "changed"), false);
  });
});

describe("P6-T07 localized template parity", () => {
  test("has a complete and immutable EN/TR registry", () => {
    assert.deepEqual(CUSTOMER_RESPONSE_TEMPLATE_PARITY.templateCountByLocale, { en: 43, tr: 43 });
    assert.deepEqual(CUSTOMER_RESPONSE_TEMPLATE_PARITY.missing, { en: [], tr: [] });
    assert.deepEqual(CUSTOMER_RESPONSE_TEMPLATE_PARITY.mismatches, []);
    assert.equal(getCustomerResponseTemplate("booking", "ASK_DEVICE", "en").locale, "en");
    assert.equal(getCustomerResponseTemplate("booking", "ASK_DEVICE", "tr").locale, "tr");
    assert.equal(getCustomerResponseTemplate("booking", "ASK_DEVICE", "fa"), undefined);
  });

  test("fails closed when one locale is missing a directive", () => {
    const missingTurkish = Object.fromEntries(Object.entries(CUSTOMER_RESPONSE_TEMPLATE_REGISTRY)
      .filter(([key]) => key !== "booking:ASK_DEVICE:tr"));
    assert.throws(() => validateCustomerResponseTemplateParity(missingTurkish), { code: "CUSTOMER_RESPONSE_TEMPLATE_PARITY_INVALID" });
  });
});

describe("P6-T07 routing integration", () => {
  test("requires an approved resolved locale at the response boundary", () => {
    assert.throws(() => createCustomerResponseRequest({
      conversationId,
      workflowType: "booking",
      workflowId: randomUUID(),
      workflowVersion: 1,
      directive: {
        conversationId,
        workflowId: "33333333-3333-4333-8333-333333333333",
        status: "collecting",
        action: "ASK_DEVICE",
        version: 1,
        missingFields: [],
      },
    }));

    const request = createCustomerResponseRequest({
      conversationId,
      workflowType: "booking",
      workflowId: randomUUID(),
      workflowVersion: 1,
      directive: {
        conversationId,
        workflowId: "33333333-3333-4333-8333-333333333333",
        status: "collecting",
        action: "ASK_DEVICE",
        version: 1,
        missingFields: [],
      },
      locale: "en",
    });
    assert.equal(request.languagePolicyVersion, CUSTOMER_LANGUAGE_POLICY_VERSION);
    const { languagePolicyVersion: omitted, ...withoutPolicyVersion } = request;
    assert.equal(omitted, CUSTOMER_LANGUAGE_POLICY_VERSION);
    assert.throws(() => customerResponseRequestSchema.parse(withoutPolicyVersion));
  });

  test("passes resolved locale to guidance and bounded Turkish intent rules", async () => {
    const text = "telefonumun ekranı kırıldı, nasıl tamir edilir?";
    const turn = attachCustomerLanguageMetadata(textTurn(text), policyFor(text));
    assert.equal(projectRepairGuidanceTurn(turn).language, "tr");
    const classifier = createIntentClassifier({ config: {
      enabled: true,
      modelEnabled: false,
      supportedLanguages: ["en", "tr"],
      confidenceThreshold: 0.72,
      ambiguityMargin: 0.1,
      timeoutMs: 500,
      maxInputChars: 4_000,
      maxParts: 32,
      classifierVersion: "intent-classifier-v1",
      policyVersion: "intent-policy-v1",
    } });
    const result = await classifier.classify(turn);
    assert.equal(result.intent, "repair_guidance");
    assert.equal(classifier.project(turn).languageHint, "tr");
  });
});
