import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { secretPlaceholderPattern } from "../../server/config/secrets.js";

const APPROVED_DIRECT_FILES = [".env.example", ".gitignore", "package.json"];
const APPROVED_DIRECTORIES = ["server", "src", "shared", "scripts", "docs", "okf"];
const SKIPPED_DIRECTORY_NAMES = new Set([".git", "node_modules", "dist", "dist-ssr", ".codex", ".agents"]);
const TEXT_EXTENSIONS = new Set([".cjs", ".d.ts", ".js", ".json", ".md", ".mjs", ".ts", ".tsx", ".txt", ".yaml", ".yml"]);
const SECRET_KEY_PATTERN = /(?:api[_-]?key|password|passwd|secret|token|private[_-]?key|access[_-]?key|client[_-]?secret|authorization|database[_-]?url|connection[_-]?string)/i;
const SAFE_REFERENCE_KEY_PATTERN = /secretreference/i;
const PUBLIC_BROWSER_KEY_PATTERN = /^VITE_(?:GOOGLE_MAPS_API_KEY)$/i;
const SAFE_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,255}$/;

function isPlaceholder(value) {
  return typeof value === "string" && secretPlaceholderPattern.test(value.trim());
}

function isSecretKey(key) {
  const normalized = String(key).replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return SECRET_KEY_PATTERN.test(normalized)
    && !/^(?:secret|secrets|token|authorization|credential|credentials)$/.test(normalized)
    && !normalized.includes(":");
}

function isExampleCredential(value) {
  return /(?:fixture|example|localhost|127\.0\.0\.1|<[^>]+>|\$\{|opaque-token|opaque|\btoken\b|staff[-_]?token|your[-_]?|password|pass@|\.\.\.)/i.test(String(value || ""));
}

function isSafeReference(value) {
  return typeof value === "string"
    && SAFE_REFERENCE_PATTERN.test(value)
    && !value.includes("..")
    && !/[\r\n\s\\$`=@]/.test(value)
    && !/^(?:https?|postgres(?:ql)?):\/\//i.test(value);
}

function isLocalSecretPath(relativePath) {
  const normalized = relativePath.split(":", 1)[0].replaceAll("\\", "/");
  return /(?:^|\/)(?:\.env(?:\.[^/]+)?|storage\/[^/]+\.json)$/.test(normalized)
    || normalized.includes("/secret-audit")
    || normalized.includes("/secret-migration");
}

function isTextFile(filePath) {
  const base = filePath.split("/").at(-1) || "";
  if (base === ".env" || base.startsWith(".env.")) return true;
  const dot = base.lastIndexOf(".");
  return dot > -1 && TEXT_EXTENSIONS.has(base.slice(dot).toLowerCase());
}

function finding({ path, category, classification, reason, blocking = false }) {
  return { path, category, classification, reason, blocking };
}

function classifyValue({ path, key, value, strict }) {
  if (value === undefined || value === null || value === "") return null;
  const text = typeof value === "string" ? value.trim() : "";
  if (/^\\[nr]$/.test(text)) return null;
  if (SAFE_REFERENCE_KEY_PATTERN.test(key) && isSafeReference(text)) {
    return finding({ path, category: "secret-reference", classification: "safe-reference", reason: "Validated reference identifier; secret material is not present." });
  }
  if (PUBLIC_BROWSER_KEY_PATTERN.test(key)) {
    return finding({ path, category: "public-browser-configuration", classification: "safe-configuration", reason: "Browser-public configuration; restrict it by origin and API scope.", blocking: false });
  }
  if (isSecretKey(key)) {
    const example = isPlaceholder(text) || isExampleCredential(text);
    const classification = example ? "placeholder-example" : typeof value === "string" ? "confirmed-secret" : "likely-secret";
    const local = isLocalSecretPath(path);
    return finding({
      path,
      category: "secret-bearing-key",
      classification,
      reason: local ? "Secret-like value found in an ignored local/runtime file; manual handling is required." : "Secret-like value found outside an approved local secret file.",
      blocking: (!local && !example) || strict,
    });
  }
  return null;
}

function scanJsonValue(value, path, strict, findings) {
  if (Array.isArray(value)) {
    value.forEach((child, index) => scanJsonValue(child, `${path}[${index}]`, strict, findings));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    const result = classifyValue({ path: childPath, key, value: child, strict });
    if (result) findings.push(result);
    if (!result || result.classification !== "confirmed-secret") scanJsonValue(child, childPath, strict, findings);
  }
}

function scanTextPatterns(text, path, strict, findings) {
  const assignments = /(?:GEMINI_API_KEY|OPENAI_API_KEY|WAHA_API_KEY|TELEGRAM_BOT_TOKEN|TELEGRAM_ADMIN_BOT_TOKEN|TELEGRAM_WEBHOOK_SECRET_TOKEN|TELEGRAM_CUSTOMER_BOT_TOKEN|TELEGRAM_CUSTOMER_WEBHOOK_SECRET_TOKEN|STAFF_BOOTSTRAP_PASSWORD|SERVICE_IDENTITY_TOKEN|MESSAGING_IDENTITY_ENCRYPTION_KEY|DATABASE_URL|TEST_DATABASE_URL|IMPORT_DATABASE_URL)\s*=\s*["']?([^\s"'#,}]+)["']?/gi;
  for (const match of text.matchAll(assignments)) {
    const key = match[0].split(/\s*[:=]\s*/, 1)[0];
    const result = classifyValue({ path: `${path}:${key}`, key, value: match[1], strict });
    if (result) findings.push(result);
  }
  const suspiciousPatterns = [
    { pattern: /AIza[0-9A-Za-z_-]{20,}/g, category: "provider-key-pattern", reason: "Google provider-key-shaped value detected." },
    { pattern: /\bsk-[A-Za-z0-9_-]{16,}/g, category: "provider-key-pattern", reason: "OpenAI provider-key-shaped value detected." },
    { pattern: /\bBearer[ \t]+(?:(?:ifix_agent_|sk-|AIza)[^\s,`"'}]+|[A-Za-z0-9._~+/=-]{16,})/gi, category: "authorization-header", reason: "Bearer authorization value detected." },
    { pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, category: "private-key-block", reason: "Private-key block detected." },
    { pattern: /postgres(?:ql)?:\/\/[^\s:@]+:[^\s@]+@/gi, category: "database-credential-url", reason: "Database URL with embedded credentials detected." },
  ];
  for (const { pattern, category, reason } of suspiciousPatterns) {
    const matches = [...text.matchAll(pattern)];
    if (matches.some((match) => !isExampleCredential(match[0]))) {
      findings.push(finding({
        path,
        category,
        classification: "likely-secret",
        reason,
        blocking: !isLocalSecretPath(path) || strict,
      }));
    }
    pattern.lastIndex = 0;
  }
}

function collectFiles(root) {
  const files = [];
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (SKIPPED_DIRECTORY_NAMES.has(entry.name)) continue;
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && isTextFile(fullPath)) files.push(fullPath);
    }
  }
  for (const directory of APPROVED_DIRECTORIES) {
    const fullPath = join(root, directory);
    if (existsSync(fullPath) && statSync(fullPath).isDirectory()) visit(fullPath);
  }
  for (const file of APPROVED_DIRECT_FILES) {
    const fullPath = join(root, file);
    if (existsSync(fullPath) && statSync(fullPath).isFile()) files.push(fullPath);
  }
  return files;
}

