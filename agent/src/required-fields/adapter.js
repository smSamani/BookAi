import { createHash } from "node:crypto";
import {
  BOOKING_FLOW_VERSION,
} from "../../../shared/contracts/bookingConversation.js";
import { validateRequiredFieldContext, REQUIRED_FIELD_EVALUATION_VERSION } from "../../../shared/contracts/requiredField.js";
import { validateBookingDraftRecord } from "../../../shared/contracts/bookingDraft.js";
import { assertBookingWorkflowState, stableBookingFingerprint } from "../booking/state.js";

function opaqueFingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function sourceName(sourceRecord) {
  return sourceRecord?.source || null;
}

function valueState(value, sourceRecord, version, { valid = value !== null && value !== undefined, ambiguous = false } = {}) {
  if (value === null || value === undefined) {
    return undefined;
  }
  const source = sourceName(sourceRecord);
  return {
    present: true,
    valid,
    source,
    trusted: source === "tool_result" || source === "system_default",
    fingerprint: opaqueFingerprint(value),
    version,
    ambiguous,
  };
}

function absent() {
  return {
    present: false,
    valid: null,
    source: null,
    trusted: false,
    fingerprint: null,
    version: null,
    ambiguous: false,
  };
}

function authorityMissing() {
  return {
    status: "missing",
    source: null,
    trusted: false,
    inputFingerprint: null,
    expectedFingerprint: null,
    version: null,
  };
}

function authorityForState(state) {
  const hasEstimateInputs = Boolean(state.device.selectedDevice && state.issues.selectedIssueIds.length > 0 && state.service.mode);
  const estimateFingerprint = hasEstimateInputs
      ? stableBookingFingerprint({
      deviceId: state.device.selectedDevice.deviceId,
      issueIds: [...state.issues.selectedIssueIds],
      serviceMode: state.service.mode,
    })
    : null;
  const estimate = state.estimate
    ? {
      status: state.estimate.inputFingerprint === estimateFingerprint ? "current" : "stale",
      source: "tool_result",
      trusted: true,
      inputFingerprint: state.estimate.inputFingerprint,
      expectedFingerprint: estimateFingerprint,
      version: state.version,
    }
    : authorityMissing();

  if (!state.service.mode || state.service.mode === "post") {
    return {
      estimate,
      serviceArea: state.service.mode === "post"
        ? {
          status: "current",
          source: "system_default",
          trusted: true,
          inputFingerprint: opaqueFingerprint({ serviceMode: "post" }),
          expectedFingerprint: opaqueFingerprint({ serviceMode: "post" }),
          version: state.version,
        }
        : authorityMissing(),
    };
  }
  const areaFingerprint = state.service.postcode
    ? opaqueFingerprint({ postcode: state.service.postcode, serviceMode: state.service.mode })
    : null;
  const serviceArea = state.service.serviceArea
    ? {
      status: state.service.serviceArea.eligible ? "current" : "ineligible",
      source: sourceName(state.service.serviceAreaSource) === "system_default" ? "system_default" : "tool_result",
      trusted: true,
      inputFingerprint: areaFingerprint,
      expectedFingerprint: areaFingerprint,
      version: state.version,
    }
    : authorityMissing();
  return { estimate, serviceArea };
}

export function projectBookingStateToRequiredFieldContext(value, { changedFields = [], lifecycleStatus = "active" } = {}) {
  const state = assertBookingWorkflowState(value);
  const values = {
    device: state.device.selectedDevice
      ? valueState(state.device.selectedDevice.deviceId, state.device.selectedDeviceSource, state.version, { valid: state.device.confirmed })
      : state.device.query
        ? valueState(state.device.query, state.device.querySource, state.version, { valid: null, ambiguous: state.device.candidateDevices.length > 1 })
        : absent(),
    issues: state.issues.selectedIssueIds.length > 0
      ? valueState([...state.issues.selectedIssueIds], state.issues.selectedIssueSource, state.version, { valid: state.issues.confirmed })
      : absent(),
    service_mode: valueState(state.service.mode, state.service.modeSource, state.version, { valid: Boolean(state.service.mode) }),
    postcode: valueState(state.service.postcode, state.service.postcodeSource, state.version),
    customer_name: valueState(state.contact.name, state.contact.nameSource, state.version),
    phone: valueState(state.contact.phone, state.contact.phoneSource, state.version),
    email: valueState(state.contact.email, state.contact.emailSource, state.version),
    requested_date: valueState(state.schedule.requestedDate, state.schedule.requestedDateSource, state.version),
    requested_window: valueState(state.schedule.requestedWindow, state.schedule.requestedWindowSource, state.version),
  };
  const authority = authorityForState(state);
  const context = {
    workflowType: "booking",
    workflowVersion: state.flowVersion || BOOKING_FLOW_VERSION,
    evaluationVersion: REQUIRED_FIELD_EVALUATION_VERSION,
    workflowStatus: state.status,
    lifecycleStatus,
    workflowRevision: state.version,
    serviceMode: state.service.mode,
    values,
    authority,
    catalog: { issuesLoaded: state.issues.availableIssues.length > 0 },
    review: {
      available: Boolean(state.review),
      current: Boolean(state.review && state.review.reviewVersion === state.version),
      reviewVersion: state.review?.reviewVersion ?? null,
    },
    confirmation: {
      required: Boolean(state.review && state.review.reviewVersion === state.version),
      present: Boolean(state.confirmation.trusted),
      current: Boolean(state.confirmation.trusted && state.confirmation.trusted.reviewVersion === state.version),
      trusted: Boolean(state.confirmation.trusted),
      reviewVersion: state.confirmation.reviewVersion,
    },
    changedFields,
  };
  return validateRequiredFieldContext(context);
}

export const bookingStateToRequiredFieldContext = projectBookingStateToRequiredFieldContext;

export function projectBookingDraftToRequiredFieldContext(value, options = {}) {
  const draft = validateBookingDraftRecord(value);
  return projectBookingStateToRequiredFieldContext(draft.workflowState, { ...options, lifecycleStatus: options.lifecycleStatus || draft.status });
}
