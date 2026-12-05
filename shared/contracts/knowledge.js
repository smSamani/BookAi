import { z } from "zod";

export const KNOWLEDGE_LOCALES = Object.freeze(["en", "tr"]);
export const KNOWLEDGE_CATEGORIES = Object.freeze(["structured_policy", "approved_guidance", "faq"]);
export const KNOWLEDGE_CONTENT_TYPES = Object.freeze(["structured_policy", "approved_guidance", "faq"]);
export const KNOWLEDGE_VERSION_STATUSES = Object.freeze([
  "draft",
  "in_review",
  "approved",
  "published",
  "rejected",
  "archived",
]);

export const knowledgeLocaleSchema = z.enum(KNOWLEDGE_LOCALES);
export const knowledgeCategorySchema = z.enum(KNOWLEDGE_CATEGORIES);
export const knowledgeContentTypeSchema = z.enum(KNOWLEDGE_CONTENT_TYPES);
export const knowledgeVersionStatusSchema = z.enum(KNOWLEDGE_VERSION_STATUSES);
export const knowledgeKeySchema = z.string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z][a-z0-9._-]{0,119}$/, "Knowledge keys must use lowercase letters, numbers, dots, underscores, or hyphens.")
  .refine((value) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value), "Internal identifiers are not valid knowledge keys.")
  .refine((value) => !["__proto__", "constructor", "prototype"].includes(value), "Reserved knowledge key.");

const boundedText = (max) => z.string().trim().min(1).max(max);
const safeScalar = z.union([
  z.string().trim().max(2_000),
  z.boolean(),
  z.number().finite(),
]);

const safeLinkSchema = z.strictObject({
  label: boundedText(160),
  url: z.string().trim().url().refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, "Only credential-free HTTPS links are allowed."),
});

const guidanceContentSchema = z.strictObject({
  title: boundedText(160).optional(),
  summary: z.string().trim().max(500).optional(),
  question: boundedText(500).optional(),
  answer: z.string().trim().max(4_000).optional(),
  body: z.string().trim().max(4_000).optional(),
  disclaimer: z.string().trim().max(1_000).optional(),
  paragraphs: z.array(z.string().trim().min(1).max(2_000)).max(20).optional(),
  bullets: z.array(z.string().trim().min(1).max(1_000)).max(40).optional(),
  links: z.array(safeLinkSchema).max(10).optional(),
}).superRefine((value, context) => {
  const hasBody = Boolean(value.answer || value.body || value.paragraphs?.length || value.bullets?.length);
  if (!hasBody) context.addIssue({ code: "custom", message: "Approved guidance must include customer-facing content." });
});

const structuredPolicyItemSchema = z.strictObject({
  key: knowledgeKeySchema,
  label: boundedText(160),
  value: z.union([safeScalar, z.array(safeScalar).max(50)]),
});

const structuredPolicyContentSchema = z.strictObject({
  kind: z.enum(["service_methods", "coverage_areas", "opening_hours", "service_availability", "eligibility_constraints"]),
  items: z.array(structuredPolicyItemSchema).min(1).max(100),
});

export const knowledgeContentSchema = z.union([guidanceContentSchema, structuredPolicyContentSchema]);