export function scanSecretFiles({ root = process.cwd(), strict = false } = {}) {
  const findings = [];
  const files = collectFiles(root);
  for (const file of files) {
    const relativePath = relative(root, file).replaceAll("\\", "/");
    if (relativePath.includes("secret-audit") || relativePath.includes("secret-migration")) continue;
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (file.endsWith(".json")) {
      try {
        scanJsonValue(JSON.parse(text), relativePath, strict, findings);
      } catch {
        // Invalid JSON is handled by the owning subsystem; the scanner still checks text patterns.
      }
    }
    scanTextPatterns(text, relativePath, strict, findings);
  }
  const unique = new Map(findings.map((entry) => [JSON.stringify(entry), entry]));
  return { root, scannedFiles: files.length, findings: [...unique.values()] };
}

export function migrationPlanFromAudit(audit) {
  const entries = [];
  const seen = new Set();
  for (const entry of audit.findings) {
    if (!entry.category.includes("secret") && !entry.category.includes("provider-key")) continue;
    const setting = /gemini/i.test(entry.path) ? "ai.gemini-api-key"
      : /openai/i.test(entry.path) ? "ai.openai-api-key"
        : null;
    const target = /gemini/i.test(entry.path) ? "GEMINI_API_KEY"
      : /openai/i.test(entry.path) ? "OPENAI_API_KEY"
        : null;
    const key = `${entry.path}:${setting || entry.category}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      source: entry.path,
      category: entry.category,
      classification: entry.classification,
      targetEnvironmentVariable: target,
      databaseSetting: setting,
      action: entry.classification === "safe-reference" ? "keep-reference-only" : "manual-platform-injection-then-remove-plaintext",
      status: "operator-action-required",
    });
  }
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    destructiveChangesPerformed: false,
    providerContacted: false,
    entries,
    operatorSteps: [
      "Obtain the current provider value through an approved secure channel.",
      "Inject it into the consuming environment or deployment platform under the listed variable name.",
      "Verify the feature using a controlled non-secret health or test path.",
      "Remove or convert the plaintext application setting only after the injected value is confirmed.",
      "Rotate the provider credential separately if exposure is suspected.",
    ],
  };
}
