import {
  getAiRuntimeSettings as getJsonAiRuntimeSettings,
  getConfiguredRepairIssues as getJsonConfiguredRepairIssues,
} from "./adminSettingsStore.js";
import { redactErrorMessage } from "../security/redaction.js";

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const OPENAI_RESPONSES_ENDPOINT = "https://api.openai.com/v1/responses";

const issueKeywords = {
  screen: ["screen", "display", "glass", "crack", "touch", "ekran", "cam", "dokunmatik", "kirik", "çatlak"],
  battery: ["battery", "charge dies", "shutdown", "pil", "batarya", "şarjı bitiyor", "sarji bitiyor"],
  charge_port: [
    "charging port",
    "charger",
    "not charging",
    "usb",
    "socket",
    "şarj soketi",
    "sarj soketi",
    "şarj olmuyor",
    "sarj olmuyor",
  ],
  speaker_mic: ["speaker", "microphone", "audio", "call", "hoparlor", "hoparlör", "mikrofon", "ses"],
  camera: ["camera", "lens", "photo", "kamera", "lens", "fotoğraf", "fotograf"],
  back_glass: ["back glass", "housing", "frame", "arka cam", "kasa", "kapak"],
  water_damage: ["water", "liquid", "wet", "su", "sıvı", "sivi", "islak"],
  software: ["software", "update", "boot", "password", "yazilim", "güncelleme", "guncelleme", "açılmıyor", "acilmiyor"],
};

const configuredRepairIssues = () => getJsonConfiguredRepairIssues().filter((issue) => issue.active !== false);
const allowedIssueIds = (issues = configuredRepairIssues()) => issues.map((issue) => issue.id);
const noSpeechPatterns = [
  /\bno speech\b/i,
  /\bsilence\b/i,
  /\bsilent\b/i,
  /\binaudible\b/i,
  /\bcould not hear\b/i,
  /\bno audible\b/i,
  /\bno voice\b/i,
  /\bses yok\b/i,
  /\bkonu[sş]ma yok\b/i,
  /\bsessiz\b/i,
  /\bses algılanmadı\b/i,
];

function summarizeTranscript(transcript) {
  const clean = transcript.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  return sentences.slice(0, 2).join(" ") || clean.slice(0, 240);
}

function detectIssues(text, issues = configuredRepairIssues()) {
  const lower = (text || "").toLowerCase();
  return Object.entries(issueKeywords)
    .filter(([, keywords]) => keywords.some((keyword) => lower.includes(keyword)))
    .map(([issueId]) => issues.find((issue) => issue.id === issueId))
    .filter(Boolean);
}

function mapIssueIds(ids = [], issues = configuredRepairIssues()) {
  const allowedIds = new Set(issues.map((issue) => issue.id));
  return ids
    .filter((id) => allowedIds.has(id))
    .map((id) => issues.find((issue) => issue.id === id))
    .filter(Boolean);
}

function noSpeechResponse(warnings = []) {
  return {
    status: "needs_transcript",
    source: "none",
    transcript: "",
    summary: "",
    detectedIssues: [],
    confidence: 0,
    warnings: warnings.length ? warnings : ["No speech was detected in the recording."],
  };
}

function isNoSpeechResult({ transcript = "", summary = "" } = {}) {
  const cleanTranscript = String(transcript).trim();
  const cleanSummary = String(summary).trim();
  const combined = `${cleanTranscript} ${cleanSummary}`.trim();
  if (!combined) return true;
  return noSpeechPatterns.some((pattern) => pattern.test(combined));
}

export function isGeminiConfigured() {
  const settings = getJsonAiRuntimeSettings();
  return settings.provider === "gemini" && Boolean(settings.apiKey);
}

export function activeVoiceProvider() {
  const settings = getJsonAiRuntimeSettings();
  return settings.apiKey ? `${settings.provider}:${settings.model}` : `${settings.provider}:missing-key`;
}

/**
 * Send an audio note (or transcript) to Gemini and ask it to LISTEN and produce
 * a concise, technician-ready repair description in English + likely issue ids.
 * Gemini is multimodal, so audio is understood directly — no separate STT step.
 */
