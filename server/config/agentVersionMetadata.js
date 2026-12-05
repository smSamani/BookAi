import {
  validateAgentReleaseVersion,
} from "../../shared/contracts/agentVersionMetadata.js";
import { isProductionLikeEnvironment } from "./environment.js";

const TEST_RELEASE_VERSION = "test-fixture";
const DEVELOPMENT_RELEASE_VERSION = "local-development";

export class AgentVersionMetadataConfigurationError extends Error {
  constructor(message, { cause } = {}) {
    super(message, { cause });
    this.name = "AgentVersionMetadataConfigurationError";
    this.code = "agent_version_metadata_configuration_invalid";
  }
}

function textValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function resolveAgentVersionMetadataConfig({ env = process.env } = {}) {
  const productionLike = isProductionLikeEnvironment(env);
  const explicit = textValue(env.APP_RELEASE_VERSION);
  const fallback = String(env.NODE_ENV || "").trim().toLowerCase() === "test"
    ? TEST_RELEASE_VERSION
    : DEVELOPMENT_RELEASE_VERSION;
  const releaseVersion = explicit || (productionLike ? "" : fallback);
  if (!releaseVersion) {
    throw new AgentVersionMetadataConfigurationError("APP_RELEASE_VERSION is required in production-like environments.");
  }
  try {
    validateAgentReleaseVersion(releaseVersion);
  } catch (error) {
    throw new AgentVersionMetadataConfigurationError("APP_RELEASE_VERSION must be an immutable safe release identifier.", { cause: error });
  }
  return Object.freeze({ releaseVersion });
}

export const AGENT_VERSION_METADATA_DEFAULTS = Object.freeze({
  testReleaseVersion: TEST_RELEASE_VERSION,
  developmentReleaseVersion: DEVELOPMENT_RELEASE_VERSION,
});
