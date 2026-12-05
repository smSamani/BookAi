import {
  APPROVED_AGENT_TOOL_NAMES,
  calculateEstimateRequestSchema,
  calculateEstimateResultSchema,
  createBookingRequestSchema,
  createBookingResultSchema,
  listIssuesRequestSchema,
  listIssuesResultSchema,
  publicStatusRequestSchema,
  publicStatusResultSchema,
  searchDeviceRequestSchema,
  searchDeviceResultSchema,
  validateServiceAreaRequestSchema,
  validateServiceAreaResultSchema,
} from "../../../shared/contracts/agentTools.js";

const definitions = {
  search_device: {
    name: "search_device",
    requestSchema: searchDeviceRequestSchema,
    resultSchema: searchDeviceResultSchema,
    requiredScope: "catalog.read",
    readOnly: true,
    timeoutClass: "read",
    retryClass: "read",
    requiresConfirmation: false,
    auditEvent: "agent_tool.search_device",
  },
  list_issues: {
    name: "list_issues",
    requestSchema: listIssuesRequestSchema,
    resultSchema: listIssuesResultSchema,
    requiredScope: "repair_issue.read",
    readOnly: true,
    timeoutClass: "read",
    retryClass: "read",
    requiresConfirmation: false,
    auditEvent: "agent_tool.list_issues",
  },
  calculate_estimate: {
    name: "calculate_estimate",
    requestSchema: calculateEstimateRequestSchema,
    resultSchema: calculateEstimateResultSchema,
    requiredScope: "estimate.create",
    readOnly: true,
    timeoutClass: "read",
    retryClass: "read",
    requiresConfirmation: false,
    auditEvent: "agent_tool.calculate_estimate",
  },
  validate_service_area: {
    name: "validate_service_area",
    requestSchema: validateServiceAreaRequestSchema,
    resultSchema: validateServiceAreaResultSchema,
    requiredScope: "catalog.read",
    readOnly: true,
    timeoutClass: "read",
    retryClass: "read",
    requiresConfirmation: false,
    auditEvent: "agent_tool.validate_service_area",
  },
  create_booking: {
    name: "create_booking",
    requestSchema: createBookingRequestSchema,
    resultSchema: createBookingResultSchema,
    requiredScope: "booking.create",
    readOnly: false,
    timeoutClass: "createBooking",
    retryClass: "none",
    requiresConfirmation: true,
    requiresIdempotency: true,
    auditEvent: "agent_tool.create_booking",
  },
  get_public_status: {
    name: "get_public_status",
    requestSchema: publicStatusRequestSchema,
    resultSchema: publicStatusResultSchema,
    requiredScope: "booking.status.read",
    readOnly: true,
    timeoutClass: "read",
    retryClass: "read",
    requiresConfirmation: false,
    auditEvent: "agent_tool.get_public_status",
  },
};

export const AGENT_TOOL_REGISTRY = Object.freeze(Object.fromEntries(
  APPROVED_AGENT_TOOL_NAMES.map((name) => [name, Object.freeze(definitions[name])]),
));

export function getAgentToolDefinition(name) {
  return AGENT_TOOL_REGISTRY[name];
}

export function hasAgentTool(name) {
  return Boolean(getAgentToolDefinition(name));
}
