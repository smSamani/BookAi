import { validateBookingDirective } from "../../../shared/contracts/bookingConversation.js";

function deviceCandidates(state) {
  return state.device.candidateDevices.map((candidate, index) => ({
    choice: index + 1,
    displayName: candidate.displayName,
    brand: candidate.brand,
    deviceType: candidate.deviceType,
  }));
}
function issueOptions(state) {
  return state.issues.availableIssues.map((issue, index) => ({
    choice: index + 1,
    displayName: issue.displayName,
    description: issue.description,
  }));
}

export function buildBookingDirective(state) {
  const directive = {
    workflowId: state.workflowId,
    conversationId: state.conversationId,
    status: state.status,
    action: state.nextAction,
    version: state.version,
    missingFields: [...state.missingFields],
    ...(state.nextAction === "ASK_DEVICE_DISAMBIGUATION" ? { deviceCandidates: deviceCandidates(state) } : {}),
    ...(state.nextAction === "ASK_ISSUE" && state.issues.availableIssues.length > 0 ? { issueOptions: issueOptions(state) } : {}),
    ...(state.nextAction === "SHOW_BOOKING_REVIEW" || state.nextAction === "ASK_CONFIRMATION" ? { review: state.review } : {}),
    ...(state.nextAction === "BOOKING_CREATED" || state.nextAction === "BOOKING_ALREADY_CREATED" ? { booking: {
      reference: state.bookingResult.reference,
      status: state.bookingResult.status,
      estimate: state.bookingResult.estimate,
      createdAt: state.bookingResult.createdAt,
    } } : {}),
    ...(state.safeErrorCode ? { errorCode: state.safeErrorCode } : {}),
  };
  return Object.freeze(validateBookingDirective(directive));
}
