export class ToolGatewayError extends Error {
  constructor(code, message, { retryable = false, category = "internal", safeMessageKey, cause } = {}) {
    super(message, { cause });
    this.name = "ToolGatewayError";
    this.code = code;
    this.retryable = retryable;
    this.category = category;
    this.safeMessageKey = safeMessageKey;
  }
}

export function safeToolError(error, fallbackCode = "TOOL_INTERNAL_ERROR") {
  if (error instanceof ToolGatewayError) return error;
  return new ToolGatewayError(fallbackCode, "The tool operation could not be completed.", {
    category: "internal",
    cause: error,
  });
}
