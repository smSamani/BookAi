import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createRecipientTargetProtector,
  normalizeRecipientTarget,
} from "../security/recipientTargetProtector.js";

const KEY = Buffer.alloc(32, 3).toString("base64");
const IDENTITY_ID = "11111111-1111-4111-8111-111111111111";
const TARGET = "15551234567@c.us";

describe("protected recipient targets", () => {
  it("encrypts direct WhatsApp targets with authenticated context and no plaintext", () => {
    const protector = createRecipientTargetProtector({ key: KEY, keyVersion: "v1" });
    const first = protector.protect({ channel: "whatsapp", normalizedTarget: TARGET, identityId: IDENTITY_ID });
    const second = protector.protect({ channel: "whatsapp", normalizedTarget: TARGET, identityId: IDENTITY_ID });

    assert.equal(first.algorithm, "aes-256-gcm");
    assert.equal(first.keyVersion, "v1");
    assert.notEqual(first.ciphertext, second.ciphertext);
    assert.equal(protector.reveal({ channel: "whatsapp", identityId: IDENTITY_ID, ...first }), TARGET);
    assert.doesNotMatch(JSON.stringify(first), /15551234567|@c\.us/);
    assert.doesNotMatch(JSON.stringify(protector), /15551234567|@c\.us/);
  });

  it("rejects tampering, wrong keys, unsupported versions, wrong identity context, and group targets", () => {
    const protector = createRecipientTargetProtector({ key: KEY, keyVersion: "v1" });
    const envelope = protector.protect({ channel: "whatsapp", normalizedTarget: TARGET, identityId: IDENTITY_ID });
    const parts = envelope.ciphertext.split(".");
    parts[4] = `${parts[4].startsWith("A") ? "B" : "A"}${parts[4].slice(1)}`;
    assert.throws(
      () => protector.reveal({ channel: "whatsapp", identityId: IDENTITY_ID, ...envelope, ciphertext: parts.join(".") }),
      (error) => error.code === "recipient_target_decrypt_failed",
    );
    assert.throws(
      () => protector.reveal({ channel: "whatsapp", identityId: "22222222-2222-4222-8222-222222222222", ...envelope }),
      (error) => error.code === "recipient_target_decrypt_failed",
    );
    const wrongKey = createRecipientTargetProtector({ key: Buffer.alloc(32, 9).toString("base64"), keyVersion: "v1" });
    assert.throws(
      () => wrongKey.reveal({ channel: "whatsapp", identityId: IDENTITY_ID, ...envelope }),
      (error) => error.code === "recipient_target_decrypt_failed",
    );
    assert.throws(
      () => protector.reveal({
        channel: "whatsapp",
        identityId: IDENTITY_ID,
        ...envelope,
        ciphertext: envelope.ciphertext.replace(/^rt1\./, "rt2."),
      }),
      (error) => error.code === "recipient_target_envelope_invalid",
    );
    const rotated = createRecipientTargetProtector({
      key: Buffer.alloc(32, 4).toString("base64"),
      keyVersion: "v2",
      keys: { v1: KEY },
    });
    assert.equal(rotated.reveal({ channel: "whatsapp", identityId: IDENTITY_ID, ...envelope }), TARGET);
    assert.throws(() => normalizeRecipientTarget("whatsapp", "15551234567@g.us"), /invalid/);
    assert.throws(() => normalizeRecipientTarget("telegram", TARGET), /unsupported/);
  });
});
