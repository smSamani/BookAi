# P6-T07 Customer Language Behavior

P6-T07 adds a bounded, deterministic language policy for customer-facing Agent workflows. It closes
only the Master Plan scope of English/Turkish routing, consistent output language, and approved localized
templates. It does not enable global production routing, live WhatsApp delivery, translation, or Phase 7.

## Supported locales and policy version

The only supported customer locales are the canonical exact values `en` and `tr`. Arbitrary BCP-47 values,
customer-provided locale strings, and model-generated locale strings are rejected at the policy boundary.
The policy version is `customer-language-policy-v1`; template versioning remains a separate `v1` contract.

## Policy boundary

The boundary is:

```text
NormalizedTurn -> customer language policy -> conversation locale -> workflow -> approved response template
```

`agent/src/language/policy.js` consumes bounded customer-authored text/captions, an established conversation
locale, and trusted transcript locale metadata. It returns only the strict locale, categorical confidence,
change flag, fixed reason code, and policy version. It does not choose business intent, calculate price,
validate coverage, select a device or issue, or mutate booking state.

Evidence precedence is explicit customer choice, clear typed text, clear authored caption, established
conversation locale, trusted transcript metadata, and finally the English technical fallback. Generated image
descriptions never provide customer-language authority. Typed text takes precedence over a conflicting
caption; an established locale stabilizes weak or mixed evidence.

## Switching and stability

The policy recognizes only narrow explicit choices such as `English please`, `continue in English`,
`Türkçe lütfen`, and `Türkçe devam edelim`. A strong, clear current authored message may change the locale
under the same deterministic rules. Neutral tokens, references, postcodes, device names, and isolated
borrowed words do not switch an established locale. Mixed messages preserve the established locale; without
one, the bounded dominant supported signal is used, and genuinely unsupported or signal-free input falls
back to English.

Confidence is categorical: `explicit`, `strong`, `weak`, `ambiguous`, or `fallback`. The result never carries
raw customer text or a probability. Unsupported languages do not invoke a translation provider.

## Conversation persistence and lifecycle

The existing PostgreSQL `conversations.language` column is the durable conversation-level state. The new
compare-and-set repository method updates only `en` or `tr`, requires the previous `updated_at`, and advances
the timestamp. Duplicate same-locale turns are no-ops. A stale concurrent switch returns a retryable
context-conflict error. JSON runtime messaging remains unavailable, so it cannot silently create a second
language store. No migration was required.

Language is presentation/orchestration metadata, not booking business state. It does not bump a booking-draft
version, invalidate estimate or service-area authority, change correction semantics, alter lifecycle state,
or change the structured business review and review-bound confirmation. P6-T03 restart recovery reloads the
conversation locale; P6-T05 pause/resume and restart preserve it because the conversation remains the owner.
P6-T06 temporary status switching inherits the same conversation locale and returns to the same locale unless
the customer explicitly switches during the temporary workflow.

## Workflow and extraction integration

Resolved turn metadata is available as `NormalizedTurn.customerLanguage`. Booking, status, guidance, intent,
and structured-extraction projections use the resolved exact locale as a hint where their existing contracts
allow it. P6-T01 remains the required-field authority, P6-T02 remains the candidate-extraction authority, and
P5-T03 keeps the same five-intent taxonomy. The classifier adds only bounded Turkish rule phrases; it does
not add an intent, provider, or business operation.

P5-T04 booking, P5-T05 status, and P5-T06 guidance directives remain authoritative for their business facts.
The customer response request requires an approved locale and records the language policy version. The
response renderer selects the exact locale template and never translates, paraphrases, or silently falls back
to another locale. Guidance still requires exact-locale approved Knowledge Gateway content; unavailable
localized content follows the existing safe directive path rather than machine translation.

## Template parity and safety

`agent/src/response/templates.js` validates parity at module load. English and Turkish must have the same
directive keys, variable allow-lists, workflow/directive identity, template version, limits, interactive
capability, sensitivity, and fallback classification. Missing or structurally mismatched templates fail
closed. The registry remains immutable code-controlled content with 39 directives per locale.

Template variables remain locale-neutral authoritative projections. References, amounts, postcodes, contact
values, device names, and status data are not re-parsed through language logic. Renderer bounds, Unicode
normalization, control-character filtering, safe variables, status projection, and approved-guidance checks
remain in force.

## Unicode, privacy, and providers

Detection uses temporary NFKC-normalized comparison text and Unicode-aware matching. Turkish characters
`ç ğ ı İ ö ş ü` are covered by tests; stored customer wording is not rewritten. Logs contain only opaque
conversation/turn identifiers, locale, confidence/reason code, policy version, and safe timing or outcome
metadata. They do not contain customer text, contact data, references, provider payloads, or secrets.

No translation API, LLM language provider, remote template loader, frontend i18n change, Telegram workflow,
or live channel activation is part of P6-T07.

## Verification boundary

Focused policy, routing, Unicode, parity, response, classifier, conversation-service, and PostgreSQL tests
cover the implementation. The separate Phase 6 acceptance audit is now complete; its evidence record covers
the golden missing-data scenarios, rapid-fragment coherence, PostgreSQL restart durability, customer
isolation, and correction-before-confirmation criteria. P7 remains untouched.
