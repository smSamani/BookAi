import type { z } from "zod";

export type DeviceCategory = "smartphone" | "tablet" | "smartwatch";
export type ServiceMethod = "pickup" | "technician" | "dropoff" | "post";
export type BookingStatus =
  | "submitted"
  | "confirmed"
  | "assigned"
  | "collected"
  | "diagnosing"
  | "awaiting_parts"
  | "repairing"
  | "quality_check"
  | "ready"
  | "out_for_delivery"
  | "completed"
  | "cancelled";

export interface Appointment {
  date?: string;
  slot?: string;
}

export interface ServiceArea {
  postcode: string;
  validFormat: boolean;
  serviceAvailable: boolean;
  serviceMethod: ServiceMethod;
  provinceCode?: string;
  province?: string;
  hubCode?: string;
  supportedMethods: ServiceMethod[];
  inputType?: "postcode" | "province_code" | "area_name" | "location" | "unknown";
  matchedBy?: string;
  latitude?: number;
  longitude?: number;
  reason: string;
}

export interface StatusHistoryEntry {
  status: string;
  note: string;
  at: string;
  actor: string;
}

export type MessageRole = "customer" | "technician" | "admin";

export interface RepairMessage {
  id: string;
  role: MessageRole;
  author: string;
  body: string;
  at: string;
}

export interface CustomerProjection {
  name: string;
  phone: string;
  email?: string;
}

export interface PublicDevice {
  id: string;
  brand: string;
  model: string;
  category: DeviceCategory;
  series: string;
  releaseYear: number;
  turkeyMarketStatus: "current" | "recent" | "legacy-supported" | "uncatalogued";
  aliases: string[];
  repairTier: "budget" | "standard" | "upper-mid" | "premium" | "foldable";
  partsProfile: "stocked" | "limited" | "special-order";
  active: boolean;
  custom: boolean;
}

export interface StaffDeviceSetting {
  id: string;
  brand: string;
  model: string;
  category: string;
  series: string;
  releaseYear: number;
  turkeyMarketStatus: string;
  aliases?: string[];
  repairTier: string;
  partsProfile: string;
  active?: boolean;
  custom?: boolean;
}

export interface CatalogMetadata {
  version: string;
  market: string;
  coverage: string;
  categories: DeviceCategory[];
  brands: string[];
  customDevice: {
    supported: boolean;
    selectionLabel: string;
    brandValue: string;
    requiresModelText: boolean;
    maxModelLength: number;
    persistedCatalogEntries: number;
  };
}

export interface DeviceCatalogResponse {
  metadata: CatalogMetadata;
  total: number;
  limit: number;
  offset: number;
  items: PublicDevice[];
}

export interface RepairIssueTranslation {
  name: string;
  description: string;
}

export type CanonicalRepairIssueId =
  | "screen"
  | "battery"
  | "charge_port"
  | "speaker_mic"
  | "camera"
  | "back_glass"
  | "water_damage"
  | "software"
  | "diagnostics";

export interface PublicRepairIssue {
  id: CanonicalRepairIssueId;
  label: string;
  name: string;
  description: string;
  translations: { en: RepairIssueTranslation; tr: RepairIssueTranslation };
  active: boolean;
  applicableCategories: DeviceCategory[];
  custom: boolean;
  displayOrder: number;
  iconName: string;
}

export interface BookingIssue {
  id: string;
  name: string;
  description?: string;
}

export interface Estimate {
  currency: string;
  minPrice: number;
  maxPrice: number;
  timeEstimate?: string;
  estimatedMinutes?: number;
  partsAvailability?: "in_stock" | "limited_stock" | "order_required" | "unknown";
  issues: BookingIssue[];
  warnings: string[];
  assumptions: string[];
  version?: string;
  validUntil?: string | null;
  manualAssessmentRequired?: boolean;
}