function assertSafeContentStrings(value, path = []) {
  if (typeof value === "string") {
    if (/<\/?[a-z!/][^>]*>/i.test(value)) throw new Error(`HTML is not allowed in knowledge content at ${path.join(".") || "content"}.`);
    if (/(?:javascript:|data:|vbscript:)/i.test(value)) throw new Error(`Unsafe URL content is not allowed at ${path.join(".") || "content"}.`);
    if (/(?:https?|ftp):\/\//i.test(value)) throw new Error(`URLs must use the bounded links field at ${path.join(".") || "content"}.`);
    if (/(?:api[_-]?key|access[_-]?token|authorization|password|private[_-]?key|client[_-]?secret)\s*[:=]/i.test(value)) {
      throw new Error(`Secret-like content is not allowed at ${path.join(".") || "content"}.`);
    }
    if (/\+\d[\d\s().-]{7,}\d/.test(value) || /\b\d{10,15}\b/.test(value)) {
      throw new Error(`Phone-like identifiers are not allowed at ${path.join(".") || "content"}.`);
    }
    if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i.test(value)) {
      throw new Error(`Internal identifiers are not allowed at ${path.join(".") || "content"}.`);
    }
    if (/\bATA-\d{8}-[A-Z0-9]{6}\b/i.test(value)) {
      throw new Error(`Booking references are not allowed at ${path.join(".") || "content"}.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertSafeContentStrings(entry, [...path, index]));
    return;
  }
  if (value && typeof value === "object") {
    Object.entries(value).forEach(([key, entry]) => {
      if (!/^[a-z][a-z0-9._-]{0,119}$/.test(key)) throw new Error(`Invalid content field ${key}.`);
      if (key !== "url") assertSafeContentStrings(entry, [...path, key]);
      else if (typeof entry !== "string" || !entry.startsWith("https://")) throw new Error("Only HTTPS links are allowed.");
    });
  }
}

export function parseKnowledgeContent(content, contentType) {
  const parsed = contentType === "structured_policy"
    ? structuredPolicyContentSchema.safeParse(content)
    : guidanceContentSchema.safeParse(content);
  if (!parsed.success) return parsed;
  const serialized = JSON.stringify(parsed.data);
  if (new TextEncoder().encode(serialized).length > 50_000) {
    return { success: false, error: new z.ZodError([{ code: "too_big", path: [], message: "Knowledge content is too large." }]) };
  }
  try {
    assertSafeContentStrings(parsed.data);
  } catch (error) {
    return { success: false, error: new z.ZodError([{ code: "custom", path: [], message: error.message }]) };
  }
  return parsed;
}

function sortJson(value) {
  if (Array.isArray(value)) return value.map(sortJson);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortJson(value[key])]));
}

export function canonicalKnowledgeJson(value) {
  return JSON.stringify(sortJson(value));
}

const uuidSchema = z.string().uuid();
const timestampSchema = z.iso.datetime({ offset: true });

export const knowledgeEntryCreateRequestSchema = z.strictObject({
  knowledgeKey: knowledgeKeySchema,
  category: knowledgeCategorySchema,
  contentType: knowledgeContentTypeSchema,
  locale: knowledgeLocaleSchema,
  content: z.unknown(),
  effectiveAt: timestampSchema.optional(),
  expiresAt: timestampSchema.nullable().optional(),
  supersedesVersionId: uuidSchema.nullable().optional(),
  internalReviewNote: z.string().trim().max(2_000).nullable().optional(),
}).refine((value) => value.category === value.contentType, "Knowledge category and content type must match.");

export const knowledgeDraftVersionCreateRequestSchema = z.strictObject({
  content: z.unknown(),
  effectiveAt: timestampSchema.optional(),
  expiresAt: timestampSchema.nullable().optional(),
  supersedesVersionId: uuidSchema.nullable().optional(),
  internalReviewNote: z.string().trim().max(2_000).nullable().optional(),
});

export const knowledgeDraftVersionUpdateRequestSchema = z.strictObject({
  content: z.unknown(),
  effectiveAt: timestampSchema.optional(),
  expiresAt: timestampSchema.nullable().optional(),
  internalReviewNote: z.string().trim().max(2_000).nullable().optional(),
});

export const knowledgeRejectRequestSchema = z.strictObject({
  reason: boundedText(2_000),
  internalReviewNote: z.string().trim().max(2_000).nullable().optional(),
});

export const emptyKnowledgeActionRequestSchema = z.strictObject({});

const actorIdSchema = uuidSchema.nullable();

export const knowledgeVersionProjectionSchema = z.strictObject({
  id: uuidSchema,
  entryId: uuidSchema,
  versionNumber: z.number().int().positive(),
  content: knowledgeContentSchema,
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  status: knowledgeVersionStatusSchema,
  createdByStaffUserId: uuidSchema,
  reviewedByStaffUserId: actorIdSchema,
  approvedByStaffUserId: actorIdSchema,
  publishedByStaffUserId: actorIdSchema,
  archivedByStaffUserId: actorIdSchema,
  rejectionReason: z.string().nullable(),
  internalReviewNote: z.string().nullable(),
  effectiveAt: timestampSchema,
  expiresAt: timestampSchema.nullable(),
  supersedesVersionId: uuidSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  submittedForReviewAt: timestampSchema.nullable(),
  reviewedAt: timestampSchema.nullable(),
  approvedAt: timestampSchema.nullable(),
  publishedAt: timestampSchema.nullable(),
  archivedAt: timestampSchema.nullable(),
});

export const knowledgeEntryProjectionSchema = z.strictObject({
  id: uuidSchema,
  knowledgeKey: knowledgeKeySchema,
  category: knowledgeCategorySchema,
  contentType: knowledgeContentTypeSchema,
  locale: knowledgeLocaleSchema,
  ownerStaffUserId: uuidSchema,
  lifecycleStatus: z.enum(["active", "archived"]),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  archivedAt: timestampSchema.nullable(),
  versions: z.array(knowledgeVersionProjectionSchema),
});

export const knowledgeEntryResponseSchema = z.strictObject({ entry: knowledgeEntryProjectionSchema });
export const knowledgeEntryListResponseSchema = z.strictObject({
  total: z.number().int().nonnegative(),
  items: z.array(knowledgeEntryProjectionSchema),
});
export const knowledgeVersionListResponseSchema = z.strictObject({ items: z.array(knowledgeVersionProjectionSchema) });

export const approvedGuidanceSchema = z.strictObject({
  knowledgeKey: knowledgeKeySchema,
  category: knowledgeCategorySchema,
  contentType: knowledgeContentTypeSchema,
  locale: knowledgeLocaleSchema,
  versionNumber: z.number().int().positive(),
  effectiveAt: timestampSchema,
  expiresAt: timestampSchema.nullable(),
  content: knowledgeContentSchema,
});

export const approvedGuidanceResponseSchema = z.strictObject({
  status: z.enum(["found", "not_found", "not_yet_effective", "expired", "archived", "locale_unavailable"]),
  found: z.boolean(),
  guidance: approvedGuidanceSchema.nullable(),
});
