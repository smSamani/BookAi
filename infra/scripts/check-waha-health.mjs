import process from "node:process";

const apiKey = process.env.WAHA_API_KEY;
const baseUrl = (process.env.WAHA_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const timeoutMs = Number(process.env.WAHA_HEALTH_TIMEOUT_MS ?? 5000);

if (!apiKey) {
  console.error("WAHA_API_KEY is required for the authenticated health probe.");
  process.exit(1);
}
if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 10000) {
  console.error("WAHA_HEALTH_TIMEOUT_MS must be an integer between 500 and 10000.");
  process.exit(1);
}

async function getJson(endpoint) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    headers: { "X-Api-Key": apiKey },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`${endpoint} returned HTTP ${response.status}`);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${endpoint} returned invalid JSON`);
  }
}

try {
  const health = await getJson("/health");
  if (health?.status !== "ok") throw new Error("/health did not report status ok");

  const sessions = await getJson("/api/sessions?all=true");
  if (!Array.isArray(sessions)) throw new Error("/api/sessions did not return an array");

  const workingSessions = sessions.filter((session) => session?.status === "WORKING").length;
  console.log(`WAHA service health OK; sessions=${sessions.length}; working=${workingSessions}`);
} catch (error) {
  console.error(`WAHA health probe failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
}
