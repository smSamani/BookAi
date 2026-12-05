import { getConfiguredRepairIssues } from "./adminSettingsStore.js";
import { normalizeRepairIssueId } from "../data/repairIssues.js";

const customerSafeFields = (issue) => ({
  id: issue.id,
  label: issue.name,
  name: issue.name,
  description: issue.description,
  translations: issue.translations,
  active: issue.active !== false,
  applicableCategories: issue.applicableCategories,
  custom: issue.custom === true,
  displayOrder: issue.displayOrder,
  iconName: issue.iconName,
});

export function listRepairIssues({ deviceCategory, includeInactive = false } = {}) {
  return getConfiguredRepairIssues()
    .filter((issue) => includeInactive || issue.active !== false)
    .filter((issue) => !deviceCategory || issue.applicableCategories.includes(deviceCategory))
    .map(customerSafeFields);
}

export function resolveConfiguredRepairIssueId(value) {
  return normalizeRepairIssueId(value, getConfiguredRepairIssues());
}

export function getConfiguredRepairIssueById(value) {
  const id = resolveConfiguredRepairIssueId(value);
  if (!id) return undefined;
  return getConfiguredRepairIssues().find((issue) => issue.id === id);
}

export function publicBookingIssue(issue) {
  return {
    id: issue.id,
    name: issue.name,
    description: issue.description,
  };
}

export function resolveRepairSelection(payload = {}, { deviceCategory, configuredIssues = getConfiguredRepairIssues() } = {}) {
  const requestedIds = Array.isArray(payload.issueIds) ? payload.issueIds : [];
  const legacyNames = requestedIds.length === 0 && Array.isArray(payload.issueNames) ? payload.issueNames : [];
  const requested = requestedIds.length > 0 ? requestedIds : legacyNames;
  const invalid = [];
  const inactive = [];
  const notApplicable = [];
  const canonicalIds = [];

  for (const value of requested) {
    const id = resolveConfiguredRepairIssueId(value);
    const issue = id ? configuredIssues.find((candidate) => candidate.id === id) : undefined;
    if (!issue) {
      invalid.push(value);
      continue;
    }
    if (issue.active === false) {
      inactive.push(issue.id);
      continue;
    }
    if (deviceCategory && !issue.applicableCategories.includes(deviceCategory)) {
      notApplicable.push(issue.id);
      continue;
    }
    if (!canonicalIds.includes(issue.id)) canonicalIds.push(issue.id);
  }

  const issues = canonicalIds
    .map((id) => configuredIssues.find((issue) => issue.id === id))
    .filter(Boolean);

  return {
    issueIds: canonicalIds,
    issues,
    invalid,
    inactive,
    notApplicable,
    usedLegacyNames: requestedIds.length === 0 && legacyNames.length > 0,
  };
}

export function createRepairIssueService({ settings } = {}) {
  if (!settings) {
    return Object.freeze({
      listRepairIssues: async (options) => listRepairIssues(options),
      resolveRepairSelection: async (payload, options) => resolveRepairSelection(payload, options),
    });
  }
  return Object.freeze({
    async listRepairIssues({ deviceCategory, includeInactive = false } = {}) {
      const configuredIssues = await settings.getConfiguredRepairIssues();
      return configuredIssues
        .filter((issue) => includeInactive || issue.active !== false)
        .filter((issue) => !deviceCategory || issue.applicableCategories.includes(deviceCategory))
        .map(customerSafeFields);
    },
    async resolveRepairSelection(payload, { deviceCategory } = {}) {
      const configuredIssues = await settings.getConfiguredRepairIssues();
      return resolveRepairSelection(payload, { deviceCategory, configuredIssues });
    },
  });
}
