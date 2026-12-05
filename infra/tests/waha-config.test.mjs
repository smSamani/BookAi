import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const composePath = path.join(root, "infra/compose/compose.waha.yml");
const envExamplePath = path.join(root, "infra/env/waha.env.example");
const validatorPath = path.join(root, "infra/scripts/validate-waha-config.mjs");
const compose = readFileSync(composePath, "utf8");
const envExample = readFileSync(envExamplePath, "utf8");
const gitignore = readFileSync(path.join(root, ".gitignore"), "utf8");

test("WAHA Compose is pinned and locally isolated", () => {
  assert.match(compose, /devlikeapro\/waha:arm-2026\.7\.2@sha256:[0-9a-f]{64}/);
  assert.match(compose, /platform: linux\/arm64/);
  assert.doesNotMatch(compose, /:latest\b/);
  assert.doesNotMatch(compose, /privileged:\s*true/);
  assert.doesNotMatch(compose, /docker\.sock/);
  assert.doesNotMatch(compose, /network_mode:\s*host/);
  assert.match(compose, /127\.0\.0\.1:\$\{WAHA_HOST_PORT:-3000\}:3000/);
  assert.match(compose, /WAHA_HEALTHCHECK_API_KEY:\s+"\$\{WAHA_HEALTHCHECK_API_KEY:\?/);
  assert.match(compose, /X-Api-Key.*WAHA_HEALTHCHECK_API_KEY/);
  assert.match(compose, /WHATSAPP_DEFAULT_ENGINE:\s+"WEBJS"/);
  assert.match(compose, /WAHA_DASHBOARD_ENABLED:\s+"false"/);
  assert.match(compose, /WHATSAPP_SWAGGER_ENABLED:\s+"false"/);
  assert.match(compose, /WHATSAPP_HOOK_EVENTS:\s+"message,session\.status"/);
  assert.match(compose, /WHATSAPP_HOOK_RETRIES_POLICY:\s+"constant"/);
  assert.match(compose, /WHATSAPP_HOOK_RETRIES_DELAY_SECONDS:\s+"2"/);
  assert.match(compose, /WHATSAPP_HOOK_RETRIES_ATTEMPTS:\s+"4"/);
  assert.match(compose, /WAHA_API_KEY_EXCLUDE_PATH:\s+""/);
  assert.doesNotMatch(compose, /WHATSAPP_HOOK_EVENTS:[^\n]*\*/);
  assert.match(compose, /waha_sessions:\/app\/\.sessions/);
  assert.match(compose, /restart: unless-stopped/);
  assert.match(compose, /no-new-privileges:true/);
  assert.match(compose, /cap_drop:\s*\n\s+-\s+ALL/);
  assert.match(compose, /pids_limit: 512/);
  assert.match(compose, /mem_limit: 2g/);
  assert.match(compose, /cpus: 2\.0/);
  assert.match(compose, /max-size: 10m/);
  assert.match(compose, /max-file: "3"/);
  assert.match(compose, /healthcheck:/);
});

test("WAHA env example contains placeholders and is ignored when copied", () => {
  assert.match(envExample, /^WAHA_API_KEY=sha512:REPLACE_WITH_SHA512_HEX$/m);
  assert.match(envExample, /^WAHA_HEALTHCHECK_API_KEY=REPLACE_WITH_PLAIN_API_KEY$/m);
  assert.match(envExample, /^WHATSAPP_HOOK_HMAC_KEY=replace-with-a-long-random-hmac-key$/m);
  assert.match(envExample, /^WHATSAPP_HOOK_URL=$/m);
  assert.match(envExample, /fixed in infra\/compose\/compose\.waha\.yml/);
  assert.doesNotMatch(envExample, /[A-Fa-f0-9]{64,}/);
  assert.match(gitignore, /^infra\/env\/\*\.env$/m);
  assert.match(gitignore, /^!infra\/env\/\*\.env\.example$/m);
});

test("the structural validator passes without reading secrets", () => {
  const output = execFileSync(process.execPath, [validatorPath, composePath], { encoding: "utf8" });
  assert.match(output, /WAHA configuration validated/);
});
