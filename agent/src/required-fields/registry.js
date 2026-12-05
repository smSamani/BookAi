import {
  REQUIRED_FIELD_APPLICABILITY,
  REQUIRED_FIELD_NAMES,
  REQUIRED_FIELD_REGISTRY_VERSION,
  REQUIRED_FIELD_RULE_VERSION,
  REQUIRED_FIELD_SOURCES,
} from "../../../shared/contracts/requiredField.js";
import { RequiredFieldError } from "./errors.js";

const definition = ({
  name,
  baseApplicability,
  dynamicApplicability = "none",
  priority,
  allowedSources,
  dependencies = [],
  invalidationTargets = [],
  sensitivity = "internal",
  valueKind = "string",
  evaluationKind = "value",
}) => ({
  name,
  field: name,
  workflowType: "booking",
  valueKind,
  evaluationKind,
  sensitivity,
  ruleVersion: REQUIRED_FIELD_RULE_VERSION,
  baseApplicability,
  dynamicApplicability,
  priority,
  allowedSources,
  dependencies,
  invalidationTargets,
});

const REGISTRY_DEFINITIONS = [
  definition({ name: "device", valueKind: "string", sensitivity: "public", priority: 10, baseApplicability: "required", allowedSources: ["customer_explicit", "trusted_channel_context", "tool_result"], invalidationTargets: ["issues", "estimate", "review", "confirmation"] }),
  definition({ name: "issues", valueKind: "string_list", sensitivity: "public", priority: 20, baseApplicability: "required", allowedSources: ["customer_explicit", "trusted_channel_context", "tool_result"], dependencies: ["device"], invalidationTargets: ["estimate", "review", "confirmation"] }),
  definition({ name: "service_mode", valueKind: "enum", sensitivity: "public", priority: 30, baseApplicability: "required", allowedSources: ["customer_explicit", "trusted_channel_context", "system_default"], invalidationTargets: ["service_area", "estimate", "review", "confirmation"] }),
  definition({ name: "postcode", valueKind: "string", sensitivity: "personal", priority: 40, baseApplicability: "required", dynamicApplicability: "service_mode_non_post", allowedSources: ["customer_explicit", "trusted_channel_context"], dependencies: ["service_mode"], invalidationTargets: ["service_area", "review", "confirmation"] }),
  definition({ name: "customer_name", valueKind: "string", sensitivity: "personal", priority: 50, baseApplicability: "required", allowedSources: ["customer_explicit", "trusted_channel_context"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "phone", valueKind: "string", sensitivity: "sensitive", priority: 60, baseApplicability: "required", allowedSources: ["customer_explicit", "trusted_channel_context"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "email", valueKind: "string", sensitivity: "sensitive", priority: 70, baseApplicability: "optional", allowedSources: ["customer_explicit", "trusted_channel_context"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "requested_date", valueKind: "date", sensitivity: "personal", priority: 80, baseApplicability: "optional", allowedSources: ["customer_explicit", "trusted_channel_context"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "requested_window", valueKind: "string", sensitivity: "personal", priority: 90, baseApplicability: "optional", allowedSources: ["customer_explicit", "trusted_channel_context"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "estimate", valueKind: "authority_result", evaluationKind: "authority", sensitivity: "internal", priority: 100, baseApplicability: "required", allowedSources: ["tool_result"], dependencies: ["device", "issues", "service_mode"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "service_area", valueKind: "authority_result", evaluationKind: "authority", sensitivity: "internal", priority: 110, baseApplicability: "required", dynamicApplicability: "service_mode_non_post", allowedSources: ["tool_result", "system_default"], dependencies: ["service_mode", "postcode"], invalidationTargets: ["review", "confirmation"] }),
  definition({ name: "review", valueKind: "object", evaluationKind: "review", sensitivity: "internal", priority: 120, baseApplicability: "required", allowedSources: ["system_default"], dependencies: ["device", "issues", "service_mode", "estimate", "service_area", "customer_name", "phone"], invalidationTargets: ["confirmation"] }),
  definition({ name: "confirmation", valueKind: "boolean", evaluationKind: "confirmation", sensitivity: "internal", priority: 130, baseApplicability: "required", dynamicApplicability: "current_review", allowedSources: ["system_default"], dependencies: ["review"], invalidationTargets: [] }),
];

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function registryFailure(code, message, cause) {
  return new RequiredFieldError(code, message, { cause });
}

export function validateRequiredFieldRegistry(registry) {
  if (!Array.isArray(registry) || registry.length !== REQUIRED_FIELD_NAMES.length) {
    throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field registry is invalid.");
  }
  const names = new Set();
  const priorities = new Set();
  const byName = new Map();
  for (const item of registry) {
    if (!item || typeof item !== "object" || Object.values(item).some((value) => typeof value === "function")) {
      throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field registry contains executable rules.");
    }
    if (!REQUIRED_FIELD_NAMES.includes(item.name)) throw registryFailure("REQUIRED_FIELD_UNKNOWN_FIELD", "The required-field registry contains an unknown field.");
    if (names.has(item.name)) throw registryFailure("REQUIRED_FIELD_DUPLICATE_FIELD", "The required-field registry contains a duplicate field.");
    if (item.field !== item.name || item.workflowType !== "booking" || item.ruleVersion !== REQUIRED_FIELD_RULE_VERSION) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field registry metadata is invalid.");
    if (!Number.isInteger(item.priority) || priorities.has(item.priority)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field priorities are invalid.");
    if (!REQUIRED_FIELD_APPLICABILITY.includes(item.baseApplicability)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field applicability is invalid.");
    if (!["string", "enum", "string_list", "date", "boolean", "object", "authority_result"].includes(item.valueKind)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field value kind is invalid.");
    if (!["value", "authority", "review", "confirmation"].includes(item.evaluationKind)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field evaluation kind is invalid.");
    if (!["public", "personal", "sensitive", "internal"].includes(item.sensitivity)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field sensitivity is invalid.");
    if (!["none", "service_mode_non_post", "current_review"].includes(item.dynamicApplicability)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field applicability rule is invalid.");
    if (!Array.isArray(item.allowedSources) || item.allowedSources.some((source) => !REQUIRED_FIELD_SOURCES.includes(source))) throw registryFailure("REQUIRED_FIELD_SOURCE_INVALID", "The required-field source policy is invalid.");
    if (!Array.isArray(item.dependencies) || !Array.isArray(item.invalidationTargets)) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field dependency metadata is invalid.");
    if (new Set(item.allowedSources).size !== item.allowedSources.length || new Set(item.dependencies).size !== item.dependencies.length || new Set(item.invalidationTargets).size !== item.invalidationTargets.length) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field registry contains duplicate metadata.");
    names.add(item.name);
    priorities.add(item.priority);
    byName.set(item.name, item);
  }
  for (const item of registry) {
    for (const dependency of item.dependencies) {
      if (!names.has(dependency)) throw registryFailure("REQUIRED_FIELD_DEPENDENCY_UNKNOWN", "The required-field dependency is unknown.");
    }
    for (const target of item.invalidationTargets) {
      if (!names.has(target)) throw registryFailure("REQUIRED_FIELD_UNKNOWN_FIELD", "The required-field invalidation target is unknown.");
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const visit = (name) => {
    if (visiting.has(name)) throw registryFailure("REQUIRED_FIELD_DEPENDENCY_CYCLE", "The required-field dependency graph contains a cycle.");
    if (visited.has(name)) return;
    visiting.add(name);
    for (const dependency of byName.get(name).dependencies) visit(dependency);
    visiting.delete(name);
    visited.add(name);
  };
  for (const item of registry) visit(item.name);
  const sorted = [...registry].sort((left, right) => left.priority - right.priority);
  if (sorted.some((item, index) => item.name !== REQUIRED_FIELD_NAMES[index])) throw registryFailure("REQUIRED_FIELD_REGISTRY_INVALID", "The required-field priority order is invalid.");
  return registry;
}

export const REQUIRED_FIELD_REGISTRY = deepFreeze(REGISTRY_DEFINITIONS);
validateRequiredFieldRegistry(REQUIRED_FIELD_REGISTRY);

export const requiredFieldRegistry = REQUIRED_FIELD_REGISTRY;

export function getRequiredFieldRegistry() {
  return REQUIRED_FIELD_REGISTRY;
}

export const REQUIRED_FIELD_REGISTRY_METADATA = Object.freeze({
  registryVersion: REQUIRED_FIELD_REGISTRY_VERSION,
  ruleVersion: REQUIRED_FIELD_RULE_VERSION,
});