async function summarizeWithGemini({ audioBase64, mimeType, transcript, language, runtimeSettings, configuredIssues }) {
  const { apiKey, model } = runtimeSettings;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");

  // The summary language follows the site's active locale, not the customer's
  // spoken/typed language — a Turkish-UI user should see the technician note
  // in Turkish even if the original description was typed in English, and
  // vice versa.
  const summaryLanguageInstruction =
    language === "tr"
      ? "Write a clear, concise repair-issue description in TURKISH (Türkçe) that a repair technician can act on."
      : "Write a clear, concise repair-issue description in ENGLISH that a repair technician can act on.";

  const instruction = [
    "You are the intake assistant for a phone repair shop.",
    "A customer describes what is wrong with their device by voice (usually Turkish or English).",
    "Listen carefully.",
    summaryLanguageInstruction,
    "Be specific and factual: mention the device symptom(s) only. Do not invent details, prices, or a device model that was not mentioned.",
    "Keep the summary to 1-2 short sentences.",
    `Also list which of these repair categories apply (ids only): ${allowedIssueIds(configuredIssues).join(", ")}.`,
    'Respond ONLY with JSON of the shape: {"summary": string, "issueIds": string[], "transcript": string}.',
    "transcript = a faithful transcription of what the customer said, in the original language.",
  ].join(" ");

  const parts = [{ text: instruction }];
  if (audioBase64) {
    parts.push({ inline_data: { mime_type: mimeType || "audio/webm", data: audioBase64 } });
  } else if (transcript) {
    parts.push({ text: `Customer transcript (${language || "auto"}): ${transcript}` });
  }

  const response = await fetch(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 512 },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gemini request failed: ${response.status} ${body}`);
  }

  const data = await response.json();
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text)
    .filter(Boolean)
    .join("")
    .trim();

  if (!text) throw new Error("Gemini returned an empty response.");

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Model occasionally wraps JSON in prose — extract the first {...} block.
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Gemini response was not valid JSON.");
    parsed = JSON.parse(match[0]);
  }

  return {
    summary: String(parsed.summary || "").trim(),
    issueIds: Array.isArray(parsed.issueIds) ? parsed.issueIds : [],
    transcript: String(parsed.transcript || "").trim(),
  };
}

async function summarizeWithOpenAI({ transcript, language, runtimeSettings, configuredIssues }) {
  const { apiKey, model } = runtimeSettings;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");
  if (!transcript?.trim()) throw new Error("OpenAI mode requires a transcript for this intake flow.");

  const summaryLanguageInstruction =
    language === "tr"
      ? "Write a clear, concise repair-issue description in TURKISH (Türkçe) that a repair technician can act on."
      : "Write a clear, concise repair-issue description in ENGLISH that a repair technician can act on.";

  const instruction = [
    "You are the intake assistant for a phone repair shop.",
    "A customer describes what is wrong with their device.",
    summaryLanguageInstruction,
    "Keep the summary to 1-2 short sentences.",
    `Also list which of these repair categories apply (ids only): ${allowedIssueIds(configuredIssues).join(", ")}.`,
    'Respond ONLY with JSON of the shape: {"summary": string, "issueIds": string[], "transcript": string}.',
  ].join(" ");

  const response = await fetch(OPENAI_RESPONSES_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input: `${instruction}\n\nCustomer transcript (${language || "auto"}): ${transcript}`,
      text: { format: { type: "json_object" } },
      temperature: 0.2,
      max_output_tokens: 512,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI request failed: ${response.status} ${body}`);
  }

  const data = await response.json();
  const text =
    data.output_text ||
    (data.output || [])
      .flatMap((item) => item.content || [])
      .map((part) => part.text)
      .filter(Boolean)
      .join("")
      .trim();

  if (!text) throw new Error("OpenAI returned an empty response.");
  return JSON.parse(text);
}

