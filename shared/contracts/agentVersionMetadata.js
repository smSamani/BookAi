import { z } from "zod";

export const AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION = "agent-behavior-version-metadata-v1";
export const AGENT_VERSION_USAGE = Object.freeze(["used", "not_used", "legacy_unknown"]);
export const AGENT_MODEL_RESOLUTIONS = Object.freeze(["exact", "configured_alias", "provider_unreported", "not_used", "legacy_unknown"]);

const SAFE_IDENTIFIER = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const SAFE_ARTIFACT_KEY = z.string().regex(/^[a-z][a-z0-9._-]{0,119}$/);
const SAFE_VERSION = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const RESERVED_RELEASES = new Set(["latest", "unknown", "legacy_unknown", "main", "master", "develop", "staging", "production", "release"]);

export const agentVersionUsageSchema = z.enum(AGENT_VERSION_USAGE);
export const agentModelResolutionSchema = z.enum(AGENT_MODEL_RESOLUTIONS);

const graphVersionMetadataSchema = z.discriminatedUnion("usage", [
  z.strictObject({ usage: z.literal("used"), name: z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/), version: SAFE_VERSION }),
  z.strictObject({ usage: z.literal("not_used"), name: z.null(), version: z.null() }),
  z.strictObject({ usage: z.literal("legacy_unknown"), name: z.null(), version: z.null() }),
]);

const promptVersionMetadataSchema = z.discriminatedUnion("usage", [
  z.strictObject({ usage: z.literal("used"), key: SAFE_ARTIFACT_KEY, version: SAFE_VERSION }),
  z.strictObject({ usage: z.literal("not_used"), key: z.null(), version: z.null() }),
  z.strictObject({ usage: z.literal("legacy_unknown"), key: z.null(), version: z.null() }),
]);

const responseTemplateVersionMetadataSchema = z.discriminatedUnion("usage", [
  z.strictObject({ usage: z.literal("used"), key: SAFE_ARTIFACT_KEY, version: SAFE_VERSION }),
  z.strictObject({ usage: z.literal("not_used"), key: z.null(), version: z.null() }),
  z.strictObject({ usage: z.literal("legacy_unknown"), key: z.null(), version: z.null() }),
]);

const modelVersionMetadataSchema = z.discriminatedUnion("usage", [
  z.strictObject({
    usage: z.literal("used"),
    provider: SAFE_IDENTIFIER.nullable(),
    configuredModel: SAFE_IDENTIFIER.nullable(),
    resolvedModel: SAFE_IDENTIFIER.nullable(),
    resolution: z.enum(["exact", "configured_alias", "provider_unreported"]),
  }).superRefine((value, context) => {
    if (value.resolution === "exact" && !value.resolvedModel) {
      context.addIssue({ code: "custom", path: ["resolvedModel"], message: "An exact model resolution requires a resolved model identifier." });
    }
    if (value.resolution === "configured_alias" && !value.configuredModel) {
      context.addIssue({ code: "custom", path: ["configuredModel"], message: "A configured alias resolution requires a configured model identifier." });
    }
  }),
  z.strictObject({
    usage: z.literal("not_used"),
    provider: z.null(),
    configuredModel: z.null(),
    resolvedModel: z.null(),
    resolution: z.literal("not_used"),
  }),
  z.strictObject({
    usage: z.literal("legacy_unknown"),
    provider: z.null(),
    configuredModel: z.null(),
    resolvedModel: z.null(),
    resolution: z.literal("legacy_unknown"),
  }),
]);

