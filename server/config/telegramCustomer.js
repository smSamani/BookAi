import { canonicalTelegramId, TelegramConfigurationError } from "./telegram.js";

const SECRET_PATTERN = /^[A-Za-z0-9_-]{32,256}$/u;
const TOKEN_PATTERN = /^([1-9][0-9]{0,18}):([A-Za-z0-9_-]{20,200})$/u;
function invalid(message) { throw new TelegramConfigurationError(message); }

export function resolveTelegramCustomerConfig({ env = process.env } = {}) {
  const enabled = env.TELEGRAM_CUSTOMER_BOT_ENABLED ?? "false";
  if (enabled !== "true" && enabled !== "false") invalid("TELEGRAM_CUSTOMER_BOT_ENABLED must be true or false.");
  if (enabled === "false") return Object.freeze({ enabled: false, requestTimeoutMs: 5_000, webhookBodyLimitBytes: 256 * 1024, webhookRateLimit: Object.freeze({ limit: 300, windowMs: 60_000 }) });

  const botToken = env.TELEGRAM_CUSTOMER_BOT_TOKEN;
  const webhookSecretToken = env.TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN;
  const tokenMatch = typeof botToken === "string" ? TOKEN_PATTERN.exec(botToken) : null;
  if (!tokenMatch) invalid("A dedicated Telegram customer bot token is required.");
  const botId = canonicalTelegramId(tokenMatch[1], "Customer bot ID", { user: true, allowNumber: false });
  if (BigInt(botId) > BigInt(Number.MAX_SAFE_INTEGER)) invalid("Customer bot ID exceeds the supported exact range.");
  if (typeof webhookSecretToken !== "string" || !SECRET_PATTERN.test(webhookSecretToken)) {
    invalid("A dedicated Telegram customer webhook secret of at least 32 characters is required.");
  }
  const operatorToken = env.TELEGRAM_ADMIN_BOT_TOKEN;
  const operatorSecret = env.TELEGRAM_WEBHOOK_SECRET_TOKEN;
  if (typeof operatorToken === "string" && operatorToken.trim().split(":")[0] === botId) {
    invalid("Customer and operator bots must be different.");
  }
  if (typeof operatorSecret === "string" && operatorSecret.trim() === webhookSecretToken) invalid("Customer and operator webhook secrets must be different.");

  const config = { enabled: true, requestTimeoutMs: 5_000, webhookBodyLimitBytes: 256 * 1024, webhookRateLimit: Object.freeze({ limit: 300, windowMs: 60_000 }) };
  for (const [key, value] of Object.entries({ botToken, botId, webhookSecretToken })) {
    Object.defineProperty(config, key, { value, enumerable: false });
  }
  return Object.freeze(config);
}
