import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const repositoryRoot = path.resolve(import.meta.dirname, "../..");
const composePath = path.resolve(
  repositoryRoot,
  process.argv[2] ?? "infra/compose/compose.waha.yml",
);
const composeText = await readFile(composePath, "utf8");
const errors = [];

function requirePattern(pattern, message) {
  if (!pattern.test(composeText)) errors.push(message);
}

function forbidPattern(pattern, message) {
  if (pattern.test(composeText)) errors.push(message);
}

requirePattern(
  /image:\s+devlikeapro\/waha:arm-2026\.7\.2@sha256:[0-9a-f]{64}/,
  "WAHA must use the selected version and a full immutable digest.",
);
requirePattern(/platform:\s+linux\/arm64/, "The selected local image platform must be linux/arm64.");
requirePattern(/WAHA_API_KEY:\s+"\$\{WAHA_API_KEY:\?[^}]+\}"/, "WAHA_API_KEY must be mandatory and injected.");
requirePattern(
  /WAHA_HEALTHCHECK_API_KEY:\s+"\$\{WAHA_HEALTHCHECK_API_KEY:\?[^}]+\}"/,
  "WAHA_HEALTHCHECK_API_KEY must be mandatory and injected for the authenticated container health check.",
);
requirePattern(
  /WHATSAPP_HOOK_HMAC_KEY:\s+"\$\{WHATSAPP_HOOK_HMAC_KEY:\?[^}]+\}"/,
  "WHATSAPP_HOOK_HMAC_KEY must be mandatory and injected.",
);
requirePattern(/WAHA_DASHBOARD_ENABLED:\s+"false"/, "The dashboard must be disabled for this pilot.");
requirePattern(/WHATSAPP_SWAGGER_ENABLED:\s+"false"/, "Swagger must be disabled for this pilot.");
requirePattern(/WHATSAPP_DEFAULT_ENGINE:\s+"WEBJS"/, "WEBJS must be fixed as the pilot engine.");
requirePattern(/WHATSAPP_HOOK_EVENTS:\s+"message,session\.status"/, "Webhook events must be fixed to message and session.status.");
requirePattern(/WHATSAPP_HOOK_RETRIES_POLICY:\s+"constant"/, "Webhook retry policy must be fixed and bounded.");
requirePattern(/WHATSAPP_HOOK_RETRIES_DELAY_SECONDS:\s+"2"/, "Webhook retry delay must be fixed and bounded.");
requirePattern(/WHATSAPP_HOOK_RETRIES_ATTEMPTS:\s+"4"/, "Webhook retry attempts must be fixed and bounded.");
requirePattern(/WAHA_API_KEY_EXCLUDE_PATH:\s+""/, "The WAHA API key must not have an excluded path.");
requirePattern(/-\s+"127\.0\.0\.1:\$\{WAHA_HOST_PORT:-3000\}:3000"/, "WAHA must bind only to the local host interface.");
requirePattern(/-\s+waha_sessions:\/app\/\.sessions/, "WAHA session state must use the named /app/.sessions volume.");
requirePattern(/restart:\s+unless-stopped/, "The service must declare an explicit restart policy.");
requirePattern(/timeout:\s+5s/, "The health check timeout must be bounded.");
requirePattern(/retries:\s+12/, "The health check retry count must be bounded.");
requirePattern(/start_period:\s+30s/, "The health check start period must be bounded.");
requirePattern(/X-Api-Key.*WAHA_HEALTHCHECK_API_KEY/, "The container health check must authenticate to WAHA.");
requirePattern(/no-new-privileges:true/, "The container must enable no-new-privileges.");
requirePattern(/cap_drop:\s*\n\s+-\s+ALL/, "The container must drop all Linux capabilities by default.");
requirePattern(/pids_limit:\s+512/, "The container must set a bounded PID limit.");
requirePattern(/mem_limit:\s+2g/, "The container must set a bounded memory limit.");
requirePattern(/cpus:\s+2\.0/, "The container must set a bounded CPU limit.");
requirePattern(/max-size:\s+10m/, "Container logs must have a bounded maximum size.");
requirePattern(/max-file:\s+"3"/, "Container logs must have bounded rotation count.");

forbidPattern(/:\s*latest(?:\s|$)/m, "Floating latest tags are forbidden.");
forbidPattern(/privileged:\s*true/, "Privileged mode is forbidden.");
forbidPattern(/docker\.sock/, "The Docker socket must not be mounted.");
forbidPattern(/network_mode:\s*host/, "Host networking is forbidden.");
forbidPattern(/WHATSAPP_HOOK_EVENTS:[^\n]*\*/, "Wildcard webhook events are forbidden.");
forbidPattern(/^\s+WAHA_API_KEY:\s*"(?!\$\{)/m, "The API key must not be hardcoded in Compose.");
forbidPattern(/^\s+WAHA_HEALTHCHECK_API_KEY:\s*"(?!\$\{)/m, "The health-check API key must not be hardcoded in Compose.");
forbidPattern(/^\s+WHATSAPP_HOOK_HMAC_KEY:\s*"(?!\$\{)/m, "The webhook HMAC key must not be hardcoded in Compose.");
forbidPattern(/WHATSAPP_HOOK_URL:\s*https?:\/\//, "A receiver URL must not be hardcoded before P4-T04.");

if (errors.length > 0) {
  console.error(`WAHA configuration validation failed for ${path.relative(repositoryRoot, composePath)}:`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`WAHA configuration validated: ${path.relative(repositoryRoot, composePath)}`);
}
