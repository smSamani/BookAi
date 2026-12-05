import { createRuntime } from "../../server/createRuntime.js";

if (typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile("server/.env"); } catch { /* optional local file */ }
}

async function main() {
  if (String(process.env.PERSISTENCE_DRIVER || "").toLowerCase() !== "postgres") throw new Error("Session cleanup requires PERSISTENCE_DRIVER=postgres.");
  const runtime = await createRuntime({ env: process.env });
  try {
    const removed = await runtime.services.staffAuth.cleanupExpiredSessions();
    console.log(`Removed ${removed} expired or revoked staff session(s).`);
  } finally {
    await runtime.close();
  }
}

main().catch((error) => {
  console.error(`Staff session cleanup failed: ${error.message}`);
  process.exitCode = 1;
});
