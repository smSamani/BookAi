import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readSource = (path) => readFile(new URL(path, import.meta.url), "utf8");

describe("frontend booking submission boundary", () => {
  it("does not retain a browser-generated booking fallback", async () => {
    const source = await readSource("../../src/api/mockApi.ts");

    assert.match(source, /backendApi\.createBooking/);
    assert.match(source, /result\.booking\.reference/);
    assert.doesNotMatch(source, /generateReference|Math\.random|repairStore|REP-26-|fall through to the local mock/i);
  });

  it("validates the Core API response and maps transport failures", async () => {
    const source = await readSource("../../src/api/client.ts");

    assert.match(source, /isValidBookingResponse/);
    assert.match(source, /new BookingSubmissionError\('invalid_response'\)/);
    assert.match(source, /new BookingSubmissionError\('validation'\)/);
    assert.match(source, /new BookingSubmissionError\('unavailable'\)/);
    assert.match(source, /new BookingSubmissionError\('uncertain'\)/);
    assert.match(source, /Idempotency-Key/);
    assert.match(source, /'error' in value/);
    assert.match(source, /The server returned an invalid response/);
    assert.match(source, /JSON\.parse/);
  });

  it("enters the success state only after a valid confirmation", async () => {
    const context = await readSource("../../src/context/BookingContext.tsx");
    const success = await readSource("../../src/components/SuccessScreen.tsx");
    const submitStart = context.indexOf("api.submitBooking(bookingData, idempotencyKey)");
    const resetStart = context.indexOf("const resetBooking");
    const submitBlock = context.slice(submitStart, resetStart);

    assert.ok(submitStart >= 0);
    assert.ok(resetStart > submitStart);
    assert.match(context, /submissionInFlight = useRef/);
    assert.match(context, /createBookingIdempotencyKey/);
    assert.match(context, /submissionIdempotencyKey/);
    assert.match(context, /submissionDraftSignature/);
    assert.match(context, /bookingDraftSignature/);
    assert.match(submitBlock, /\.then\(\(result\) =>/);
    assert.match(submitBlock, /setConfirmation\(result\)/);
    assert.match(submitBlock, /setStepWithTransition\('success'\)/);
    assert.match(submitBlock, /\.catch\(\(error\) =>/);
    assert.ok(submitBlock.indexOf("setConfirmation(result)") < submitBlock.indexOf("setStepWithTransition('success')"));
    assert.match(success, /if \(!confirmation\?\.reference\) return null/);
  });

  it("exposes a retryable failure state in the booking controls", async () => {
    const app = await readSource("../../src/App.tsx");
    const locale = await readSource("../../src/context/LocaleContext.tsx");

    assert.match(app, /role="alert"/);
    assert.match(app, /bookingSubmitUnavailable/);
    assert.match(app, /disabled=\{isSubmitting\}/);
    assert.match(locale, /retryBooking/);
    assert.match(locale, /bookingSubmitInvalidResponse/);
    assert.match(locale, /bookingSubmitUncertain/);
  });

  it("keeps the opaque key out of customer-visible and URL state", async () => {
    const client = await readSource("../../src/api/client.ts");
    const helper = await readSource("../../src/api/idempotency.ts");
    const keyFactory = helper.slice(helper.indexOf("export function createBookingIdempotencyKey"));
    assert.match(client, /headers: \{ 'Idempotency-Key':/);
    assert.doesNotMatch(client, /localStorage\.(?:getItem|setItem)\([^)]*idempotency/i);
    assert.doesNotMatch(client, /URLSearchParams\([^)]*idempotency/i);
    assert.doesNotMatch(client, /[?&]Idempotency-Key=/i);
    assert.doesNotMatch(keyFactory, /customerName|customerPhone|customerEmail|Date\.now|Math\.random/);
  });
});