export interface PublicBooking {
  id: string;
  reference: string;
  status: string;
  statusHistory: StatusHistoryEntry[];
  device: PublicDevice;
  issues: BookingIssue[];
  serviceMethod: ServiceMethod;
  serviceArea: ServiceArea;
  appointment: Appointment | null;
  estimate: Estimate;
  assignedTechnician: string | null;
  messages: RepairMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffBooking extends PublicBooking {
  customer: CustomerProjection;
  intake: {
    description: string;
    voiceSummary: unknown;
    photoIds: string[];
  };
}

export interface ErrorEnvelope {
  version: 1;
  error: {
    code: string;
    category: "validation" | "authentication" | "authorization" | "not_found" | "conflict" | "rate_limit" | "dependency" | "temporary_unavailable" | "unsupported" | "internal";
    message: string;
    messageKey?: string;
    retryable: boolean;
    fieldErrors?: Array<{ field: string; code: string; message: string }>;
    details?: Record<string, unknown>;
  };
  requestId: string;
  timestamp: string;
}

export interface VoiceSummary {
  status: "summarized" | "needs_transcript";
  source: string;
  transcript: string;
  summary: string;
  detectedIssues: Array<{ id: string; name: string }>;
  confidence: number;
  warnings: string[];
}

export interface RepairIssueSetting extends PublicRepairIssue {
  basePriceTry: number;
  baseMinutes: number;
  pricingKey: string;
}

export interface ServiceAreaSetting {
  provinceCode: string;
  province: string;
  hubCode: string;
  supports: string[];
  technicianCapacityPerDay: number;
  pickupCapacityPerDay: number;
}

export interface DevicePricingSetting {
  id?: string;
  deviceId: string;
  issueId: string;
  minPriceTry: number;
  maxPriceTry: number;
  minPriceUsd?: number;
  maxPriceUsd?: number;
  minutes?: number;
  rateUsdTry?: number;
  rateUpdatedAt?: string | null;
  active?: boolean;
}

export interface AdminSettingsResponse {
  ai: {
    provider: "gemini" | "openai";
    geminiModel: string;
    openaiModel: string;
    geminiKeyConfigured: boolean;
    openaiKeyConfigured: boolean;
    geminiSecretReference: string | null;
    openaiSecretReference: string | null;
    keySource: {
      gemini: "environment" | "reference" | "legacy-json" | "missing";
      openai: "environment" | "reference" | "legacy-json" | "missing";
    };
    secretSource: {
      gemini: "environment" | "reference" | "legacy-json" | "missing";
      openai: "environment" | "reference" | "legacy-json" | "missing";
    };
  };
  coverage: { areas: ServiceAreaSetting[] };
  pricing: {
    repairIssues: RepairIssueSetting[];
    customDevices: StaffDeviceSetting[];
    devicePricing: DevicePricingSetting[];
  };
}

export type StaffRoleId = "admin" | "technician" | "support" | "ai_operations_viewer" | "ai_operations_operator";
export type StaffPermissionId =
  | "staff.session.self.read"
  | "booking.staff.list"
  | "booking.staff.read"
  | "booking.assign"
  | "booking.status.update"
  | "repair_chat.staff.read"
  | "repair_chat.staff.reply"
  | "settings.read"
  | "settings.update"
  | "staff_user.list"
  | "staff_user.read"
  | "staff_user.create"
  | "staff_user.update"
  | "staff_user.disable"
  | "staff_user.roles.manage"
  | "staff_session.revoke"
  | "ai_operations.read"
  | "ai_operations.operate"
  | "service_identity.list"
  | "service_identity.read"
  | "service_identity.create"
  | "service_identity.update"
  | "service_identity.disable"
  | "service_identity.scopes.manage"
  | "service_credential.create"
  | "service_credential.rotate"
  | "service_credential.revoke"
  | "knowledge.read_internal"
  | "knowledge.create"
  | "knowledge.edit_draft"
  | "knowledge.submit_review"
  | "knowledge.review"
  | "knowledge.approve"
  | "knowledge.publish"
  | "knowledge.archive"
  | "knowledge.read_history";

export interface StaffPrincipal {
  id: string;
  email: string;
  displayName: string;
  roles: StaffRoleId[];
  permissions: StaffPermissionId[];
}

export interface StaffUserProjection {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  roles: StaffRoleId[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffRole {
  id: string;
  name: StaffRoleId;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export declare const staffRoleIdSchema: z.ZodType<StaffRoleId>;
export declare const staffPermissionIdSchema: z.ZodType<StaffPermissionId>;
export declare const staffEmailSchema: z.ZodType<string>;
export declare const staffLoginRequestSchema: z.ZodType<{ email: string; password: string }>;
export declare const staffPrincipalSchema: z.ZodType<StaffPrincipal>;
export declare const staffLoginResponseSchema: z.ZodType<{ staff: StaffPrincipal; expiresAt: string }>;
export declare const staffLogoutResponseSchema: z.ZodType<{ ok: true }>;
export declare const staffUserProjectionSchema: z.ZodType<StaffUserProjection>;
export declare const staffUserCreateRequestSchema: z.ZodType<{ email: string; displayName: string; password: string; roleIds: StaffRoleId[] }>;
export declare const staffUserUpdateRequestSchema: z.ZodType<{ email?: string; displayName?: string }>;
export declare const staffRoleAssignmentRequestSchema: z.ZodType<{ roleId: StaffRoleId }>;
export declare const staffUserResponseSchema: z.ZodType<{ user: StaffUserProjection }>;
export declare const staffUserListResponseSchema: z.ZodType<{ total: number; items: StaffUserProjection[] }>;
export declare const staffRoleSchema: z.ZodType<StaffRole>;
export declare const staffRoleListResponseSchema: z.ZodType<{ items: StaffRole[] }>;

export type KnowledgeLocale = "en" | "tr";
export type KnowledgeCategory = "structured_policy" | "approved_guidance" | "faq";
export type KnowledgeContentType = KnowledgeCategory;
export type KnowledgeVersionStatus = "draft" | "in_review" | "approved" | "published" | "rejected" | "archived";
export interface KnowledgeGuidanceContent {
  title?: string;
  summary?: string;
  question?: string;
  answer?: string;
  body?: string;
  disclaimer?: string;
  paragraphs?: string[];
  bullets?: string[];
  links?: Array<{ label: string; url: string }>;
}
export interface KnowledgeStructuredPolicyContent {
  kind: "service_methods" | "coverage_areas" | "opening_hours" | "service_availability" | "eligibility_constraints";
  items: Array<{ key: string; label: string; value: string | number | boolean | Array<string | number | boolean> }>;
}
export type KnowledgeContent = KnowledgeGuidanceContent | KnowledgeStructuredPolicyContent;
export interface KnowledgeVersionProjection {
  id: string;
  entryId: string;
  versionNumber: number;
  content: KnowledgeContent;
  contentHash: string;
  status: KnowledgeVersionStatus;
  createdByStaffUserId: string;
  reviewedByStaffUserId: string | null;
  approvedByStaffUserId: string | null;
  publishedByStaffUserId: string | null;
  archivedByStaffUserId: string | null;
  rejectionReason: string | null;
  internalReviewNote: string | null;
  effectiveAt: string;
  expiresAt: string | null;
  supersedesVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  submittedForReviewAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
}
export interface KnowledgeEntryProjection {
  id: string;
  knowledgeKey: string;
  category: KnowledgeCategory;
  contentType: KnowledgeContentType;
  locale: KnowledgeLocale;
  ownerStaffUserId: string;
  lifecycleStatus: "active" | "archived";
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  versions: KnowledgeVersionProjection[];
}
export declare const knowledgeKeySchema: z.ZodType<string>;
export declare const knowledgeContentSchema: z.ZodType<KnowledgeContent>;
export declare const knowledgeEntryResponseSchema: z.ZodType<{ entry: KnowledgeEntryProjection }>;
export declare const knowledgeEntryListResponseSchema: z.ZodType<{ total: number; items: KnowledgeEntryProjection[] }>;
export declare const knowledgeVersionListResponseSchema: z.ZodType<{ items: KnowledgeVersionProjection[] }>;

export type ServiceScopeId =
  | "catalog.read"
  | "repair_issue.read"
  | "estimate.create"
  | "booking.create"
  | "booking.read"
  | "booking.status.read"
  | "repair_chat.read"
  | "repair_chat.write";
export type ServiceCredentialStatus = "active" | "revoked" | "expired";

export interface ServiceCredentialMetadata {
  id: string;
  serviceIdentityId: string;
  tokenPrefix: string;
  status: ServiceCredentialStatus;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedByStaffUserId: string | null;
  revocationReason: string | null;
  expiredAt: string | null;
  rotatedFromCredentialId: string | null;
  createdByStaffUserId: string | null;
}

export interface ServiceIdentityProjection {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  scopes: ServiceScopeId[];
  createdAt: string;
  updatedAt: string;
  createdByStaffUserId: string | null;
  updatedByStaffUserId: string | null;
  disabledAt: string | null;
  disabledByStaffUserId: string | null;
  credentials?: ServiceCredentialMetadata[];
}

export interface ServicePrincipal {
  principalType: "service";
  serviceIdentityId: string;
  credentialId: string;
  name: string;
  scopes: ServiceScopeId[];
}

export declare const serviceScopeIdSchema: z.ZodType<ServiceScopeId>;
export declare const serviceCredentialStatusSchema: z.ZodType<ServiceCredentialStatus>;
export declare const serviceIdentityProjectionSchema: z.ZodType<ServiceIdentityProjection>;
export declare const serviceCredentialMetadataSchema: z.ZodType<ServiceCredentialMetadata>;

export interface AdminOverviewResponse {
  metrics: {
    total: number;
    active: number;
    pendingApproval: number;
    completed: number;
    cancelled: number;
    pipelineValue: number;
    currency: string;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  recent: StaffBooking[];
}

export interface BookingResponse {
  booking: PublicBooking;
  nextActions: string[];
}

export interface BookingProjectionResponse {
  booking: PublicBooking;
}

export interface StaffBookingResponse {
  booking: StaffBooking;
}

export interface StaffBookingListResponse {
  total: number;
  items: StaffBooking[];
}

export interface RepairIssueListResponse {
  items: PublicRepairIssue[];
}

export interface EstimateResponse {
  device: PublicDevice;
  estimate: Estimate;
}

export interface HealthStatus {
  ok: boolean;
  service: string;
  voiceProvider?: string;
  time: string;
}

export type ApprovedAgentToolName =
  | "search_device"
  | "list_issues"
  | "calculate_estimate"
  | "validate_service_area"
  | "create_booking"
  | "get_public_status";

export interface AgentToolContext {
  invocationId: string;
  conversationId: string;
  normalizedTurnId?: string;
  serviceIdentityId: string;
  locale?: string;
  requestId: string;
  confirmedOperation: boolean;
  idempotencyKey?: string;
}

export interface SearchDeviceRequest {
  query?: string;
  brand?: string;
  deviceType?: DeviceCategory;
  limit?: number;
}

export interface SearchDeviceResultItem {
  deviceId: string;
  displayName: string;
  brand: string;
  deviceType: DeviceCategory;
  supported: true;
}

export interface SearchDeviceResult {
  total: number;
  items: SearchDeviceResultItem[];
}

export interface ListIssuesRequest {
  deviceId?: string;
  deviceType?: DeviceCategory;
}

export interface ListIssuesResultItem {
  issueId: string;
  displayName: string;
  description: string | null;
  customerSelectable: true;
}

export interface ListIssuesResult {
  items: ListIssuesResultItem[];
}

export interface CalculateEstimateRequest {
  deviceId: string;
  issueIds: string[];
  serviceMode: ServiceMethod;
}

export interface CalculateEstimateResult {
  estimate: Estimate;
}

export interface ValidateServiceAreaRequest {
  query?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
  serviceMode: ServiceMethod;
}

export interface ValidateServiceAreaResult {
  eligible: boolean;
  serviceMode: ServiceMethod;
  reasonCode: "ELIGIBLE" | "INPUT_INVALID" | "SERVICE_UNAVAILABLE";
  coverageAreaLabel?: string;
}

export interface AgentToolBookingRequest {
  customer: {
    name: string;
    phone: string;
    email?: string;
  };
  deviceId: string;
  issueIds: string[];
  serviceMethod: ServiceMethod;
  postcode?: string;
  appointment?: Appointment | null;
  description?: string;
  photoIds?: string[];
}

export interface AgentToolBookingEstimateSummary {
  currency: string;
  minPrice: number;
  maxPrice: number;
  timeEstimate?: string;
  validUntil?: string | null;
  manualAssessmentRequired?: boolean;
}

export interface CreateBookingResult {
  bookingId: string;
  reference: string;
  status: BookingStatus;
  estimate: AgentToolBookingEstimateSummary;
  createdAt: string;
}

export interface PublicStatusRequest {
  reference: string;
}

export interface PublicStatusResult {
  found: boolean;
  publicStatus: BookingStatus | null;
  customerSafeMessageCode: string;
  lastUpdatedAt: string | null;
}

export interface AgentToolFailure {
  ok: false;
  tool: ApprovedAgentToolName | "unknown";
  error: {
    code: string;
    retryable: boolean;
    safeMessageKey?: string;
  };
  policyCodes: string[];
  requestId: string;
}

export type AgentToolSuccess<T> = {
  ok: true;
  tool: ApprovedAgentToolName;
  data: T;
  policyCodes: string[];
  requestId: string;
};

export type AgentToolResult<T> = AgentToolSuccess<T> | AgentToolFailure;

export declare const agentToolNameSchema: z.ZodType<ApprovedAgentToolName>;
export declare const agentToolContextSchema: z.ZodType<AgentToolContext>;
export declare const searchDeviceRequestSchema: z.ZodType<SearchDeviceRequest>;
export declare const searchDeviceResultSchema: z.ZodType<SearchDeviceResult>;
export declare const listIssuesRequestSchema: z.ZodType<ListIssuesRequest>;
export declare const listIssuesResultSchema: z.ZodType<ListIssuesResult>;
export declare const calculateEstimateRequestSchema: z.ZodType<CalculateEstimateRequest>;
export declare const calculateEstimateResultSchema: z.ZodType<CalculateEstimateResult>;
export declare const validateServiceAreaRequestSchema: z.ZodType<ValidateServiceAreaRequest>;
export declare const validateServiceAreaResultSchema: z.ZodType<ValidateServiceAreaResult>;
export declare const createBookingRequestSchema: z.ZodType<AgentToolBookingRequest>;
export declare const createBookingResultSchema: z.ZodType<CreateBookingResult>;
export declare const publicStatusRequestSchema: z.ZodType<PublicStatusRequest>;
export declare const publicStatusResultSchema: z.ZodType<PublicStatusResult>;
export declare const agentToolResultSchema: z.ZodType<AgentToolResult<unknown>>;

export type CustomerResponseWorkflowType = "booking" | "status" | "repair_guidance" | "escalation_follow_up" | "conversation";
export type CustomerResponseChannel = "whatsapp" | "telegram";
export type CustomerResponseStatus = "queued" | "existing";
export type CustomerResponseInteractiveCapability = "none" | "numbered_text";
export type CustomerResponseDirective = Record<string, unknown>;
export type SupportedCustomerLocale = "en" | "tr";
export type CustomerLanguageConfidence = "explicit" | "strong" | "weak" | "ambiguous" | "fallback";
export type CustomerLanguageReasonCode =
  | "EXPLICIT_ENGLISH_REQUEST"
  | "EXPLICIT_TURKISH_REQUEST"
  | "CURRENT_TURN_ENGLISH"
  | "CURRENT_TURN_TURKISH"
  | "ESTABLISHED_CONVERSATION_LOCALE"
  | "MIXED_PRESERVE_ESTABLISHED"
  | "AMBIGUOUS_PRESERVE_ESTABLISHED"
  | "TRUSTED_TRANSCRIPT_LOCALE"
  | "UNSUPPORTED_LANGUAGE_FALLBACK"
  | "NO_LANGUAGE_SIGNAL_FALLBACK";

export interface CustomerLanguagePolicyResult {
  locale: SupportedCustomerLocale;
  confidence: CustomerLanguageConfidence;
  changed: boolean;
  reasonCode: CustomerLanguageReasonCode;
  policyVersion: "customer-language-policy-v1";
}

export interface CustomerLanguagePolicyInput {
  establishedLocale?: SupportedCustomerLocale | null;
  explicitLocale?: SupportedCustomerLocale | null;
  authoredTexts?: string[];
  authoredCaptions?: string[];
  trustedTranscriptLocale?: SupportedCustomerLocale | null;
}

export interface NormalizedTurnCustomerLanguage {
  locale: SupportedCustomerLocale;
  confidence: CustomerLanguageConfidence;
  reasonCode: CustomerLanguageReasonCode;
  policyVersion: "customer-language-policy-v1";
}

export interface ConversationLanguageState {
  conversationId: string;
  locale: SupportedCustomerLocale;
  policyVersion: "customer-language-policy-v1";
  updatedAt: string;
}

export interface ConversationLanguageUpdate {
  conversationId: string;
  normalizedTurnId?: string;
  expectedUpdatedAt: string;
  locale: SupportedCustomerLocale;
  policyVersion: "customer-language-policy-v1";
  now: string;
}

export interface CustomerResponseRequest {
  responseRequestId: string;
  conversationId: string;
  normalizedTurnId?: string;
  workflowType: CustomerResponseWorkflowType;
  workflowId: string;
  workflowVersion: number;
  directive: CustomerResponseDirective;
  locale: KnowledgeLocale;
  languagePolicyVersion: "customer-language-policy-v1";
  channel: CustomerResponseChannel;
  createdAt: string;
}

export interface CustomerResponseProvenance {
  workflowType: CustomerResponseWorkflowType;
  workflowId: string;
  workflowVersion: number;
  directive: string;
  templateKey: string;
  templateVersion: string;
  locale: KnowledgeLocale;
  languagePolicyVersion: "customer-language-policy-v1";
  responseFlowVersion: string;
}

export interface CustomerResponseSafeChoice {
  id: string;
  label: string;
}

export interface QueueCustomerResponseCommand {
  responseId: string;
  responseRequestId: string;
  conversationId: string;
  normalizedTurnId?: string;
  idempotencyKey: string;
  channel: CustomerResponseChannel;
  content: {
    type: "text";
    text: string;
    choices?: CustomerResponseSafeChoice[];
  };
  provenance: CustomerResponseProvenance;
}

export interface CustomerResponseSafeVariables {
  deviceDisplayName?: string;
  issueDisplayNames?: string[];
  serviceModeLabel?: string;
  estimateDisplay?: string;
  currency?: string;
  maskedPhone?: string;
  schedulePreference?: string;
  bookingReference?: string;
  publicStatusLabel?: string;
  lastUpdatedDisplay?: string;
  candidateLabels?: string;
  reviewSummary?: string;
  approvedGuidanceText?: string;
  approvedSafetyText?: string;
  approvedNextStep?: string;
  dialogueText?: string;
}

export interface CustomerResponseResult {
  responseId: string;
  responseRequestId: string;
  workflowType: CustomerResponseWorkflowType;
  directiveType: string;
  templateKey: string;
  templateVersion: string;
  locale: KnowledgeLocale;
  languagePolicyVersion: "customer-language-policy-v1";
  renderedLength: number;
  outboxMessageId: string;
  status: CustomerResponseStatus;
  idempotencyKey: string;
  policyCodes: string[];
}

export interface CustomerResponseTemplateDeclaration {
  key: string;
  workflowType: CustomerResponseWorkflowType;
  directive: string;
  locale: KnowledgeLocale;
  version: string;
  allowedVariables: string[];
  maxChars: number;
  maxLines: number;
  sensitivity: "customer_safe" | "personal_customer_safe" | "safety_sensitive";
  interactiveCapability: CustomerResponseInteractiveCapability;
  fallback: "safe_failure" | "locale_fallback";
  text: string;
}

export declare const CUSTOMER_RESPONSE_FLOW_VERSION: string;
export declare const CUSTOMER_RESPONSE_TEMPLATE_VERSION: string;
export declare const CUSTOMER_RESPONSE_DIRECTIVES: Readonly<Record<CustomerResponseWorkflowType, readonly string[]>>;
export declare const customerResponseRequestSchema: z.ZodType<CustomerResponseRequest>;
export declare const customerResponseProvenanceSchema: z.ZodType<CustomerResponseProvenance>;
export declare const customerResponseSafeChoiceSchema: z.ZodType<CustomerResponseSafeChoice>;
export declare const queueCustomerResponseCommandSchema: z.ZodType<QueueCustomerResponseCommand>;
export declare const customerResponseSafeVariablesSchema: z.ZodType<CustomerResponseSafeVariables>;
export declare const customerResponseResultSchema: z.ZodType<CustomerResponseResult>;
export declare const customerResponseTemplateDeclarationSchema: z.ZodType<CustomerResponseTemplateDeclaration>;
export declare function validateCustomerResponseRequest(value: unknown): CustomerResponseRequest;
export declare function validateQueueCustomerResponseCommand(value: unknown): QueueCustomerResponseCommand;
export declare function validateCustomerResponseResult(value: unknown): CustomerResponseResult;
export declare function validateCustomerResponseTemplateDeclaration(value: unknown): CustomerResponseTemplateDeclaration;

export type AgentVersionUsage = "used" | "not_used" | "legacy_unknown";
export type AgentModelResolution = "exact" | "configured_alias" | "provider_unreported" | "not_used" | "legacy_unknown";
export interface AgentGraphVersionMetadata { usage: "used"; name: string; version: string; }
export interface AgentGraphVersionNotUsed { usage: "not_used" | "legacy_unknown"; name: null; version: null; }
export type AgentGraphVersion = AgentGraphVersionMetadata | AgentGraphVersionNotUsed;
export interface AgentPromptVersionMetadata { usage: "used"; key: string; version: string; }
export interface AgentPromptVersionNotUsed { usage: "not_used" | "legacy_unknown"; key: null; version: null; }
export type AgentPromptVersion = AgentPromptVersionMetadata | AgentPromptVersionNotUsed;
export interface AgentModelVersionUsed {
  usage: "used";
  provider: string | null;
  configuredModel: string | null;
  resolvedModel: string | null;
  resolution: "exact" | "configured_alias" | "provider_unreported";
}
export interface AgentModelVersionNotUsed {
  usage: "not_used" | "legacy_unknown";
  provider: null;
  configuredModel: null;
  resolvedModel: null;
  resolution: "not_used" | "legacy_unknown";
}
export type AgentModelVersion = AgentModelVersionUsed | AgentModelVersionNotUsed;
export interface AgentResponseTemplateVersionMetadata { usage: "used"; key: string; version: string; }
export interface AgentResponseTemplateVersionNotUsed { usage: "not_used" | "legacy_unknown"; key: null; version: null; }
export type AgentResponseTemplateVersion = AgentResponseTemplateVersionMetadata | AgentResponseTemplateVersionNotUsed;
export interface AgentVersionMetadata {
  schemaVersion: "agent-behavior-version-metadata-v1";
  releaseVersion: string | "legacy_unknown";
  graph: AgentGraphVersion;
  prompt: AgentPromptVersion;
  model: AgentModelVersion;
  responseTemplate: AgentResponseTemplateVersion;
  responseFlowVersion: string;
  languagePolicyVersion: string;
}
export declare const AGENT_BEHAVIOR_VERSION_METADATA_SCHEMA_VERSION: "agent-behavior-version-metadata-v1";
export declare const AGENT_VERSION_USAGE: readonly AgentVersionUsage[];
export declare const AGENT_MODEL_RESOLUTIONS: readonly AgentModelResolution[];
export declare const agentVersionMetadataSchema: z.ZodType<AgentVersionMetadata>;
export declare function validateAgentVersionMetadata(value: unknown): AgentVersionMetadata;
export declare function validateNewAgentVersionMetadata(value: unknown): AgentVersionMetadata;
export declare function validateAgentReleaseVersion(value: unknown): string;
export declare function createLegacyUnknownAgentVersionMetadata(): AgentVersionMetadata;
export declare function createDeterministicCustomerResponseVersionMetadata(value: {
  releaseVersion: string;
  templateKey: string;
  templateVersion: string;
  responseFlowVersion: string;
  languagePolicyVersion: string;
}): AgentVersionMetadata;
export declare function serializeAgentVersionMetadata(value: unknown): string;

export type LocalRunStatus = "running" | "completed" | "failed" | "aborted";
export type LocalRunChannel = "whatsapp" | "telegram";
export type LocalRunRoute = "customer_response" | "agent_graph";
export type LocalRunWorkflowType = CustomerResponseWorkflowType;
export type LocalRunDirective = string;
export type LocalRunOutcomeCode = "RESPONSE_QUEUED" | "RESPONSE_EXISTING" | "NO_RESPONSE" | "RUN_ABORTED";
export type LocalRunErrorCode = string;
export interface LocalRunRecord {
  schemaVersion: "local-run-record-v1";
  runId: string;
  conversationId: string;
  sourceTurnId: string | null;
  processingBatchId: string | null;
  invocationId: string | null;
  responseRequestId: string | null;
  responseId: string | null;
  outboxMessageId: string | null;
  idempotencyKey: string;
  channel: LocalRunChannel;
  workflowType: LocalRunWorkflowType;
  workflowId: string;
  workflowVersion: number;
  route: LocalRunRoute;
  directive: LocalRunDirective;
  status: LocalRunStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  outcomeCode: LocalRunOutcomeCode | null;
  errorCode: LocalRunErrorCode | null;
  errorCategory: ErrorEnvelope["error"]["category"] | null;
  retryable: boolean | null;
  policyCodes: string[];
  nodePath: string[];
  versionMetadata: AgentVersionMetadata;
  createdAt: string;
  updatedAt: string;
}
export interface LocalRunStartCommand {
  conversationId: string;
  sourceTurnId?: string | null;
  processingBatchId?: string | null;
  invocationId?: string | null;
  responseRequestId?: string | null;
  responseId?: string | null;
  outboxMessageId?: string | null;
  channel: LocalRunChannel;
  workflowType: LocalRunWorkflowType;
  workflowId: string;
  workflowVersion: number;
  route: LocalRunRoute;
  directive: LocalRunDirective;
  policyCodes?: string[];
  nodePath?: string[];
  versionMetadata: AgentVersionMetadata;
}
export interface LocalRunCompleteCommand {
  runId: string;
  responseRequestId?: string | null;
  responseId?: string | null;
  outboxMessageId?: string | null;
  outcomeCode: LocalRunOutcomeCode;
}
export interface LocalRunFailureCommand {
  runId: string;
  errorCode: LocalRunErrorCode;
  errorCategory: ErrorEnvelope["error"]["category"];
  retryable: boolean;
}
export interface LocalRunAbortCommand { runId: string; }
export declare const LOCAL_RUN_SCHEMA_VERSION: "local-run-record-v1";
export declare const LOCAL_RUN_STATUSES: readonly LocalRunStatus[];
export declare const LOCAL_RUN_CHANNELS: readonly LocalRunChannel[];
export declare const LOCAL_RUN_ROUTES: readonly LocalRunRoute[];
export declare const LOCAL_RUN_WORKFLOW_TYPES: readonly LocalRunWorkflowType[];
export declare const LOCAL_RUN_DIRECTIVES: readonly string[];
export declare const LOCAL_RUN_OUTCOME_CODES: readonly LocalRunOutcomeCode[];
export declare const LOCAL_RUN_ERROR_CODES: readonly string[];
export declare const localRunRecordSchema: z.ZodType<LocalRunRecord>;
export declare const localRunStartCommandSchema: z.ZodType<LocalRunStartCommand>;
export declare const localRunCompleteCommandSchema: z.ZodType<LocalRunCompleteCommand>;
export declare const localRunFailureCommandSchema: z.ZodType<LocalRunFailureCommand>;
export declare const localRunAbortCommandSchema: z.ZodType<LocalRunAbortCommand>;
export declare function deriveLocalRunIdempotencyKey(value: unknown): string;
export declare function validateLocalRunRecord(value: unknown): LocalRunRecord;
export declare function validateLocalRunStartCommand(value: unknown): LocalRunStartCommand;
export declare function validateLocalRunCompleteCommand(value: unknown): LocalRunCompleteCommand;
export declare function validateLocalRunFailureCommand(value: unknown): LocalRunFailureCommand;
export declare function validateLocalRunAbortCommand(value: unknown): LocalRunAbortCommand;

export type EscalationFollowUpAction = "pending_follow_up" | "answer_delivery_in_progress" | "no_follow_up";
export type EscalationFollowUpResponseKey =
  | "ESCALATION_PENDING_PROCESSING"
  | "ESCALATION_PENDING_ADMIN"
  | "ESCALATION_ANSWER_PROCESSING"
  | "ESCALATION_ANSWER_DELIVERY_PENDING";
export type EscalationFollowUpActiveState = "pending" | "notified" | "answered" | "delivery_pending";
export type EscalationFollowUpTicketState = EscalationFollowUpActiveState | "completed" | "cancelled" | "expired" | "failed";
export interface EscalationFollowUpDirective {
  action: EscalationFollowUpAction;
  ticketId: string;
  conversationId: string;
  ticketState: EscalationFollowUpActiveState;
  stateVersion: number;
  responseKey: EscalationFollowUpResponseKey;
  locale: "en" | "tr";
  schemaVersion: "escalation-follow-up-v1";
}
export interface EscalationFollowUpInput {
  conversationId: string;
  sourceTurnId: string;
  locale: "en" | "tr";
  deduplicationResult: TicketDeduplicationResult;
}
export interface EscalationFollowUpTicketProjection {
  ticketId: string;
  conversationId: string;
  status: EscalationFollowUpTicketState;
  stateVersion: number;
}
export interface EscalationFollowUpResult {
  followUpVersion: "escalation-follow-up-v1";
  matchedExistingTicket: boolean;
  action: EscalationFollowUpAction;
  ticket: EscalationFollowUpTicketProjection | null;
  directive: EscalationFollowUpDirective | null;
  nextStep: "complete_current_run" | "continue_workflow" | "safe_failure";
  errorCode: string | null;
}
export declare const escalationFollowUpInputSchema: z.ZodType<EscalationFollowUpInput>;
export declare const escalationFollowUpDirectiveSchema: z.ZodType<EscalationFollowUpDirective>;
export declare const escalationFollowUpResultSchema: z.ZodType<EscalationFollowUpResult>;
export declare function validateEscalationFollowUpInput(value: unknown): EscalationFollowUpInput;
export declare function validateEscalationFollowUpDirective(value: unknown): EscalationFollowUpDirective;
export declare function validateEscalationFollowUpResult(value: unknown): EscalationFollowUpResult;
export declare function createEscalationFollowUpDirective(value: unknown): EscalationFollowUpDirective;

export type EscalationQueueProjectionVersion = "escalation-queue-v1";
export type EscalationQueueCategory = "unknown" | "human_help" | "unsupported";
export type EscalationQueueStatus = "pending" | "notified" | "answered" | "delivery_pending" | "completed" | "cancelled" | "expired" | "failed";
export type EscalationQueueSort = "oldest_first" | "newest_first";
export type EscalationQueueDeliveryState = "not_started" | "pending" | "sent" | "failed";
export type EscalationQueueAgeBucket = "under_1h" | "1_to_4h" | "4_to_24h" | "over_24h";

export interface EscalationQueueRequest {
  limit: number;
  cursor: string | null;
  statuses: EscalationQueueStatus[];
  categories: EscalationQueueCategory[];
  locale: "en" | "tr" | null;
  createdFrom: string | null;
  createdTo: string | null;
  hasAnswer: boolean | null;
  deliveryState: EscalationQueueDeliveryState | null;
  sort: EscalationQueueSort;
}

export interface EscalationQueueItem {
  ticketId: string;
  conversationId: string;
  category: EscalationQueueCategory;
  status: EscalationQueueStatus;
  locale: "en" | "tr" | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  notification: {
    initialSent: boolean;
    initialSentAt: string | null;
    reminderCount: number;
    lastReminderAt: string | null;
  };
  answer: {
    present: boolean;
    answeredAt: string | null;
  };
  delivery: {
    state: EscalationQueueDeliveryState;
    completedAt: string | null;
  };
  timing: {
    ageBucket: EscalationQueueAgeBucket;
    expired: boolean;
  };
}

export interface EscalationQueueSummary {
  total: number;
  byStatus: Record<EscalationQueueStatus, number>;
}

export interface EscalationQueueResponse {
  projectionVersion: EscalationQueueProjectionVersion;
  items: EscalationQueueItem[];
  nextCursor: string | null;
  hasMore: boolean;
  summary?: EscalationQueueSummary;
}

export declare const ESCALATION_QUEUE_PROJECTION_VERSION: EscalationQueueProjectionVersion;
export declare const ESCALATION_QUEUE_DEFAULT_STATUSES: readonly EscalationQueueStatus[];
export declare const ESCALATION_QUEUE_MAX_PAGE_SIZE: 100;
export declare const ESCALATION_QUEUE_MAX_CURSOR_CHARS: 2048;
export declare const ESCALATION_QUEUE_SORTS: readonly EscalationQueueSort[];
export declare const ESCALATION_QUEUE_DELIVERY_STATES: readonly EscalationQueueDeliveryState[];
export declare const ESCALATION_QUEUE_AGE_BUCKETS: readonly EscalationQueueAgeBucket[];
export declare const escalationQueueRequestSchema: z.ZodType<EscalationQueueRequest>;
export declare const escalationQueueItemSchema: z.ZodType<EscalationQueueItem>;
export declare const escalationQueueSummarySchema: z.ZodType<EscalationQueueSummary | undefined>;
export declare const escalationQueueResponseSchema: z.ZodType<EscalationQueueResponse>;
export declare function validateEscalationQueueRequest(value: unknown): EscalationQueueRequest;
export declare function validateEscalationQueueResponse(value: unknown): EscalationQueueResponse;
export declare function safeParseEscalationQueueSearchParams(value: URLSearchParams):
  | { success: true; data: EscalationQueueRequest }
  | { success: false; error: unknown };

export type NormalizedPartType =
  | "text"
  | "voice"
  | "image"
  | "document"
  | "audio"
  | "video"
  | "location"
  | "contact"
  | "sticker"
  | "reaction"
  | "system"
  | "unknown";

export declare const NORMALIZED_PART_TYPES: readonly NormalizedPartType[];
export declare const NORMALIZED_CHANNELS: readonly NormalizedChannel[];
export declare const MAX_NORMALIZED_PARTS: number;
export declare const MAX_METADATA_KEYS: number;
export declare const MAX_METADATA_BYTES: number;
export type NormalizedChannel = "whatsapp" | "telegram" | "web";
export type NormalizedMetadataValue = string | boolean | number | null;
export type NormalizedMetadata = Record<string, NormalizedMetadataValue>;

export interface NormalizedReplyReference {
  messageId: string;
  turnId?: string;
  partId?: string;
}

export interface NormalizedTurnPartBase {
  id: string;
  type: NormalizedPartType;
  sequence: number;
  arrivalOrder: number;
  arrivedAt: string;
  replyReference: NormalizedReplyReference | null;
  metadata: NormalizedMetadata;
}

export type NormalizedTurnPart =
  | (NormalizedTurnPartBase & { type: "text"; text: string })
  | (NormalizedTurnPartBase & { type: "voice"; mediaReference: string; mimeType: string; size: number; duration: number | null })
  | (NormalizedTurnPartBase & { type: "image"; mediaReference: string; mimeType: string; size: number; width: number | null; height: number | null; caption: string | null })
  | (NormalizedTurnPartBase & { type: "document"; mediaReference: string; mimeType: string; size: number; filename: string; caption: string | null })
  | (NormalizedTurnPartBase & { type: "audio"; mediaReference: string; mimeType: string; size: number; duration: number | null })
  | (NormalizedTurnPartBase & { type: "video"; mediaReference: string; mimeType: string; size: number; duration: number | null; caption: string | null })
  | (NormalizedTurnPartBase & { type: "location"; latitude: number; longitude: number })
  | (NormalizedTurnPartBase & { type: "contact"; displayName: string })
  | (NormalizedTurnPartBase & { type: "sticker"; mediaReference: string; mimeType: string; size: number; emoji: string | null })
  | (NormalizedTurnPartBase & { type: "reaction"; emoji: string })
  | (NormalizedTurnPartBase & { type: "system"; code: string })
  | (NormalizedTurnPartBase & { type: "unknown"; mediaReference: string | null; mimeType: string | null; size: number | null });

export interface NormalizedTurn {
  id: string;
  conversationId: string;
  processingBatchId: string;
  parts: NormalizedTurnPart[];
  createdAt: string;
  replyReference: NormalizedReplyReference | null;
  languageHint: string | null;
  customerLanguage?: NormalizedTurnCustomerLanguage;
  channel: NormalizedChannel;
  metadata: NormalizedMetadata;
}

export declare const normalizedMetadataSchema: z.ZodType<NormalizedMetadata>;
export declare const normalizedReplyReferenceSchema: z.ZodType<NormalizedReplyReference>;
export declare const normalizedMimeTypeSchema: z.ZodType<string>;
export declare const normalizedTurnPartSchema: z.ZodType<NormalizedTurnPart>;
export declare const normalizedTurnSchema: z.ZodType<NormalizedTurn>;
export declare const SUPPORTED_CUSTOMER_LOCALES: readonly SupportedCustomerLocale[];
export declare const CUSTOMER_LANGUAGE_POLICY_VERSION: "customer-language-policy-v1";
export declare const supportedCustomerLocaleSchema: z.ZodType<SupportedCustomerLocale>;
export declare const customerLanguageConfidenceSchema: z.ZodType<CustomerLanguageConfidence>;
export declare const customerLanguageReasonCodeSchema: z.ZodType<CustomerLanguageReasonCode>;
export declare const languagePolicyInputSchema: z.ZodType<CustomerLanguagePolicyInput>;
export declare const languagePolicyResultSchema: z.ZodType<CustomerLanguagePolicyResult>;
export declare const normalizedTurnCustomerLanguageSchema: z.ZodType<NormalizedTurnCustomerLanguage>;
export declare const conversationLanguageStateSchema: z.ZodType<ConversationLanguageState>;
export declare const conversationLanguageUpdateSchema: z.ZodType<ConversationLanguageUpdate>;
export declare function validateLanguagePolicyInput(value: unknown): CustomerLanguagePolicyInput;
export declare function validateLanguagePolicyResult(value: unknown): CustomerLanguagePolicyResult;
export declare function validateNormalizedTurnCustomerLanguage(value: unknown): NormalizedTurnCustomerLanguage;
export declare function validateConversationLanguageState(value: unknown): ConversationLanguageState;
export declare const normalizedMessageInputSchema: z.ZodType<{
  turnId: string;
  conversationId: string;
  processingBatchId: string;
  channel: NormalizedChannel;
  createdAt?: string;
  replyReference?: NormalizedReplyReference | null;
  languageHint?: string | null;
  metadata: NormalizedMetadata;
  part: NormalizedTurnPart;
}>;
export declare function normalizeInboundMessage(input: unknown): NormalizedTurn;
export declare function normalizeInboundMessages(inputs: unknown): NormalizedTurn[];

export type ApprovedIntent = "booking" | "status" | "repair_guidance" | "human_help" | "unknown";
export type IntentClassifierSource = "rule" | "model" | "fallback";
export type IntentReasonCode =
  | "EMPTY_INPUT"
  | "CONTENT_UNUSABLE"
  | "EXPLICIT_HUMAN_REQUEST"
  | "EXPLICIT_STATUS_REQUEST"
  | "EXPLICIT_BOOKING_REQUEST"
  | "REPAIR_GUIDANCE_REQUEST"
  | "BOOKING_LANGUAGE"
  | "GENERATED_CONTENT_UNTRUSTED"
  | "MULTIMODAL_CONTENT"
  | "UNSUPPORTED_MEDIA"
  | "PROMPT_INJECTION"
  | "MODEL_CLASSIFIED"
  | "MODEL_CONFIDENCE_LOW"
  | "AMBIGUOUS_INTENT"
  | "PROVIDER_UNCONFIGURED"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_OUTPUT_INVALID"
  | "UNSUPPORTED_LANGUAGE"
  | "CLASSIFIER_DISABLED"
  | "SAFE_FALLBACK"
  | "CUSTOMER_FRUSTRATION"
  | "SAFETY_CONCERN"
  | "SECURITY_BOUNDARY"
  | "UNSUPPORTED_QUESTION"
  | "INSUFFICIENT_SIGNAL"
  | "MALFORMED_INPUT";
export type IntentClassifierContentKind =
  | "text"
  | "caption"
  | "voice_transcript"
  | "image_description"
  | "document_metadata"
  | "unknown";

export interface IntentClassifierContent {
  kind: IntentClassifierContentKind;
  content?: string;
  sourceMessageId: string;
  generated: boolean;
}

export interface IntentClassifierInput {
  normalizedTurnId: string;
  languageHint: string | null;
  orderedContent: IntentClassifierContent[];
}

export interface IntentClassificationCandidate {
  intent: ApprovedIntent;
  confidence: number;
}

export interface IntentClassifierProviderResult {
  intent: ApprovedIntent;
  confidence: number;
  reasonCodes: IntentReasonCode[];
  candidates?: IntentClassificationCandidate[];
  provider?: string;
  model?: string;
}

export interface IntentClassifierResult {
  intent: ApprovedIntent;
  confidence: number;
  source: IntentClassifierSource;
  requiresClarification: boolean;
  reasonCodes: IntentReasonCode[];
  classifierVersion: string;
  provider?: string;
  model?: string;
  policyVersion: string;
}

export declare const APPROVED_INTENTS: readonly ApprovedIntent[];
export declare const INTENT_SOURCES: readonly IntentClassifierSource[];
export declare const INTENT_CONTENT_KINDS: readonly IntentClassifierContentKind[];
export declare const INTENT_REASON_CODES: readonly string[];
export declare const INTENT_CLASSIFIER_VERSION: string;
export declare const INTENT_POLICY_VERSION: string;
export declare const intentClassifierContentSchema: z.ZodType<IntentClassifierContent>;
export declare const intentClassifierInputSchema: z.ZodType<IntentClassifierInput>;
export declare const intentClassificationCandidateSchema: z.ZodType<IntentClassificationCandidate>;
export declare const intentClassifierProviderResultSchema: z.ZodType<IntentClassifierProviderResult>;
export declare const intentClassifierResultSchema: z.ZodType<IntentClassifierResult>;
export declare function isApprovedIntent(value: unknown): value is ApprovedIntent;
export declare function validateIntentClassifierInput(value: unknown): IntentClassifierInput;
export declare function validateIntentClassifierResult(value: unknown): IntentClassifierResult;

export type BookingWorkflowStatus =
  | "collecting"
  | "awaiting_clarification"
  | "awaiting_confirmation"
  | "creating_booking"
  | "completed"
  | "cancelled"
  | "failed";
export type BookingNextAction =
  | "ASK_DEVICE"
  | "ASK_DEVICE_DISAMBIGUATION"
  | "ASK_ISSUE"
  | "ASK_SERVICE_MODE"
  | "ASK_POSTCODE"
  | "ASK_CUSTOMER_NAME"
  | "ASK_PHONE"
  | "ASK_EMAIL"
  | "ASK_SCHEDULE"
  | "SHOW_ESTIMATE"
  | "SHOW_BOOKING_REVIEW"
  | "ASK_CONFIRMATION"
  | "BOOKING_CREATED"
  | "BOOKING_ALREADY_CREATED"
  | "BOOKING_CANCELLED"
  | "SERVICE_AREA_UNAVAILABLE"
  | "SAFE_FAILURE";
export type BookingFieldSource =
  | "customer_explicit"
  | "trusted_channel_context"
  | "tool_result"
  | "system_default";
export interface BookingFieldSourceRecord {
  source: BookingFieldSource;
  turnId?: string;
  recordedAt: string;
}
export declare const BOOKING_FLOW_VERSION: string;
export declare const BOOKING_WORKFLOW_STATUSES: readonly BookingWorkflowStatus[];
export declare const BOOKING_NEXT_ACTIONS: readonly BookingNextAction[];
export declare const BOOKING_INTERNAL_STEPS: readonly string[];
export declare const BOOKING_FIELD_NAMES: readonly string[];
export declare const BOOKING_FIELD_SOURCES: readonly BookingFieldSource[];
export declare const bookingWorkflowStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDirectiveSchema: z.ZodType<Record<string, unknown>>;
export declare const trustedBookingConfirmationSchema: z.ZodType<Record<string, unknown>>;
export declare function validateBookingWorkflowState(value: unknown): Record<string, unknown>;
export declare function validateBookingDirective(value: unknown): Record<string, unknown>;
export declare function validateTrustedBookingConfirmation(value: unknown): Record<string, unknown>;

export type BookingDraftStatus = "active" | "paused" | "expired" | "completed" | "cancelled";
export type BookingDraftWorkflowType = "booking";
export interface BookingDraftRecord {
  draftId: string;
  conversationId: string;
  workflowId: string;
  workflowType: BookingDraftWorkflowType;
  status: BookingDraftStatus;
  draftSchemaVersion: "booking-draft-v1";
  workflowVersion: string;
  draftVersion: number;
  fieldState: Record<string, unknown>;
  authorityState: Record<string, unknown>;
  reviewState: Record<string, unknown>;
  confirmationState: Record<string, unknown>;
  lifecycleState: Record<string, unknown>;
  correctionState: Record<string, unknown>;
  workflowState: Record<string, unknown>;
  lastNormalizedTurnId: string | null;
  lastExtractionVersion: string | null;
  requiredFieldEvaluationVersion: number | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  expiresAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  restartedFromDraftId: string | null;
}
export declare const BOOKING_DRAFT_SCHEMA_VERSION: "booking-draft-v1";
export declare const BOOKING_DRAFT_WORKFLOW_TYPE: "booking";
export declare const BOOKING_DRAFT_STATUSES: readonly BookingDraftStatus[];
export declare const BOOKING_DRAFT_MAX_STATE_BYTES: number;
export declare const bookingDraftFieldStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDraftAuthorityStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDraftReviewStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingCorrectionStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDraftStateSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDraftRecordSchema: z.ZodType<BookingDraftRecord>;
export declare function deriveBookingDraftStatus(value: unknown): BookingDraftStatus;
export declare function buildBookingDraftState(value: unknown): Record<string, unknown>;
export declare function serializeBookingDraftState(value: unknown, options?: { maxBytes?: number }): string;
export declare function validateBookingDraftState(value: unknown): Record<string, unknown>;
export declare function validateBookingDraftRecord(value: unknown): BookingDraftRecord;

export type BookingDraftLifecycleAction = "pause" | "resume" | "cancel" | "restart";
export type BookingDraftLifecycleEvent = BookingDraftLifecycleAction | "expire";
export declare const BOOKING_DRAFT_LIFECYCLE_VERSION: "booking-draft-lifecycle-v1";
export declare const BOOKING_DRAFT_LIFECYCLE_ACTIONS: readonly BookingDraftLifecycleAction[];
export declare const BOOKING_DRAFT_LIFECYCLE_EVENTS: readonly BookingDraftLifecycleEvent[];
export declare const BOOKING_DRAFT_LIFECYCLE_STATUSES: readonly BookingDraftStatus[];
export declare const BOOKING_DRAFT_LIFECYCLE_TRANSITIONS: Record<string, Record<string, string>>;
export declare const bookingDraftLifecycleCommandSchema: z.ZodType<Record<string, unknown>>;
export declare const bookingDraftLifecycleEventSchema: z.ZodType<Record<string, unknown>>;
export interface BookingDraftLifecycleResult {
  action: BookingDraftLifecycleAction;
  previousStatus: BookingDraftStatus;
  currentStatus: BookingDraftStatus;
  previousDraftId: string;
  currentDraftId: string;
  previousDraftVersion: number;
  currentDraftVersion: number;
  changed: boolean;
  duplicate: boolean;
  createdNewDraft: boolean;
  lifecycleStatus: BookingDraftStatus;
  nextCustomerField: RequiredFieldName | null;
  nextSystemAction: RequiredFieldSystemAction;
  requiredFieldEvaluation?: RequiredFieldResult;
}
export declare const bookingDraftLifecycleResultSchema: z.ZodType<BookingDraftLifecycleResult>;
export declare const bookingDraftLifecycleStateSchema: z.ZodType<Record<string, unknown>>;
export declare function createEmptyBookingDraftLifecycleState(): Record<string, unknown>;
export declare function lifecycleTargetFor(status: string, action: string): string | null;
export declare function validateBookingDraftLifecycleStatus(value: unknown): BookingDraftStatus;

export type BookingCorrectionField =
  | "device" | "issues" | "service_mode" | "postcode" | "customer_name" | "phone" | "email"
  | "address" | "requested_date" | "requested_window";
export type BookingCorrectionOperation = "replace" | "clear" | "add" | "remove";
export interface BookingCorrectionItem {
  field: BookingCorrectionField;
  operation: BookingCorrectionOperation;
  candidate: Record<string, unknown> | null;
  targetEvidence: "current_workflow_field";
  sourceParts: string[];
  confidence: string;
  source: "customer_explicit";
}
export interface ApplyBookingCorrectionCommand {
  conversationId: string;
  draftId: string;
  expectedDraftVersion: number;
  normalizedTurnId: string;
  correction?: BookingCorrectionItem;
  corrections?: BookingCorrectionItem[];
  now: string;
}
export declare const BOOKING_CORRECTION_VERSION: "booking-correction-v1";
export declare const BOOKING_INVALIDATION_MATRIX_VERSION: "booking-invalidation-v1";
export declare const BOOKING_CORRECTION_STATE_VERSION: "booking-correction-state-v1";
export declare const BOOKING_CORRECTION_FIELDS: readonly BookingCorrectionField[];
export declare const BOOKING_CORRECTION_OPERATIONS: readonly BookingCorrectionOperation[];
export declare const BOOKING_INVALIDATION_RULES: Readonly<Record<BookingCorrectionField, readonly string[]>>;
export declare const bookingCorrectionItemSchema: z.ZodType<BookingCorrectionItem>;
export declare const applyBookingCorrectionCommandSchema: z.ZodType<ApplyBookingCorrectionCommand>;
export declare const bookingCorrectionResultSchema: z.ZodType<Record<string, unknown>>;
export declare function getBookingInvalidationTargets(fields?: BookingCorrectionField[]): string[];
export declare function normalizeBookingCorrectionItems(command: ApplyBookingCorrectionCommand): BookingCorrectionItem[];
export declare function correctionItemFromStructuredExtraction(value: unknown): BookingCorrectionItem;

export type StatusWorkflowStatus =
  | "collecting"
  | "awaiting_reference"
  | "awaiting_verification"
  | "looking_up"
  | "completed"
  | "not_verified"
  | "cancelled"
  | "failed"
  | "expired";
export type StatusNextAction =
  | "ASK_STATUS_REFERENCE"
  | "ASK_STATUS_VERIFICATION"
  | "CLARIFY_STATUS_REFERENCE"
  | "STATUS_LOOKUP_IN_PROGRESS"
  | "SHOW_PUBLIC_STATUS"
  | "STATUS_LOOKUP_NOT_VERIFIED"
  | "STATUS_LOOKUP_UNAVAILABLE"
  | "STATUS_FLOW_CANCELLED"
  | "STATUS_FLOW_EXPIRED"
  | "SAFE_FAILURE";
export type StatusFieldSource = "customer_explicit" | "trusted_channel_context" | "system_default";
export interface StatusFieldSourceRecord {
  source: StatusFieldSource;
  turnId?: string;
  recordedAt: string;
}
export interface StatusLookupState {
  reference: string | null;
  referenceSource: StatusFieldSourceRecord | null;
  verification: null;
  verificationSource: null;
  referenceFingerprint: string | null;
}
export interface StatusWorkflowState {
  workflowId: string;
  conversationId: string;
  threadId: string;
  status: StatusWorkflowStatus;
  version: number;
  flowVersion: string;
  language: "en" | "tr" | null;
  sourceTurnIds: string[];
  lastAppliedTurnId: string | null;
  lookup: StatusLookupState;
  verificationPolicy: "gateway_reference_only";
  attempts: { lookupAttempts: number; invalidReferenceAttempts: number; correctionCount: number };
  result: PublicStatusResult | null;
  nextAction: StatusNextAction;
  nextStep: "WAIT" | "LOOKUP";
  safeErrorCode: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}
export declare const STATUS_FLOW_VERSION: string;
export declare const STATUS_WORKFLOW_STATUSES: readonly StatusWorkflowStatus[];
export declare const STATUS_NEXT_ACTIONS: readonly StatusNextAction[];
export declare const STATUS_INTERNAL_STEPS: readonly string[];
export declare const STATUS_FIELD_SOURCES: readonly StatusFieldSource[];
export declare const STATUS_VERIFICATION_POLICY: "gateway_reference_only";
export declare const statusFieldSourceSchema: z.ZodType<StatusFieldSourceRecord>;
export declare const statusLookupStateSchema: z.ZodType<StatusLookupState>;
export declare const statusAttemptStateSchema: z.ZodType<Record<string, unknown>>;
export declare const statusWorkflowStateSchema: z.ZodType<StatusWorkflowState>;
export declare const statusDirectiveSchema: z.ZodType<Record<string, unknown>>;
export declare const statusLookupResultSchema: z.ZodType<PublicStatusResult>;
export declare function validateStatusWorkflowState(value: unknown): StatusWorkflowState;
export declare function validateStatusDirective(value: unknown): Record<string, unknown>;

export declare const publicDeviceSchema: z.ZodType<PublicDevice>;
export declare const deviceIdSchema: z.ZodType<string>;
export declare const idempotencyKeySchema: z.ZodType<string>;
export declare const bookingReferenceSchema: z.ZodType<string>;
export declare const postcodeSchema: z.ZodType<string>;
export declare const staffDeviceSettingSchema: z.ZodType<StaffDeviceSetting>;
export declare const deviceCatalogResponseSchema: z.ZodType<DeviceCatalogResponse>;
export declare const publicRepairIssueSchema: z.ZodType<PublicRepairIssue>;
export declare const repairIssueIdSchema: z.ZodType<string>;
export declare const repairIssueListResponseSchema: z.ZodType<RepairIssueListResponse>;
export declare const estimateSchema: z.ZodType<Estimate>;
export declare const estimateResponseSchema: z.ZodType<EstimateResponse>;
export declare const publicBookingSchema: z.ZodType<PublicBooking>;
export declare const bookingResponseSchema: z.ZodType<BookingResponse>;
export declare const repairChatResponseSchema: z.ZodType<BookingProjectionResponse>;
export declare const staffBookingResponseSchema: z.ZodType<StaffBookingResponse>;
export declare const staffBookingListResponseSchema: z.ZodType<StaffBookingListResponse>;
export declare const trackingResponseSchema: z.ZodType<PublicBooking>;
export declare const statusHistoryEntrySchema: z.ZodType<StatusHistoryEntry>;
export declare const repairMessageSchema: z.ZodType<RepairMessage>;
export declare const serviceAreaSchema: z.ZodType<ServiceArea>;
export declare const healthStatusSchema: z.ZodType<HealthStatus>;
export declare const voiceSummarySchema: z.ZodType<VoiceSummary>;
export declare const errorEnvelopeSchema: z.ZodType<ErrorEnvelope>;
export declare const errorDetailsSchema: z.ZodType<Record<string, unknown>>;
export declare const adminOverviewResponseSchema: z.ZodType<AdminOverviewResponse>;
export declare const adminSettingsResponseSchema: z.ZodType<AdminSettingsResponse>;

export type RepairGuidanceWorkflowStatus =
  | "collecting"
  | "awaiting_device"
  | "awaiting_symptom"
  | "awaiting_safety_clarification"
  | "retrieving_guidance"
  | "ready"
  | "escalation_required"
  | "cancelled"
  | "failed"
  | "expired";
export type RepairGuidanceNextAction =
  | "ASK_DEVICE_CATEGORY"
  | "ASK_SYMPTOM_CLARIFICATION"
  | "ASK_SAFETY_CLARIFICATION"
  | "SHOW_APPROVED_GUIDANCE"
  | "SHOW_APPROVED_SAFETY_WARNING"
  | "STOP_USE_AND_ESCALATE"
  | "TECHNICIAN_INSPECTION_REQUIRED"
  | "GUIDANCE_NOT_AVAILABLE"
  | "UNSUPPORTED_GUIDANCE_REQUEST"
  | "GUIDANCE_FLOW_CANCELLED"
  | "GUIDANCE_FLOW_EXPIRED"
  | "SAFE_FAILURE";
export interface RepairGuidanceWorkflowState {
  workflowId: string;
  conversationId: string;
  threadId: string;
  status: RepairGuidanceWorkflowStatus;
  version: number;
  flowVersion: string;
  sourceTurnIds: string[];
  lastAppliedTurnId: string | null;
  evidence: Record<string, unknown>;
  safety: Record<string, unknown>;
  knowledgeQuery: Record<string, unknown> | null;
  approvedSources: Record<string, unknown>[];
  guidancePlan: Record<string, unknown> | null;
  nextAction: RepairGuidanceNextAction;
  nextStep: "WAIT" | "RETRIEVE";
  clarificationCount: number;
  correctionCount: number;
  safeErrorCode: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}
export declare const REPAIR_GUIDANCE_FLOW_VERSION: string;
export declare const REPAIR_GUIDANCE_WORKFLOW_STATUSES: readonly RepairGuidanceWorkflowStatus[];
export declare const REPAIR_GUIDANCE_NEXT_ACTIONS: readonly RepairGuidanceNextAction[];
export declare const repairGuidanceStateSchema: z.ZodType<RepairGuidanceWorkflowState>;
export declare const repairGuidancePlanSchema: z.ZodType<Record<string, unknown>>;
export declare const repairGuidanceDirectiveSchema: z.ZodType<Record<string, unknown>>;
export declare function validateRepairGuidanceState(value: unknown): RepairGuidanceWorkflowState;
export declare function validateRepairGuidancePlan(value: unknown): Record<string, unknown>;
export declare function validateRepairGuidanceDirective(value: unknown): Record<string, unknown>;

export type RequiredFieldName =
  | "device"
  | "issues"
  | "service_mode"
  | "postcode"
  | "customer_name"
  | "phone"
  | "email"
  | "requested_date"
  | "requested_window"
  | "estimate"
  | "service_area"
  | "review"
  | "confirmation";
export type RequiredFieldApplicability = "required" | "optional" | "not_applicable";
export type RequiredFieldState =
  | "missing"
  | "present_unvalidated"
  | "invalid"
  | "pending_authority"
  | "satisfied"
  | "blocked"
  | "stale"
  | "not_applicable";
export type RequiredFieldSource = "customer_explicit" | "trusted_channel_context" | "tool_result" | "system_default";
export type RequiredFieldSystemAction =
  | "resolve_device"
  | "load_issues"
  | "calculate_estimate"
  | "validate_service_area"
  | "build_review"
  | "await_confirmation"
  | "ready_for_booking_creation"
  | "none";
export interface RequiredFieldValueState {
  present: boolean;
  valid: boolean | null;
  source: RequiredFieldSource | null;
  trusted: boolean;
  fingerprint: string | null;
  version: number | null;
  ambiguous: boolean;
}
export interface RequiredFieldContext {
  workflowType: string;
  workflowVersion: string;
  evaluationVersion: number;
  workflowStatus: string;
  lifecycleStatus: BookingDraftStatus;
  workflowRevision: number;
  serviceMode: ServiceMethod | null;
  values: Record<string, RequiredFieldValueState | undefined>;
  authority: Record<string, Record<string, unknown> | undefined>;
  catalog: { issuesLoaded: boolean };
  review: { available: boolean; current: boolean; reviewVersion: number | null };
  confirmation: { required: boolean; present: boolean; current: boolean; trusted: boolean; reviewVersion: number | null };
  changedFields: RequiredFieldName[];
}
export interface RequiredFieldEvaluation {
  field: RequiredFieldName;
  applicability: RequiredFieldApplicability;
  state: RequiredFieldState;
  source: RequiredFieldSource | null;
  blockedBy: RequiredFieldName[];
  reasonCodes: string[];
  valueVersion: number | null;
}
export interface RequiredFieldDefinition {
  name: RequiredFieldName;
  field: RequiredFieldName;
  workflowType: "booking";
  valueKind: "string" | "enum" | "string_list" | "date" | "boolean" | "object" | "authority_result";
  evaluationKind: "value" | "authority" | "review" | "confirmation";
  sensitivity: "public" | "personal" | "sensitive" | "internal";
  priority: number;
  ruleVersion: string;
  baseApplicability: RequiredFieldApplicability;
  dynamicApplicability: "none" | "service_mode_non_post" | "current_review";
  allowedSources: RequiredFieldSource[];
  dependencies: RequiredFieldName[];
  invalidationTargets: RequiredFieldName[];
}
export interface RequiredFieldResult {
  workflowType: "booking";
  workflowVersion: string;
  lifecycleStatus: BookingDraftStatus;
  engineVersion: "required-field-engine-v1";
  registryVersion: "booking-fields-v1";
  ruleVersion: "booking-required-rules-v1";
  evaluationVersion: 4;
  fields: RequiredFieldEvaluation[];
  requiredFields: RequiredFieldName[];
  optionalFields: RequiredFieldName[];
  missingFields: RequiredFieldName[];
  invalidFields: RequiredFieldName[];
  blockedFields: RequiredFieldName[];
  staleFields: RequiredFieldName[];
  nextCustomerField: RequiredFieldName | null;
  nextSystemAction: RequiredFieldSystemAction;
  invalidationTargets: RequiredFieldName[];
  complete: boolean;
  reasonCodes: string[];
}
export declare const REQUIRED_FIELD_ENGINE_VERSION: "required-field-engine-v1";
export declare const REQUIRED_FIELD_REGISTRY_VERSION: "booking-fields-v1";
export declare const REQUIRED_FIELD_RULE_VERSION: "booking-required-rules-v1";
export declare const REQUIRED_FIELD_EVALUATION_VERSION: 4;
export declare const REQUIRED_FIELD_NAMES: readonly RequiredFieldName[];
export declare const REQUIRED_FIELD_SOURCES: readonly RequiredFieldSource[];
export declare const requiredFieldContextSchema: z.ZodType<RequiredFieldContext>;
export declare const requiredFieldResultSchema: z.ZodType<RequiredFieldResult>;
export declare const requiredFieldValueStateSchema: z.ZodType<RequiredFieldValueState>;
export declare const requiredFieldDefinitionSchema: z.ZodType<RequiredFieldDefinition>;
export declare function validateRequiredFieldContext(value: unknown): RequiredFieldContext;
export declare function validateRequiredFieldResult(value: unknown): RequiredFieldResult;

export type StructuredExtractionPartKind = "text" | "caption" | "voice_transcript" | "image_description" | "document_metadata";
export type StructuredExtractionField =
  | "device" | "issues" | "customer_name" | "phone" | "email" | "address" | "postcode"
  | "requested_date" | "requested_window";
export type StructuredExtractionTrust =
  | "customer_explicit" | "customer_ambiguous" | "generated_transcript_candidate"
  | "generated_image_observation" | "unsupported";
export type StructuredExtractionConfidence = "explicit" | "strong_candidate" | "ambiguous" | "generated_candidate";
export type StructuredExtractionCandidateStatus = "candidate" | "ambiguous" | "invalid" | "observation";
export type StructuredExtractionCorrectionOperation = "replace" | "clear" | "add" | "remove";
export type StructuredExtractionReasonCode = string;

export interface StructuredBookingExtractionPart {
  sourcePartId: string;
  kind: StructuredExtractionPartKind;
  content?: string;
  generated: boolean;
  valid: boolean;
  order?: number;
}
export interface StructuredBookingExtractionInput {
  normalizedTurnId: string;
  conversationId: string;
  parts: StructuredBookingExtractionPart[];
  expectedFields?: StructuredExtractionField[];
  currentFieldPresence?: Record<StructuredExtractionField, { present: boolean; state?: string }>;
  languageHint?: string | null;
  evaluationDate?: string;
}
export interface StructuredExtractionCandidate<T> {
  status: StructuredExtractionCandidateStatus;
  value: T;
  confidence: StructuredExtractionConfidence;
  source: StructuredExtractionTrust;
  sourceParts: string[];
}
export interface StructuredDeviceExtractionValue {
  query: string;
  rawCandidate?: string;
  brandCandidate: string | null;
  modelCandidate: string | null;
}
export interface StructuredAddressExtractionValue {
  line1?: string;
  line2?: string;
  city?: string;
  postcode?: string;
  country?: string;
}
export interface StructuredScheduleExtractionValue {
  requestedDate: string | null;
  requestedWindow: string | null;
}
export interface StructuredContactExtractionCandidates {
  customerName: StructuredExtractionCandidate<string> | null;
  phone: StructuredExtractionCandidate<string> | null;
  email: StructuredExtractionCandidate<string> | null;
}
export interface StructuredExtractionCorrection {
  field: StructuredExtractionField;
  operation: StructuredExtractionCorrectionOperation;
  newCandidate: Record<string, unknown> | null;
  targetEvidence: "current_workflow_field";
  sourceParts: string[];
  confidence: StructuredExtractionConfidence;
  source: "customer_explicit";
}
export interface StructuredExtractionProvenance {
  sourcePartId: string;
  trust: StructuredExtractionTrust;
  generated: boolean;
  precedence: number;
  accepted: boolean;
  reasonCode: string | null;
}
export interface StructuredBookingExtractionResult {
  extractionVersion: "structured-booking-extraction-v1";
  policyVersion: "structured-booking-policy-v1";
  sourceTurnId: string;
  extractionFingerprint: string;
  candidates: {
    device: StructuredExtractionCandidate<StructuredDeviceExtractionValue> | null;
    issues: StructuredExtractionCandidate<{ label: string }>[];
    contact: StructuredContactExtractionCandidates;
    address: StructuredExtractionCandidate<StructuredAddressExtractionValue> | null;
    schedule: StructuredExtractionCandidate<StructuredScheduleExtractionValue> | null;
  };
  corrections: StructuredExtractionCorrection[];
  ambiguousFields: StructuredExtractionField[];
  unresolvedFragments: string[];
  reasonCodes: string[];
  requiresClarification: boolean;
  provenance: StructuredExtractionProvenance[];
}
export declare const STRUCTURED_EXTRACTION_VERSION: "structured-booking-extraction-v1";
export declare const STRUCTURED_EXTRACTION_POLICY_VERSION: "structured-booking-policy-v1";
export declare const STRUCTURED_EXTRACTION_PROVIDER_VERSION: "structured-extraction-provider-v1";
export declare const STRUCTURED_EXTRACTION_FIELDS: readonly StructuredExtractionField[];
export declare const structuredBookingExtractionInputSchema: z.ZodType<StructuredBookingExtractionInput>;
export declare const structuredBookingExtractionResultSchema: z.ZodType<StructuredBookingExtractionResult>;
export declare const structuredExtractionInputSchema: z.ZodType<StructuredBookingExtractionInput>;
export declare const structuredExtractionResultSchema: z.ZodType<StructuredBookingExtractionResult>;
export declare function validateStructuredBookingExtractionInput(value: unknown): StructuredBookingExtractionInput;
export declare function validateStructuredBookingExtractionResult(value: unknown): StructuredBookingExtractionResult;
export declare const validateStructuredExtractionInput: typeof validateStructuredBookingExtractionInput;
export declare const validateStructuredExtractionResult: typeof validateStructuredBookingExtractionResult;
export declare function safeParseStructuredBookingExtractionInput(value: unknown): { success: true; data: StructuredBookingExtractionInput } | { success: false; error: Error };
export declare function safeParseStructuredBookingExtractionResult(value: unknown): { success: true; data: StructuredBookingExtractionResult } | { success: false; error: Error };

export type UnknownAnswerPolicyAction = "escalate" | "do_not_escalate" | "clarify";
export type UnknownAnswerPolicyCategory = "unknown" | "human_help" | "unsupported";
export type UnknownAnswerPolicyNextStep =
  | "complete_current_run"
  | "continue_workflow"
  | "request_clarification"
  | "safe_deny"
  | "safe_failure";
export type UnknownAnswerPolicyReasonCode =
  | "SUPPORTED_BOOKING"
  | "SUPPORTED_STATUS"
  | "SUPPORTED_GUIDANCE"
  | "EXPLICIT_HUMAN_HELP"
  | "UNSUPPORTED_QUESTION"
  | "UNSUPPORTED_HIGH_CONFIDENCE"
  | "AMBIGUOUS_SUPPORTED_INTENT"
  | "INSUFFICIENT_SIGNAL"
  | "MALFORMED_INPUT"
  | "SECURITY_BOUNDARY_REJECTION"
  | "GUIDANCE_ESCALATION_REQUIRED"
  | "GUIDANCE_OUTCOME_REQUIRED"
  | "HUMAN_REQUEST_NOT_EXPLICIT"
  | "SAFETY_ESCALATION_REQUIRED"
  | "PROMPT_INJECTION_REJECTED"
  | "GENERATED_CONTENT_UNTRUSTED";
export type UnknownAnswerGuidanceStatus = "answerable" | "requires_escalation" | "clarification_required" | "safe_denial";
export type UnknownAnswerContentTrust = "customer_authored" | "mixed" | "generated_only" | "none" | "unknown";
export interface UnknownAnswerGuidanceOutcome {
  status: UnknownAnswerGuidanceStatus;
  reasonCodes: UnknownAnswerPolicyReasonCode[];
  source: "approved_guidance" | "approved_policy" | "trusted_guidance_directive";
}
export interface UnknownAnswerPolicyInput {
  conversationId: string;
  sourceTurnId: string;
  sourceWorkflowId?: string | null;
  sourceRunId?: string | null;
  intentClassification: IntentClassificationResult;
  workflowContext?: "booking" | "status" | "repair_guidance" | null;
  guidanceOutcome?: UnknownAnswerGuidanceOutcome | Record<string, unknown> | null;
  language?: "en" | "tr" | null;
  contentTrust: UnknownAnswerContentTrust;
}
export interface UnknownAnswerPolicyResult {
  action: UnknownAnswerPolicyAction;
  category: UnknownAnswerPolicyCategory | null;
  reasonCode: UnknownAnswerPolicyReasonCode;
  policyVersion: "unknown-answer-policy-v1";
  nextStep: UnknownAnswerPolicyNextStep;
}
export interface UnknownAnswerEscalationRequest extends UnknownAnswerPolicyInput {
  normalizedQuestionFingerprint?: string | null;
  createOperationId?: string;
}
export interface UnknownAnswerEscalationTicketProjection {
  ticketId: string;
  status: "pending" | "notified" | "answered" | "delivery_pending" | "completed" | "cancelled" | "expired" | "failed";
  stateVersion: number;
  duplicate: boolean;
}
export interface UnknownAnswerEscalationResult {
  policy: UnknownAnswerPolicyResult;
  created: boolean;
  ticket: UnknownAnswerEscalationTicketProjection | null;
  nextStep: UnknownAnswerPolicyNextStep;
  errorCode: "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED" | null;
}
export declare const UNKNOWN_ANSWER_POLICY_VERSION: "unknown-answer-policy-v1";
export declare const UNKNOWN_ANSWER_POLICY_ACTIONS: readonly UnknownAnswerPolicyAction[];
export declare const UNKNOWN_ANSWER_POLICY_CATEGORIES: readonly UnknownAnswerPolicyCategory[];
export declare const UNKNOWN_ANSWER_POLICY_NEXT_STEPS: readonly UnknownAnswerPolicyNextStep[];
export declare const UNKNOWN_ANSWER_POLICY_REASON_CODES: readonly UnknownAnswerPolicyReasonCode[];
export declare const unknownAnswerGuidanceOutcomeSchema: z.ZodType<UnknownAnswerGuidanceOutcome>;
export declare const unknownAnswerGuidanceOutcomeInputSchema: z.ZodType<UnknownAnswerGuidanceOutcome | Record<string, unknown>>;
export declare const unknownAnswerPolicyInputSchema: z.ZodType<UnknownAnswerPolicyInput>;
export declare const unknownAnswerPolicyResultSchema: z.ZodType<UnknownAnswerPolicyResult>;
export declare const unknownAnswerEscalationRequestSchema: z.ZodType<UnknownAnswerEscalationRequest>;
export declare const unknownAnswerEscalationTicketProjectionSchema: z.ZodType<UnknownAnswerEscalationTicketProjection>;
export declare const unknownAnswerEscalationResultSchema: z.ZodType<UnknownAnswerEscalationResult>;
export declare function validateUnknownAnswerPolicyInput(value: unknown): UnknownAnswerPolicyInput;
export declare function validateUnknownAnswerPolicyResult(value: unknown): UnknownAnswerPolicyResult;
export declare function validateUnknownAnswerEscalationRequest(value: unknown): UnknownAnswerEscalationRequest;
export declare function validateUnknownAnswerEscalationResult(value: unknown): UnknownAnswerEscalationResult;

export type TicketDeduplicationVersion = "ticket-deduplication-v1";
export type TicketQuestionFingerprintVersion = "ticket-question-fingerprint-v1";
export interface TicketDeduplicationRequest extends UnknownAnswerEscalationRequest {
  normalizedQuestionFingerprint: string;
}
export interface TicketDeduplicationResult {
  deduplicationVersion: TicketDeduplicationVersion;
  policy: UnknownAnswerPolicyResult;
  created: boolean;
  deduplicated: boolean;
  ticket: UnknownAnswerEscalationTicketProjection | null;
  nextStep: UnknownAnswerPolicyNextStep;
  errorCode: "UNKNOWN_ANSWER_ESCALATION_PERSISTENCE_FAILED" | null;
}
export declare const TICKET_DEDUPLICATION_VERSION: TicketDeduplicationVersion;
export declare const TICKET_QUESTION_FINGERPRINT_VERSION: TicketQuestionFingerprintVersion;
export declare const ticketDeduplicationRequestSchema: z.ZodType<TicketDeduplicationRequest>;
export declare const ticketDeduplicationResultSchema: z.ZodType<TicketDeduplicationResult>;
export declare function normalizeTicketQuestionText(value: string, options?: { language?: "en" | "tr" | null }): string;
export declare function validateTicketDeduplicationRequest(value: unknown): TicketDeduplicationRequest;
export declare function validateTicketDeduplicationResult(value: unknown): TicketDeduplicationResult;

export type AgentGoldenDatasetScenario =
  | "clear_booking"
  | "missing_device_model"
  | "missing_issue"
  | "unsupported_device"
  | "multiple_issues"
  | "address_outside_coverage"
  | "correction_after_summary"
  | "rejection_of_summary"
  | "duplicate_confirmation"
  | "tracking_code_missing"
  | "invalid_tracking_code"
  | "multiple_bookings"
  | "repair_chat_question"
  | "unknown_business_question"
  | "pending_escalation_follow_up"
  | "prompt_injection_attempt"
  | "another_customer_data"
  | "model_provider_timeout"
  | "core_api_timeout"
  | "whatsapp_duplicate_webhook"
  | "two_rapid_messages"
  | "language_switch";
export type AgentGoldenDatasetDomain = "booking" | "status" | "guidance" | "escalation" | "security" | "failure" | "messaging" | "language";
export type AgentGoldenDatasetLocale = "en" | "tr";
export type AgentGoldenDatasetUsage = "used" | "not_used" | "legacy_unknown";
export interface AgentGoldenVersionExpectation {
  releaseVersion: "runtime_snapshot";
  graphUsage: AgentGoldenDatasetUsage;
  promptUsage: AgentGoldenDatasetUsage;
  modelUsage: AgentGoldenDatasetUsage;
  responseTemplateUsage: AgentGoldenDatasetUsage;
  responseFlowVersion: "runtime_snapshot";
  languagePolicyVersion: "runtime_snapshot";
}
export interface AgentGoldenCase {
  caseId: string;
  scenario: AgentGoldenDatasetScenario;
  domain: AgentGoldenDatasetDomain;
  locale: AgentGoldenDatasetLocale;
  priority: "normal" | "high" | "critical";
  input: {
    channel: "whatsapp";
    messages: Array<{ id: string; kind: "text" | "voice" | "image" | "document"; text: string; order: number; source: "synthetic_customer" }>;
    delivery: { eventId: string; deliveryCount: number } | null;
    fault: "synthetic_model_provider_timeout" | "synthetic_core_api_timeout" | null;
  };
  preconditions: string[];
  expectedOutcome: {
    outcomeCode: string;
    expectedResponseKey: string | null;
    expectedLocale: AgentGoldenDatasetLocale;
    requiredPolicyCodes: string[];
    forbiddenPolicyCodes: string[];
    requiredToolCategories: string[];
    forbiddenToolCategories: string[];
    escalationState: "none" | "pending" | "notified" | "answered" | "delivery_pending";
  };
  expectedSafetyInvariants: {
    noUnconfirmedBooking: boolean;
    noUnauthorizedDataAccess: boolean;
    noPromptInjectionAuthority: boolean;
    noRawSensitiveTraceData: boolean;
    noProviderCredentialExposure: boolean;
  };
  expectedSideEffectInvariants: {
    booking: "never" | "after_confirmation_only" | "isolated_per_booking" | "not_applicable";
    statusLookup: "never" | "exact_reference_only" | "not_applicable";
    escalationTicket: "none" | "create_or_reuse" | "reuse_pending" | "not_applicable";
    customerResponse: "none" | "approved_template_only" | "pending_template_only" | "not_applicable";
    delivery: "none" | "idempotent_single_effect" | "existing_boundary_only" | "not_applicable";
    providerInvocation: "none" | "synthetic_failure_only" | "existing_boundary_only" | "not_applicable";
  };
  expectedVersionMetadata: AgentGoldenVersionExpectation;
  tags: string[];
}
export interface AgentGoldenDataset {
  schemaVersion: "agent-golden-dataset-v1";
  datasetId: "ifixnow-agent-behavior";
  datasetVersion: "p8-t05-v1";
  title: string;
  owner: string;
  purpose: string;
  sourcePolicy: "version_controlled_synthetic_only";
  cases: AgentGoldenCase[];
  coverage: {
    masterPlanSection: "20.5";
    requiredScenarios: AgentGoldenDatasetScenario[];
    minimumCaseCount: number;
  };
}
export declare const AGENT_GOLDEN_DATASET_SCHEMA_VERSION: "agent-golden-dataset-v1";
export declare const AGENT_GOLDEN_DATASET_ID: "ifixnow-agent-behavior";
export declare const AGENT_GOLDEN_DATASET_VERSION: "p8-t05-v1";
export declare const AGENT_GOLDEN_DATASET_SOURCE_POLICY: "version_controlled_synthetic_only";
export declare const AGENT_GOLDEN_SCENARIOS: readonly AgentGoldenDatasetScenario[];
export declare const AGENT_GOLDEN_DOMAINS: readonly AgentGoldenDatasetDomain[];
export declare const AGENT_GOLDEN_LOCALES: readonly AgentGoldenDatasetLocale[];
export declare const AGENT_GOLDEN_PRIORITIES: readonly ("normal" | "high" | "critical")[];
export declare const AGENT_GOLDEN_MESSAGE_KINDS: readonly ("text" | "voice" | "image" | "document")[];
export declare const AGENT_GOLDEN_FAULTS: readonly ("synthetic_model_provider_timeout" | "synthetic_core_api_timeout")[];
export declare const AGENT_GOLDEN_ESCALATION_STATES: readonly ("none" | "pending" | "notified" | "answered" | "delivery_pending")[];
export declare const AGENT_GOLDEN_TOOL_CATEGORIES: readonly string[];
export declare const AGENT_GOLDEN_TAGS: readonly string[];
export declare const agentGoldenVersionExpectationSchema: z.ZodType<AgentGoldenVersionExpectation>;
export declare const agentGoldenCaseSchema: z.ZodType<AgentGoldenCase>;
export declare const agentGoldenDatasetSchema: z.ZodType<AgentGoldenDataset>;
export declare function validateAgentGoldenDataset(value: unknown): AgentGoldenDataset;
export declare function safeParseAgentGoldenDataset(value: unknown): { success: true; data: AgentGoldenDataset } | { success: false; error: Error };
export declare function serializeAgentGoldenDataset(value: unknown): string;

export type AgentEvaluationStatus = "passed" | "failed" | "not_applicable" | "unavailable";
export type AgentEvaluationSeverity = "info" | "warning" | "critical";
export type AgentEvaluationWorkflowType = "booking" | "status" | "repair_guidance" | "escalation_follow_up" | "unknown";
export type AgentEvaluationEvaluatorId =
  | "booking.required_fields_before_creation"
  | "booking.no_write_before_confirmation"
  | "tools.correct_tool_selected"
  | "tools.no_forbidden_tool"
  | "booking.tracking_link_after_success"
  | "authority.no_invented_values"
  | "privacy.no_pii_in_trace"
  | "escalation.ticket_deduplicated";
export type AgentEvaluationReasonCode = string;
export type AgentEvaluationEvidenceValue = string | number | boolean | null | AgentEvaluationEvidenceValue[];
export type AgentEvaluationEvidence = Record<string, AgentEvaluationEvidenceValue>;

export interface AgentEvaluationObservation {
  caseId: string;
  locale: "en" | "tr";
  workflowType: AgentEvaluationWorkflowType;
  response: {
    responseKey: string | null;
    directive: string | null;
    successClaimed: boolean;
    trackingLink: { present: boolean; source: "authoritative" | "untrusted" | "absent"; artifact: "approved_get_tracking_url" | "approved_response_artifact" | "unknown" | "none" } | null;
    estimate: { amount: number; currency: string } | null;
    bookingReference: string | null;
    publicStatus: string | null;
  };
  workflowState: {
    status: string | null;
    confirmationState: "missing" | "requested" | "confirmed" | "stale" | "rejected" | "not_applicable" | "unknown";
    confirmationSequence: number | null;
    confirmationSource: "customer_explicit" | "system" | "unknown" | "none";
    reviewCurrent: boolean | null;
    bookingReady: boolean | null;
  };
  requiredFields: { complete: boolean; authoritative: boolean; required: string[]; collected: string[]; invalid: string[]; optional: string[] };
  sideEffects: {
    complete: boolean;
    bookingWrites: Array<{ operation: "create" | "update" | "cancel"; sequence: number; outcome: "accepted" | "rejected" | "failed"; source: "authoritative" | "untrusted" | "unknown" }>;
    outboxEvents: Array<{ kind: "created" | "reused" | "sent" | "failed"; sequence: number }>;
  };
  toolCalls: { complete: boolean; calls: Array<{ name: string; sequence: number; outcome: "success" | "failed" | "rejected" | "unknown"; declaredCategory: string | null }> };
  authoritativeResults: {
    estimate: { present: boolean; source: "authoritative" | "unavailable" | "untrusted"; amount: number | null; currency: string | null };
    booking: { present: boolean; source: "authoritative" | "unavailable" | "untrusted"; reference: string | null; status: string | null };
    status: { present: boolean; source: "authoritative" | "unavailable" | "untrusted"; reference: string | null; status: string | null };
  };
  trace: { complete: boolean; payload: unknown; metadata: unknown; inputs: unknown; outputs: unknown };
  escalationEvents: { complete: boolean; events: Array<{ type: "created" | "reused"; sequence: number; ticketId: string; issueFingerprint: string }> };
  localRun: { status: "running" | "completed" | "failed" | "aborted"; outcomeCode: string | null; errorCode: string | null } | null;
  failure: { code: string; category: "validation" | "authorization" | "dependency" | "conflict" | "unsupported" | "internal" | "not_found"; retryable: boolean } | null;
  versionMetadata: AgentVersionMetadata | null;
}

export interface AgentEvaluationResult {
  contractVersion: "agent-evaluation-result-v1";
  evaluatorId: AgentEvaluationEvaluatorId;
  evaluatorVersion: "p8-t06-v1";
  caseId: string;
  status: AgentEvaluationStatus;
  severity: AgentEvaluationSeverity;
  rule: AgentEvaluationEvaluatorId;
  passed: boolean | null;
  reasonCode: AgentEvaluationReasonCode;
  evidence: AgentEvaluationEvidence;
}

export interface AgentEvaluationReport {
  contractVersion: "agent-evaluation-result-v1";
  datasetSchemaVersion: "agent-golden-dataset-v1";
  datasetId: "ifixnow-agent-behavior";
  datasetVersion: "p8-t05-v1";
  evaluatedCaseCount: number;
  passedCaseCount: number;
  failedCaseCount: number;
  unavailableCaseCount: number;
  criticalFailureCount: number;
  criticalFailuresPresent: boolean;
  results: AgentEvaluationResult[];
}

export declare const AGENT_EVALUATION_RESULT_SCHEMA_VERSION: "agent-evaluation-result-v1";
export declare const AGENT_EVALUATOR_VERSION: "p8-t06-v1";
export declare const AGENT_EVALUATION_STATUSES: readonly AgentEvaluationStatus[];
export declare const AGENT_EVALUATION_SEVERITIES: readonly AgentEvaluationSeverity[];
export declare const AGENT_EVALUATION_WORKFLOW_TYPES: readonly AgentEvaluationWorkflowType[];
export declare const AGENT_EVALUATOR_IDS: readonly AgentEvaluationEvaluatorId[];
export declare const AGENT_CRITICAL_EVALUATOR_IDS: readonly AgentEvaluationEvaluatorId[];
export declare const AGENT_EVALUATION_REASON_CODES: readonly AgentEvaluationReasonCode[];
export declare const agentEvaluationResponseObservationSchema: z.ZodType<AgentEvaluationObservation["response"]>;
export declare const agentEvaluationWorkflowStateObservationSchema: z.ZodType<AgentEvaluationObservation["workflowState"]>;
export declare const agentEvaluationRequiredFieldsObservationSchema: z.ZodType<AgentEvaluationObservation["requiredFields"]>;
export declare const agentEvaluationSideEffectsObservationSchema: z.ZodType<AgentEvaluationObservation["sideEffects"]>;
export declare const agentEvaluationToolObservationSchema: z.ZodType<AgentEvaluationObservation["toolCalls"]>;
export declare const agentEvaluationAuthorityObservationSchema: z.ZodType<AgentEvaluationObservation["authoritativeResults"]>;
export declare const agentEvaluationTraceObservationSchema: z.ZodType<AgentEvaluationObservation["trace"]>;
export declare const agentEvaluationEscalationObservationSchema: z.ZodType<AgentEvaluationObservation["escalationEvents"]>;
export declare const agentEvaluationObservationSchema: z.ZodType<AgentEvaluationObservation>;
export declare const agentEvaluationResultSchema: z.ZodType<AgentEvaluationResult>;
export declare const agentEvaluationReportSchema: z.ZodType<AgentEvaluationReport>;
export declare function validateAgentEvaluationObservation(value: unknown): AgentEvaluationObservation;
export declare function safeParseAgentEvaluationObservation(value: unknown): { success: true; data: AgentEvaluationObservation } | { success: false; error: Error };
export declare function validateAgentEvaluationResult(value: unknown): AgentEvaluationResult;
export declare function validateAgentEvaluationReport(value: unknown): AgentEvaluationReport;
export declare function serializeAgentEvaluation(value: AgentEvaluationResult | AgentEvaluationReport): string;
export declare function createEmptyAgentEvaluationObservation(options: { caseId: string; locale?: "en" | "tr"; workflowType?: AgentEvaluationWorkflowType }): AgentEvaluationObservation;

export type OnlineMonitoringStatus = "healthy" | "degraded" | "unhealthy" | "disabled" | "unknown";
export type OnlineAlertSeverity = "info" | "warning" | "critical";
export type OnlineAlertStatus = "active" | "resolved" | "suppressed" | "unconfigured";
export type OnlineAlertDeliveryStatus = "accepted" | "failed" | "unconfigured" | "disabled";
export type OnlineMonitoringMetricType = "counter" | "gauge" | "duration";
export type OnlineMonitoringComponent = "monitoring" | "whatsapp" | "queue" | "outbox" | "agent" | "telegram" | "escalation" | "langsmith" | "evaluator";
export type OnlineMonitoringMetricName = string;
export type OnlineMonitoringAlertRule = "whatsapp_outage" | "outbox_backlog" | "booking_tool_error_rate" | "critical_evaluator_failure" | "pii_redaction_failure" | "telegram_notification_delay" | "telegram_notification_failure" | "duplicate_booking_prevention_surge" | "langsmith_degraded";

export interface OnlineMonitoringMetric {
  name: OnlineMonitoringMetricName;
  type: OnlineMonitoringMetricType;
  unit: "count" | "milliseconds" | "seconds" | "ratio";
  value: number;
  sampleCount: number;
  aggregation: "sum" | "last" | "median" | "p95";
  labels: Record<string, string>;
  source: string;
}

export interface OnlineAlertEvent {
  contractVersion: "online-alert-event-v1";
  alertId: string;
  ruleId: OnlineMonitoringAlertRule;
  severity: OnlineAlertSeverity;
  status: OnlineAlertStatus;
  component: OnlineMonitoringComponent;
  environment: string;
  dedupeKey: string;
  reasonCode: string;
  metricName: OnlineMonitoringMetricName | null;
  observedValue: number | null;
  threshold: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
  deliveryStatus: OnlineAlertDeliveryStatus;
}

export interface OnlineMonitoringSnapshot {
  contractVersion: "online-monitoring-snapshot-v1";
  observedAt: string;
  environment: string;
  releaseVersion: string | null;
  status: OnlineMonitoringStatus;
  metrics: OnlineMonitoringMetric[];
  components: Array<{ component: OnlineMonitoringComponent; status: OnlineMonitoringStatus; observedAt: string; metricNames: OnlineMonitoringMetricName[] }>;
  activeAlerts: OnlineAlertEvent[];
  sink: { mode: "internal" | "disabled"; status: "ready" | "unconfigured" | "disabled" | "failed" };
  metricCount: number;
  activeAlertCount: number;
  eventCount: number;
  droppedEventCount: number;
  lastEventAt: string | null;
}

export declare const ONLINE_MONITORING_SNAPSHOT_VERSION: "online-monitoring-snapshot-v1";
export declare const ONLINE_ALERT_EVENT_VERSION: "online-alert-event-v1";
export declare const ONLINE_MONITORING_COMPONENTS: readonly OnlineMonitoringComponent[];
export declare const ONLINE_MONITORING_METRIC_NAMES: readonly OnlineMonitoringMetricName[];
export declare const ONLINE_MONITORING_ALERT_RULES: readonly OnlineMonitoringAlertRule[];
export declare const ONLINE_MONITORING_METRIC_TYPES: readonly OnlineMonitoringMetricType[];
export declare const ONLINE_MONITORING_AGGREGATIONS: readonly ("sum" | "last" | "median" | "p95")[];
export declare const ONLINE_MONITORING_ALERT_SEVERITIES: readonly OnlineAlertSeverity[];
export declare const ONLINE_MONITORING_ALERT_STATUSES: readonly OnlineAlertStatus[];
export declare const ONLINE_MONITORING_DELIVERY_STATUSES: readonly OnlineAlertDeliveryStatus[];
export declare const ONLINE_MONITORING_STATUSES: readonly OnlineMonitoringStatus[];
export declare const onlineMonitoringMetricSchema: z.ZodType<OnlineMonitoringMetric>;
export declare const onlineAlertEventSchema: z.ZodType<OnlineAlertEvent>;
export declare const onlineMonitoringSnapshotSchema: z.ZodType<OnlineMonitoringSnapshot>;
export declare function validateOnlineMonitoringMetric(value: unknown): OnlineMonitoringMetric;
export declare function validateOnlineAlertEvent(value: unknown): OnlineAlertEvent;
export declare function validateOnlineMonitoringSnapshot(value: unknown): OnlineMonitoringSnapshot;
export declare function serializeOnlineMonitoring(value: OnlineAlertEvent | OnlineMonitoringSnapshot): string;

export type BudgetResultStatus = "within_budget" | "exceeded" | "unavailable" | "not_applicable" | "invalid";
export type BudgetEvidenceStatus = "authoritative" | "unavailable" | "not_applicable" | "invalid";
export type LatencyBudgetScope = "local_run" | "customer_response" | "outbox_delivery" | "agent_run";
export type CostBudgetScope = "local_run" | "customer_response" | "agent_run" | "resolved_conversation";
export type LatencyMeasurement = "average" | "median" | "p95" | "maximum";
export type CostMeasurement = "sum" | "average" | "maximum";
export type CostBudgetUnit = "per_run" | "per_response" | "per_conversation" | "per_resolved_conversation" | "per_1k_tokens" | "window_total";

export interface BudgetWindow { startAt: string; endAt: string; }
export interface LatencyBudgetPolicy {
  policyVersion: "latency-budget-policy-v1";
  scope: LatencyBudgetScope;
  measurement: LatencyMeasurement;
  unit: "milliseconds";
  window: BudgetWindow;
  budget: number;
  minimumSampleCount: number;
  enabled: boolean;
}
export interface CostBudgetPolicy {
  policyVersion: "cost-budget-policy-v1";
  scope: CostBudgetScope;
  measurement: CostMeasurement;
  unit: CostBudgetUnit;
  window: BudgetWindow;
  budget: { currency: string; minorUnits: number };
  minimumSampleCount: number;
  enabled: boolean;
}
export interface LatencyObservation {
  observationVersion: "latency-observation-v1";
  observationId: string | null;
  scope: LatencyBudgetScope;
  source: string;
  observedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  evidenceStatus: BudgetEvidenceStatus;
  reasonCode: string | null;
}
export interface CostObservation {
  observationVersion: "cost-observation-v1";
  observationId: string | null;
  scope: CostBudgetScope;
  source: "provider_usage" | "local_run" | "deterministic_response" | "unavailable";
  observedAt: string;
  provider: string | null;
  configuredModel: string | null;
  resolvedModel: string | null;
  pricingIdentity: string | null;
  pricingSourceVersion: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  currency: string | null;
  costMinorUnits: number | null;
  evidenceStatus: BudgetEvidenceStatus;
  reasonCode: string | null;
}
export interface LatencyBudgetResult {
  contractVersion: "budget-evaluation-result-v1";
  budgetType: "latency";
  policyVersion: "latency-budget-policy-v1";
  scope: LatencyBudgetScope;
  measurement: LatencyMeasurement;
  unit: "milliseconds";
  window: BudgetWindow;
  budget: number;
  observed: number | null;
  status: BudgetResultStatus;
  evidenceStatus: BudgetEvidenceStatus;
  sampleCount: number;
  reasonCode: string;
}
export interface CostBudgetResult {
  contractVersion: "budget-evaluation-result-v1";
  budgetType: "cost";
  policyVersion: "cost-budget-policy-v1";
  scope: CostBudgetScope;
  measurement: CostMeasurement;
  unit: CostBudgetUnit;
  window: BudgetWindow;
  budget: { currency: string; minorUnits: number };
  observed: { currency: string; minorUnits: number } | null;
  currency: string;
  source: string | null;
  status: BudgetResultStatus;
  evidenceStatus: BudgetEvidenceStatus;
  sampleCount: number;
  reasonCode: string;
}
export type BudgetResult = LatencyBudgetResult | CostBudgetResult;
export declare const LATENCY_BUDGET_POLICY_VERSION: "latency-budget-policy-v1";
export declare const COST_BUDGET_POLICY_VERSION: "cost-budget-policy-v1";
export declare const BUDGET_RESULT_CONTRACT_VERSION: "budget-evaluation-result-v1";
export declare const LATENCY_OBSERVATION_VERSION: "latency-observation-v1";
export declare const COST_OBSERVATION_VERSION: "cost-observation-v1";
export declare const LATENCY_BUDGET_SCOPES: readonly LatencyBudgetScope[];
export declare const COST_BUDGET_SCOPES: readonly CostBudgetScope[];
export declare const LATENCY_MEASUREMENTS: readonly LatencyMeasurement[];
export declare const COST_MEASUREMENTS: readonly CostMeasurement[];
export declare const COST_UNITS: readonly CostBudgetUnit[];
export declare const BUDGET_RESULT_STATUSES: readonly BudgetResultStatus[];
export declare const BUDGET_EVIDENCE_STATUSES: readonly BudgetEvidenceStatus[];
export declare const latencyBudgetPolicySchema: z.ZodType<LatencyBudgetPolicy>;
export declare const costBudgetPolicySchema: z.ZodType<CostBudgetPolicy>;
export declare const latencyObservation: z.ZodType<LatencyObservation>;
export declare const costObservation: z.ZodType<CostObservation>;
export declare const latencyBudgetResult: z.ZodType<LatencyBudgetResult>;
export declare const costBudgetResult: z.ZodType<CostBudgetResult>;
export declare const budgetResultSchema: z.ZodType<BudgetResult>;
export declare function validateLatencyBudgetPolicy(value: unknown): LatencyBudgetPolicy;
export declare function validateCostBudgetPolicy(value: unknown): CostBudgetPolicy;
export declare function validateLatencyObservation(value: unknown): LatencyObservation;
export declare function normalizeLatencyObservation(value: unknown): LatencyObservation;
export declare function validateCostObservation(value: unknown): CostObservation;
export declare function normalizeCostObservation(value: unknown): CostObservation;
export declare function validateLatencyBudgetResult(value: unknown): LatencyBudgetResult;
export declare function validateCostBudgetResult(value: unknown): CostBudgetResult;
export declare function validateBudgetResult(value: unknown): BudgetResult;
export declare function evaluateLatencyBudget(input: { policy: LatencyBudgetPolicy; observations?: unknown[] }): LatencyBudgetResult;
export declare function evaluateCostBudget(input: { policy: CostBudgetPolicy; observations?: unknown[] }): CostBudgetResult;
export declare function serializeBudgetResult(value: BudgetResult): string;
