import { createTelegramAdminAdapter } from "../../server/integrations/telegram/adapter.js";
import { TELEGRAM_TEST_MESSAGE } from "../../server/config/telegram.js";

try {
  process.loadEnvFile(new URL("../../server/.env", import.meta.url));
} catch {
  // The command can also receive all values through the process environment.
}

const command = process.argv[2] || "help";
const dropPendingUpdates = process.argv.includes("--drop-pending-updates");

function usage() {
  console.log("Usage: node scripts/telegram/admin-channel.mjs <health|register-webhook|send-test-message>");
  console.log("       register-webhook accepts --drop-pending-updates only when explicitly intended.");
}

function publicHealth(health) {
  return {
    enabled: health.enabled,
    reachable: health.reachable,
    authenticated: health.authenticated,
    botUsername: health.botUsername,
    checkedAt: health.checkedAt,
    latencyMs: health.latencyMs,
    errorCategory: health.errorCategory,
    webhook: {
      configured: health.webhook.configured,
      expectedUrlMatches: health.webhook.expectedUrlMatches,
      pendingUpdateCount: health.webhook.pendingUpdateCount,
      lastErrorAt: health.webhook.lastErrorAt,
      lastErrorCategory: health.webhook.lastErrorCategory,
      maxConnections: health.webhook.maxConnections,
      allowedUpdates: health.webhook.allowedUpdates,
      checkedAt: health.webhook.checkedAt,
      errorCategory: health.webhook.errorCategory,
    },
  };
}

if (!["health", "register-webhook", "send-test-message", "help"].includes(command)) {
  usage();
  process.exitCode = 2;
} else if (command === "help") {
  usage();
} else {
  let adapter;
  try {
    adapter = createTelegramAdminAdapter({ env: process.env });
    if (command === "health") {
      console.log(JSON.stringify(publicHealth(await adapter.health()), null, 2));
    } else if (command === "register-webhook") {
      const result = await adapter.registerWebhook({ dropPendingUpdates });
      console.log(JSON.stringify(result, null, 2));
    } else {
      const result = await adapter.sendTestMessage({ text: TELEGRAM_TEST_MESSAGE });
      console.log(JSON.stringify({ sent: true, provider: result.provider, accepted: result.accepted }, null, 2));
    }
  } catch (error) {
    console.error(`${error?.code || "internal_telegram_error"}: ${error?.message || "The Telegram operation failed."}`);
    process.exitCode = 1;
  } finally {
    if (adapter) {
      try { await adapter.close(); } catch { /* best effort */ }
    }
  }
}
