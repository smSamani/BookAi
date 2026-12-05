import { getConfiguredRepairIssues, getDevicePriceRange } from "./adminSettingsStore.js";
import { normalizeRepairIssueId } from "../data/repairIssues.js";

const pricingRuleVersion = "pricing-v1";
const estimateValidityMinutes = 30;
const estimateValidityMs = estimateValidityMinutes * 60 * 1000;

const tierMultipliers = {
  budget: 0.85,
  standard: 1,
  "upper-mid": 1.18,
  premium: 1.45,
  foldable: 1.9,
};

const partsAvailabilityByProfile = {
  stocked: "in_stock",
  limited: "limited_stock",
  "special-order": "order_required",
};

const serviceFees = {
  technician: 650,
  pickup: 300,
};

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function pricingVersion(repairIssues, overrides) {
  const material = JSON.stringify({
    pricingRuleVersion,
    tierMultipliers,
    serviceFees,
    multiRepairDiscount: 0.88,
    repairIssues: repairIssues
      .map((issue) => ({
        id: issue.id,
        pricingKey: issue.pricingKey || issue.id,
        basePriceTry: issue.basePriceTry,
        baseMinutes: issue.baseMinutes,
        active: issue.active !== false,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    overrides: overrides
      .filter(Boolean)
      .map((override) => ({
        deviceId: override.deviceId,
        issueId: override.issueId,
        minPriceTry: override.minPriceTry,
        maxPriceTry: override.maxPriceTry,
        minutes: override.minutes,
        active: override.active !== false,
      }))
      .sort((a, b) => `${a.deviceId}:${a.issueId}`.localeCompare(`${b.deviceId}:${b.issueId}`)),
  });
  return `${pricingRuleVersion}-${hashText(material)}`;
}

function validUntil() {
  const nextValidityBoundary = (Math.floor(Date.now() / estimateValidityMs) + 1) * estimateValidityMs;
  return new Date(nextValidityBoundary).toISOString();
}

function publicIssue(issue) {
  return {
    id: issue.id,
    name: issue.name,
    description: issue.description,
  };
}

function baseAssumptions(device, issues, serviceMethod) {
  return [
    `Based on the selected ${serviceMethod} service method.`,
    `Selected repairs: ${issues.map((issue) => issue.name).join(", ")}.`,
    "Final pricing is confirmed after physical inspection.",
    `Parts availability reflects the current ${device.partsProfile || "unknown"} profile.`,
  ];
}

function emptyEstimate({ device, repairIssues, issueIds, warning }) {
  return {
    currency: "TRY",
    minPrice: 0,
    maxPrice: 0,
    estimatedMinutes: 0,
    partsAvailability: device ? partsAvailabilityByProfile[device.partsProfile] || "unknown" : "unknown",
    issues: [],
    warnings: [warning],
    assumptions: device
      ? [
          issueIds.length === 0 ? "Select at least one repair issue to receive an estimate." : "A device is required for an estimate.",
          "Final pricing is confirmed after physical inspection.",
        ]
      : ["A known catalog device or bounded custom device is required."],
    version: pricingVersion(repairIssues, []),
    validUntil: validUntil(),
    manualAssessmentRequired: false,
    timeEstimate: "0 Mins",
  };
}

function manualAssessmentEstimate({ device, repairIssues, issues, overrides, serviceMethod }) {
  return {
    currency: "TRY",
    minPrice: 0,
    maxPrice: 0,
    estimatedMinutes: 0,
    partsAvailability: partsAvailabilityByProfile[device.partsProfile] || "unknown",
    issues: issues.map(publicIssue),
    warnings: ["custom_device_manual_assessment"],
    assumptions: [
      ...baseAssumptions(device, issues, serviceMethod),
      "This device is outside the curated catalog, so a reliable price requires manual assessment.",
    ],
    version: pricingVersion(repairIssues, overrides),
    validUntil: validUntil(),
    manualAssessmentRequired: true,
    timeEstimate: "Manual assessment",
  };
}

function resolveOverride(device, issue, pricingConfig) {
  const configuredIssues = pricingConfig?.repairIssues || getConfiguredRepairIssues();
  const override = Array.isArray(pricingConfig?.devicePricing)
    ? pricingConfig.devicePricing.find(
      (entry) => entry.active !== false
        && entry.deviceId === device.id
        && normalizeRepairIssueId(entry.issueId, configuredIssues) === issue.id,
      )
    : getDevicePriceRange(device.id, issue.id);
  if (!override) return undefined;

  const minPriceTry = Number(override.minPriceTry);
  const maxPriceTry = Number(override.maxPriceTry ?? override.minPriceTry);
  if (!Number.isFinite(minPriceTry) || !Number.isFinite(maxPriceTry) || minPriceTry < 0 || maxPriceTry < minPriceTry) {
    return undefined;
  }
  const minutes = Number(override.minutes);
  return {
    ...override,
    minPriceTry,
    maxPriceTry,
    minutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : undefined,
  };
}

export function calculateEstimate({ device, issueIds = [], serviceMethod = "dropoff", pricingConfig } = {}) {
  const repairIssues = pricingConfig?.repairIssues || getConfiguredRepairIssues();
  const canonicalIssueIds = issueIds
    .map((id) => normalizeRepairIssueId(id, repairIssues))
    .filter(Boolean);
  const issues = canonicalIssueIds.map((id) => repairIssues.find((issue) => issue.id === id)).filter(Boolean);
  if (!device) {
    return emptyEstimate({ device, repairIssues, issueIds, warning: "unknown_device" });
  }

  if (issues.length === 0) {
    return emptyEstimate({ device, repairIssues, issueIds, warning: "no_issues_selected" });
  }

  const overrides = issues.map((issue) => resolveOverride(device, issue, pricingConfig));
  if (device.custom && overrides.some((override) => !override)) {
    return manualAssessmentEstimate({ device, repairIssues, issues, overrides, serviceMethod });
  }

  const serviceFee = serviceFees[serviceMethod] || 0;
  const multiplier = tierMultipliers[device.repairTier] || 1;
  const priced = issues.map((issue, index) => {
    const override = overrides[index];
    if (override) {
      return {
        issue,
        min: Number(override.minPriceTry || 0),
        max: Number(override.maxPriceTry || override.minPriceTry || 0),
        minutes: Number(override.minutes || issue.baseMinutes || 0),
        source: "admin_range",
      };
    }
    const base = issue.basePriceTry * multiplier;
    return {
      issue,
      min: Math.round(base * 0.9),
      max: Math.round(base * 1.12),
      minutes: Number(issue.baseMinutes || 0),
      source: "catalog_base",
    };
  });
  const multiRepairDiscount = issues.length > 1 ? 0.88 : 1;
  const manualOnly = priced.every((entry) => entry.source === "admin_range");
  const minTotal = priced.reduce((sum, entry) => sum + entry.min, 0) * (manualOnly ? 1 : multiRepairDiscount) + serviceFee;
  const maxTotal = priced.reduce((sum, entry) => sum + entry.max, 0) * (manualOnly ? 1 : multiRepairDiscount) + serviceFee;
  const minutes = Math.ceil(
    priced.reduce((sum, entry) => sum + entry.minutes, 0) * (issues.length > 1 ? 0.82 : 1),
  );

  const warnings = [];
  if (device.partsProfile === "special-order") warnings.push("foldable_or_special_order_parts");
  if (device.turkeyMarketStatus === "legacy-supported") warnings.push("legacy_device_parts_may_vary");

  return {
    currency: "TRY",
    minPrice: Math.round(minTotal),
    maxPrice: Math.round(maxTotal),
    estimatedMinutes: minutes,
    partsAvailability: partsAvailabilityByProfile[device.partsProfile] || "unknown",
    issues: priced.map((entry) => publicIssue(entry.issue)),
    warnings,
    assumptions: baseAssumptions(device, issues, serviceMethod),
    version: pricingVersion(repairIssues, overrides),
    validUntil: validUntil(),
    manualAssessmentRequired: false,
    timeEstimate: serviceMethod === "post"
      ? "3-5 Business Days (Mail-in)"
      : minutes < 60
        ? `${minutes} Mins`
        : `${Math.ceil(minutes / 60 * 2) / 2} Hours`,
  };
}

export function createEstimateService({ settings } = {}) {
  if (!settings) return Object.freeze({ calculateEstimate: async (input) => calculateEstimate(input) });
  return Object.freeze({
    async calculateEstimate(input = {}) {
      return calculateEstimate({ ...input, pricingConfig: await settings.getPricingConfig() });
    },
  });
}