async function summarizeVoiceInputWithSettings(
  { transcript, audioBase64, mimeType, language } = {},
  { settings } = {},
) {
  const warnings = [];
  const runtime = settings ? await settings.getAiRuntimeSettings() : getJsonAiRuntimeSettings();
  const configuredIssues = settings
    ? await settings.getConfiguredRepairIssues()
    : configuredRepairIssues();

  // Primary path: an audio note understood directly by Gemini.
  if (audioBase64) {
    if (runtime.provider !== "gemini") {
      warnings.push("Audio understanding is currently handled by Gemini. OpenAI mode will use the transcript fallback.");
    } else if (!runtime.apiKey) {
      return {
        status: "needs_transcript",
        source: "none",
        transcript: "",
        summary: "",
        detectedIssues: [],
        confidence: 0,
        warnings: ["Audio received but GEMINI_API_KEY is not configured on the server."],
      };
    }
    try {
      const g = await summarizeWithGemini({ audioBase64, mimeType, language, runtimeSettings: runtime, configuredIssues });
      if (isNoSpeechResult(g)) {
        return noSpeechResponse(["No speech was detected in the recording."]);
      }
      const detectedIssues = g.issueIds.length
        ? mapIssueIds(g.issueIds, configuredIssues)
        : detectIssues(g.transcript || g.summary, configuredIssues);
      return {
        status: "summarized",
        source: "gemini_audio",
        transcript: g.transcript,
        summary: g.summary || summarizeTranscript(g.transcript),
        detectedIssues,
        confidence: g.summary ? 0.85 : 0.6,
        warnings,
      };
    } catch (error) {
      warnings.push(redactErrorMessage(error));
      // Fall through to transcript handling if any was provided.
    }
  }

  const finalTranscript = transcript?.trim();
  if (finalTranscript) {
    if (runtime.provider === "gemini" && runtime.apiKey) {
      try {
        const g = await summarizeWithGemini({ transcript: finalTranscript, language, runtimeSettings: runtime, configuredIssues });
        if (isNoSpeechResult(g)) {
          return noSpeechResponse(["No speech was detected in the recording."]);
        }
        const detectedIssues = g.issueIds.length
          ? mapIssueIds(g.issueIds, configuredIssues)
          : detectIssues(g.transcript || g.summary, configuredIssues);
        return {
          status: "summarized",
          source: "gemini_transcript",
          transcript: String(g.transcript || finalTranscript).trim(),
          summary: String(g.summary || summarizeTranscript(finalTranscript)).trim(),
          detectedIssues,
          confidence: g.summary ? 0.85 : 0.6,
          warnings,
        };
      } catch (error) {
        warnings.push(redactErrorMessage(error));
        // Fall through to the deterministic fallback below.
      }
    } else if (runtime.provider === "openai" && runtime.apiKey) {
      try {
        const o = await summarizeWithOpenAI({ transcript: finalTranscript, language, runtimeSettings: runtime, configuredIssues });
        const detectedIssues = o.issueIds?.length
          ? mapIssueIds(o.issueIds, configuredIssues)
          : detectIssues(o.transcript || o.summary, configuredIssues);
        return {
          status: "summarized",
          source: "openai_transcript",
          transcript: String(o.transcript || finalTranscript).trim(),
          summary: String(o.summary || summarizeTranscript(finalTranscript)).trim(),
          detectedIssues,
          confidence: o.summary ? 0.85 : 0.6,
          warnings,
        };
      } catch (error) {
        warnings.push(redactErrorMessage(error));
      }
    }

    // Deterministic fallback used by tests and whenever provider calls fail.
    const detectedIssues = detectIssues(finalTranscript, configuredIssues);
    return {
      status: "summarized",
      source: "local_transcript",
      transcript: finalTranscript,
      summary: summarizeTranscript(finalTranscript),
      detectedIssues,
      confidence: detectedIssues.length > 0 ? 0.76 : 0.48,
      warnings,
    };
  }

  return {
    status: "needs_transcript",
    source: "none",
    transcript: "",
    summary: "",
    detectedIssues: [],
    confidence: 0,
    warnings: warnings.length ? warnings : ["Provide an audio note or transcript."],
  };
}

export async function summarizeVoiceInput(input = {}) {
  return summarizeVoiceInputWithSettings(input);
}

export function createVoiceService({ settings } = {}) {
  return Object.freeze({
    summarizeVoiceInput: (input = {}) => summarizeVoiceInputWithSettings(input, { settings }),
    async isGeminiConfigured() {
      const runtime = settings ? await settings.getAiRuntimeSettings() : getJsonAiRuntimeSettings();
      return runtime.provider === "gemini" && Boolean(runtime.apiKey);
    },
    async activeVoiceProvider() {
      if (settings) return settings.activeVoiceProvider();
      return activeVoiceProvider();
    },
  });
}
