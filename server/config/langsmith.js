import { getEnabledAmbientLangSmithTracingVariables } from "../../shared/contracts/langsmithTrace.js";
import { isProductionLikeEnvironment, resolveEnvironmentName } from "./environment.js";

const DEFAULT_ENDPOINT = "https://api.smith.langchain.com";
const DEFAULTS = Object.freeze({
  timeoutMs: 2_000,
  maxRetries: 1,
  sampleRate: 1,
  maxQueueSize: 64,
  shutdownTimeoutMs: 2_000,
});

export class LangSmithConfigurationError extends Error {
  constructor(message, { cause, code = "langsmith_configuration_invalid" } = {}) {
    super(message, { cause });
    this.name = "LangSmithConfigurationError";
    this.code = code;
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoolean(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  if (value === true || value === false) return value;
  const normalized = textValue(value).toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  throw new LangSmithConfigurationError(`${name} must be true or false.`);
}

function parseInteger(value, name, fallback, minimum, maximum) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new LangSmithConfigurationError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function parseRate(value, name, fallback) {
  if (value === undefined || textValue(value) === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new LangSmithConfigurationError(`${name} must be a number between 0 and 1.`);
  }
  return parsed;
}

function safeProject(value, environment) {
  const project = textValue(value);
  if (!project) throw new LangSmithConfigurationError("LANGSMITH_PROJECT is required when tracing is enabled.");
  if (project.toLowerCase() === "default") {
    throw new LangSmithConfigurationError("LANGSMITH_PROJECT must be explicit and cannot be default.");
  }
  if (project.length > 128 || !/^[A-Za-z0-9][A-Za-z0-9 ._:/-]*$/.test(project)) {
    throw new LangSmithConfigurationError("LANGSMITH_PROJECT contains invalid characters.");
  }
  if (environment === "production" && !/(^|[-_.:/ ])(?:prod|production)(?:$|[-_.:/ ])/i.test(project)) {
    throw new LangSmithConfigurationError("LANGSMITH_PROJECT must identify the production environment.");
  }
  if (environment === "staging" && !/(^|[-_.:/ ])(?:stage|staging|preview)(?:$|[-_.:/ ])/i.test(project)) {
    throw new LangSmithConfigurationError("LANGSMITH_PROJECT must identify the staging environment.");
  }
  return project;
}

function safeEndpoint(value) {
  const raw = textValue(value) || DEFAULT_ENDPOINT;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    throw new LangSmithConfigurationError("LANGSMITH_ENDPOINT must be a valid absolute URL.", { cause: error });
  }
  if (parsed.protocol !== "https:") throw new LangSmithConfigurationError("LANGSMITH_ENDPOINT must use HTTPS.");
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new LangSmithConfigurationError("LANGSMITH_ENDPOINT must not contain credentials, a query, or a fragment.");
  }
  return parsed.toString().replace(/\/$/u, "");
}

function safeSecret(value, name) {
  const secret = textValue(value);
  if (!secret) throw new LangSmithConfigurationError(`${name} is required when tracing is enabled.`);
  const hasUnsafeCharacter = [...secret].some((character) => {
    const code = character.codePointAt(0);
    return code <= 0x1f || code === 0x7f || /\s/u.test(character);
  });
  if (secret.length > 512 || hasUnsafeCharacter) {
    throw new LangSmithConfigurationError(`${name} contains invalid characters.`);
  }
  return secret;
}

function safeWorkspace(value) {
  const workspace = textValue(value);
  if (!workspace) return null;
  if (workspace.length > 128 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(workspace)) {
    throw new LangSmithConfigurationError("LANGSMITH_WORKSPACE_ID contains invalid characters.");
  }
  return workspace;
}

export function resolveLangSmithTracingConfig({ env = process.env } = {}) {
  if (getEnabledAmbientLangSmithTracingVariables(env).length > 0) {
    throw new LangSmithConfigurationError(
      "Ambient LangChain tracing must be disabled before starting the application-owned tracing boundary.",
      { code: "langsmith_ambient_tracing_unsafe" },
    );
  }
  const enabled = parseBoolean(env.AGENT_LANGSMITH_TRACING_ENABLED, "AGENT_LANGSMITH_TRACING_ENABLED", false);
  const environment = resolveEnvironmentName(env);
  const config = {
    enabled,
    environment,
    productionLike: isProductionLikeEnvironment(env),
    endpoint: safeEndpoint(env.LANGSMITH_ENDPOINT),
    timeoutMs: parseInteger(env.AGENT_LANGSMITH_TIMEOUT_MS, "AGENT_LANGSMITH_TIMEOUT_MS", DEFAULTS.timeoutMs, 250, 10_000),
    maxRetries: parseInteger(env.AGENT_LANGSMITH_MAX_RETRIES, "AGENT_LANGSMITH_MAX_RETRIES", DEFAULTS.maxRetries, 0, 2),
    sampleRate: parseRate(env.AGENT_LANGSMITH_SAMPLE_RATE, "AGENT_LANGSMITH_SAMPLE_RATE", DEFAULTS.sampleRate),
    maxQueueSize: parseInteger(env.AGENT_LANGSMITH_MAX_QUEUE_SIZE, "AGENT_LANGSMITH_MAX_QUEUE_SIZE", DEFAULTS.maxQueueSize, 1, 256),
    shutdownTimeoutMs: parseInteger(env.AGENT_LANGSMITH_SHUTDOWN_TIMEOUT_MS, "AGENT_LANGSMITH_SHUTDOWN_TIMEOUT_MS", DEFAULTS.shutdownTimeoutMs, 250, 10_000),
  };

  if (!enabled) {
    return Object.freeze({ ...config, project: null, workspaceId: null });
  }

  const project = safeProject(env.LANGSMITH_PROJECT, environment);
  const workspaceId = safeWorkspace(env.LANGSMITH_WORKSPACE_ID);
  const apiKey = safeSecret(env.LANGSMITH_API_KEY, "LANGSMITH_API_KEY");
  const resolved = { ...config, project, workspaceId };
  Object.defineProperty(resolved, "apiKey", { value: apiKey, enumerable: false, writable: false, configurable: false });
  return Object.freeze(resolved);
}

export { DEFAULT_ENDPOINT as LANGSMITH_DEFAULT_ENDPOINT };
