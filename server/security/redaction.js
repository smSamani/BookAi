const SENSITIVE_KEY_PATTERN = /(?:password|passwd|secret|token|authorization|api[-_]?key|private[-_]?key|client[-_]?secret|database[-_]?url|connection[-_]?string|cookie|session|credential)/i;
const SAFE_REFERENCE_KEY_PATTERN = /secretreference|secret[-_]?source|keysource/i;
const MAX_REDACTION_DEPTH = 8;

export function redactSensitiveText(value) {
  return String(value ?? "")
    .replace(/(postgres(?:ql)?:\/\/)([^/\s:@]+)(?::[^/\s@]*)?@/gi, "$1[redacted]@")
    .replace(/([?&](?:password|pass|secret|token|api[-_]?key)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/(\bBearer[ \t]+)\S+/gi, "$1[redacted]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted provider key]")
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, "[redacted provider key]")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted private key]");
}

export function redactSensitive(value, { maxDepth = MAX_REDACTION_DEPTH } = {}) {
  const seen = new WeakMap();

  function visit(input, depth) {
    if (typeof input === "string") return redactSensitiveText(input);
    if (input === null || input === undefined || typeof input !== "object") return input;
    if (depth > maxDepth) return "[redacted: depth limit]";
    if (seen.has(input)) return "[redacted: circular reference]";

    if (Array.isArray(input)) {
      const output = [];
      seen.set(input, output);
      for (const item of input) output.push(visit(item, depth + 1));
      return output;
    }

    const output = {};
    seen.set(input, output);
    for (const [key, child] of Object.entries(input)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key) && !SAFE_REFERENCE_KEY_PATTERN.test(key)
        ? "[redacted]"
        : visit(child, depth + 1);
    }
    return output;
  }

  return visit(value, 0);
}

export function redactHeaders(headers) {
  return redactSensitive(headers);
}

export function redactError(error) {
  if (!error) return { name: "Error", message: "Unknown error." };
  return {
    name: redactSensitiveText(error.name || "Error"),
    code: error.code ? redactSensitiveText(error.code) : undefined,
    message: redactSensitiveText(error.message || String(error)),
    ...(error.details !== undefined ? { details: redactSensitive(error.details) } : {}),
  };
}

export function redactErrorMessage(error) {
  return redactError(error).message.slice(0, 1_000);
}