export const agentVersionMetadataSchema = z.strictObject({
  schemaVersion: z.literal(AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION),
  releaseVersion: z.union([SAFE_VERSION, z.literal("legacy_unknown")]),
  graph: graphVersionMetadataSchema,
  prompt: promptVersionMetadataSchema,
  model: modelVersionMetadataSchema,
  responseTemplate: responseTemplateVersionMetadataSchema,
  responseFlowVersion: SAFE_VERSION,
  languagePolicyVersion: SAFE_VERSION,
}).superRefine((value, context) => {
  if (value.releaseVersion !== "legacy_unknown" && RESERVED_RELEASES.has(value.releaseVersion.toLowerCase())) {
    context.addIssue({ code: "custom", path: ["releaseVersion"], message: "Reserved release identifiers are not valid deployment versions." });
  }
  const usages = [value.graph.usage, value.prompt.usage, value.model.usage, value.responseTemplate.usage];
  const hasLegacy = usages.includes("legacy_unknown");
  if (value.releaseVersion === "legacy_unknown" && !hasLegacy) {
    context.addIssue({ code: "custom", path: ["releaseVersion"], message: "Legacy release metadata must use legacy artifact projections." });
  }
  if (value.releaseVersion !== "legacy_unknown" && hasLegacy) {
    context.addIssue({ code: "custom", path: ["releaseVersion"], message: "New release metadata cannot contain legacy-unknown artifacts." });
  }
});

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function parseFrozen(schema, value) {
  return deepFreeze(schema.parse(value));
}

export function validateAgentVersionMetadata(value) {
  return parseFrozen(agentVersionMetadataSchema, value);
}

export function validateNewAgentVersionMetadata(value) {
  const parsed = validateAgentVersionMetadata(value);
  if (parsed.releaseVersion === "legacy_unknown"
    || [parsed.graph, parsed.prompt, parsed.model, parsed.responseTemplate].some((artifact) => artifact.usage === "legacy_unknown")) {
    throw new z.ZodError([{ code: "custom", path: ["releaseVersion"], message: "New local runs require complete non-legacy version metadata." }]);
  }
  return parsed;
}

export function validateAgentReleaseVersion(value) {
  const parsed = SAFE_VERSION.parse(value);
  if (RESERVED_RELEASES.has(parsed.toLowerCase())) {
    throw new z.ZodError([{ code: "custom", path: [], message: "Reserved release identifiers are not valid deployment versions." }]);
  }
  return parsed;
}

export function createLegacyUnknownAgentVersionMetadata() {
  return parseFrozen(agentVersionMetadataSchema, {
    schemaVersion: AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION,
    releaseVersion: "legacy_unknown",
    graph: { usage: "legacy_unknown", name: null, version: null },
    prompt: { usage: "legacy_unknown", key: null, version: null },
    model: { usage: "legacy_unknown", provider: null, configuredModel: null, resolvedModel: null, resolution: "legacy_unknown" },
    responseTemplate: { usage: "legacy_unknown", key: null, version: null },
    responseFlowVersion: "legacy_unknown",
    languagePolicyVersion: "legacy_unknown",
  });
}

export function createDeterministicCustomerResponseVersionMetadata({
  releaseVersion,
  templateKey,
  templateVersion,
  responseFlowVersion,
  languagePolicyVersion,
} = {}) {
  return validateNewAgentVersionMetadata({
    schemaVersion: AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION,
    releaseVersion: validateAgentReleaseVersion(releaseVersion),
    graph: { usage: "not_used", name: null, version: null },
    prompt: { usage: "not_used", key: null, version: null },
    model: { usage: "not_used", provider: null, configuredModel: null, resolvedModel: null, resolution: "not_used" },
    responseTemplate: { usage: "used", key: templateKey, version: templateVersion },
    responseFlowVersion,
    languagePolicyVersion,
  });
}

export function serializeAgentVersionMetadata(value) {
  const parsed = validateAgentVersionMetadata(value);
  const sort = (entry) => {
    if (Array.isArray(entry)) return entry.map(sort);
    if (entry && typeof entry === "object") return Object.fromEntries(Object.keys(entry).sort().map((key) => [key, sort(entry[key])]));
    return entry;
  };
  return JSON.stringify(sort(parsed));
}
