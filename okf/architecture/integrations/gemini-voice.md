---
type: Integration
title: Voice Intake (Gemini / OpenAI)
description: Converts a customer's spoken issue description (audio or transcript) into an English repair summary plus detected issue ids.
resource: ../../../server/services/voiceService.js
tags: [architecture, integration, ai, voice]
status: stable
generated:
  by: openai-codex/gpt-5
  at: 2026-08-02T23:33:54Z
sources:
  - id: voice-service
    resource: ../../../server/services/voiceService.js
    title: Gemini/OpenAI/local-fallback voice summarization
  - id: api-contracts
    resource: ../../../docs/API_CONTRACTS.md
    title: POST /api/voice/summarize contract
  - id: secret-config
    resource: ../../../server/config/secrets.js
    title: Central provider-secret injection and validation
  - id: redaction
    resource: ../../../server/security/redaction.js
    title: Provider error and diagnostic redaction
  - id: secret-docs
    resource: ../../../server/security/SECRETS.md
    title: Provider-secret classification and operational boundary
  - id: step1
    resource: ../../../src/components/Step1DeviceIssue.tsx
    title: Frontend voice recorder (MediaRecorder → audio/webm)
---

## What it does

Step 1 of the booking wizard lets a customer describe their issue by voice instead of typing. The browser
records audio (`MediaRecorder`, `audio/webm`) and POSTs it (base64) to `POST /api/voice/summarize`, which
returns a concise English repair description plus auto-selected issue ids.

## Provider chain (`voiceService.js`)

1. **Primary — Gemini (multimodal audio).** If `audioBase64` is present and the configured provider is
   `gemini` with a key available, `summarizeWithGemini()` sends the raw audio directly to
   `gemini-flash-lite-latest` (or the configured model) via `generateContent` — Gemini listens to the
   audio directly, no separate speech-to-text step. Expects a JSON response
   `{ summary, issueIds, transcript }`; tolerates the model wrapping JSON in prose by extracting the
   first `{...}` block.
2. **Fallback — OpenAI (transcript only).** Only used if a transcript is available and the configured
   provider is `openai` with a key; `summarizeWithOpenAI()` calls the Responses API.
   OpenAI mode does **not** accept raw audio in this codebase — audio always goes to Gemini regardless of
   the "active" provider (a warning is emitted if `provider !== 'gemini'` and audio is sent).
3. **Deterministic local fallback.** If both provider calls fail or no key is configured, `detectIssues()`
   keyword-matches the transcript (EN + TR keyword lists) against `issueKeywords` to guess issue ids, and
   `summarizeTranscript()` truncates to the first 1-2 sentences. This path is also what
   `server/tests/api.test.js` exercises (no network calls in tests).

## No-speech handling

`isNoSpeechResult()` pattern-matches the model's transcript/summary against phrases like "no speech",
"silence", "inaudible" (EN + TR) and returns `status: "needs_transcript"` (HTTP 202) instead of a false
summary — the frontend then asks the user to record again or type manually.

## Configuration

Provider/model come from the selected runtime settings adapter. Provider values are resolved only by the
central secret provider from explicitly injected `GEMINI_API_KEY` or `OPENAI_API_KEY` configuration. JSON
mode delegates non-secret settings and safe reference metadata to `adminSettingsStore`; PostgreSQL mode
reads non-secret AI configuration from the settings repository, while provider values remain outside
application persistence. Admin-UI-set model/provider values win over defaults, but the UI can submit only
safe secret-reference names and never provider values. See
[admin-settings-store.md](../components/admin-settings-store.md),
[conventions/configuration.md](../../conventions/configuration.md).

## Common mistakes to avoid

- Don't assume OpenAI can handle audio in this integration — only Gemini has the multimodal audio path;
  OpenAI is transcript-only.
- Don't read provider values from settings or include them in logs/errors. Use the central injected secret
  provider and the redacted error path; missing provider configuration uses the documented local fallback.
- Don't treat `detectedIssues` as authoritative — it's a best-effort keyword/AI guess; the frontend lets
  the customer edit the selection afterward.
- Don't add a new repair-issue category without updating the backend taxonomy and its pricing/settings
  relationships. `allowedIssueIds` is derived from the normalized configured taxonomy returned by the
  selected runtime settings adapter; the AI prompt is built from that list, and `mapIssueIds()` filters out
  anything not in it. The AI output is still a best-effort selection and the booking API remains authoritative.
