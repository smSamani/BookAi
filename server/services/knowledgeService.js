import { createHash } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import {
  KNOWLEDGE_LOCALES,
  KNOWLEDGE_CATEGORIES,
  canonicalKnowledgeJson,
  knowledgeKeySchema,
  parseKnowledgeContent,
} from "../../shared/contracts/knowledge.js";

const LOCALE_SET = new Set(KNOWLEDGE_LOCALES);
const TRANSITIONS = Object.freeze({
  draft: new Set(["in_review", "archived"]),
  in_review: new Set(["approved", "rejected", "archived"]),
  approved: new Set(["published", "archived"]),
  published: new Set(["archived"]),
  rejected: new Set(["archived"]),
  archived: new Set(),
});

export class KnowledgeServiceError extends Error {
  constructor(code, message, { status = 400, category = "validation", retryable = false, details } = {}) {
    super(message);
    this.name = "KnowledgeServiceError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
    if (details !== undefined) this.details = details;
  }
}

function nowValue(now) {
  const value = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(value.getTime())) throw new KnowledgeServiceError("knowledge_time_invalid", "Knowledge time is invalid.");
  return value;
}

function uuid(value, field) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""))) {
    throw new KnowledgeServiceError("knowledge_identifier_invalid", `${field} is invalid.`);
  }
  return value;
}

function requireActor(actor, permission) {
  const actorId = actor?.id;
  if (!actorId) throw new KnowledgeServiceError("knowledge_actor_required", "A staff actor is required.", { status: 401, category: "authentication" });
  uuid(actorId, "Knowledge actor");
  if (!Array.isArray(actor.permissions) || !actor.permissions.includes(permission)) {
    throw new KnowledgeServiceError("knowledge_permission_denied", "The staff actor lacks the required knowledge permission.", { status: 403, category: "authorization" });
  }
  return actorId;
}

function validateKey(value) {
  const parsed = knowledgeKeySchema.safeParse(value);
  if (!parsed.success) throw new KnowledgeServiceError("knowledge_key_invalid", "Knowledge key is invalid.");
  return parsed.data;
}

function validateLocale(value) {
  const locale = String(value || "").trim();
  if (!LOCALE_SET.has(locale)) throw new KnowledgeServiceError("knowledge_locale_unsupported", "The requested knowledge locale is not supported.");
  return locale;
}

function validateContent(content, contentType) {
  const parsed = parseKnowledgeContent(content, contentType);
  if (!parsed.success) {
    throw new KnowledgeServiceError("knowledge_content_invalid", "Knowledge content failed the approved content contract.", {
      details: { issueCount: parsed.error.issues.length },
    });
  }
  return parsed.data;
}

function contentHash(content) {
  return createHash("sha256").update(canonicalKnowledgeJson(content), "utf8").digest("hex");
}

function timestamp(value, field, { nullable = false } = {}) {
  if ((value === undefined || value === null || value === "") && nullable) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new KnowledgeServiceError("knowledge_time_invalid", `${field} must be a valid timestamp.`);
  return parsed;
}

function expiryPair(effectiveAt, expiresAt) {
  const effective = timestamp(effectiveAt, "effectiveAt");
  const expires = timestamp(expiresAt, "expiresAt", { nullable: true });
  if (expires && expires <= effective) throw new KnowledgeServiceError("knowledge_expiry_invalid", "expiresAt must be after effectiveAt.");
  return { effective, expires };
}

function summaryEntry(entry) {
  return entry ? {
    knowledgeKey: entry.knowledgeKey,
    category: entry.category,
    contentType: entry.contentType,
    locale: entry.locale,
    lifecycleStatus: entry.lifecycleStatus,
  } : {};
}

function summaryVersion(version) {
  return version ? {
    versionNumber: version.versionNumber,
    status: version.status,
    contentHash: version.contentHash,
    effectiveAt: version.effectiveAt,
    expiresAt: version.expiresAt,
    supersedesVersionId: version.supersedesVersionId,
  } : {};
}

function aggregate(entry, versions) {
  return { ...entry, versions: [...versions] };
}

function unavailableServiceError() {
  return new KnowledgeServiceError(
    "knowledge_gateway_unavailable",
    "The knowledge gateway requires PostgreSQL runtime mode.",
    { status: 503, category: "dependency", retryable: true },
  );
}

export function createKnowledgeService({ pool, repositories, now = () => new Date() } = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required for the knowledge service.");
  if (!repositories?.knowledgeEntryRepository || !repositories?.knowledgeVersionRepository || !repositories?.auditEventRepository) {
    throw new TypeError("Knowledge and audit repositories are required.");
  }

  function txRepositories(client) {
    return createPostgresRepositories({ pool, client });
  }

  async function audit(auditRepository, { actorId, action, resourceType, resourceId, beforeSummary, afterSummary, requestId }) {
    return auditRepository.create({
      actorType: "staff",
      actorId,
      action,
      resourceType,
      resourceId,
      beforeSummary,
      afterSummary,
      requestId: requestId || null,
    });
  }

  async function loadAggregate(entryRepository, versionRepository, entryId, options = {}) {
    const entry = await entryRepository.findById(entryId, options);
    if (!entry) return undefined;
    return aggregate(entry, await versionRepository.listForEntry(entryId));
  }

  async function createEntry(input = {}, actor, options = {}) {
    const actorId = requireActor(actor, "knowledge.create");
    const key = validateKey(input.knowledgeKey);
    const locale = validateLocale(input.locale);
    const category = String(input.category || "");
    const contentType = String(input.contentType || "");
    if (!KNOWLEDGE_CATEGORIES.includes(category) || category !== contentType) {
      throw new KnowledgeServiceError("knowledge_content_type_mismatch", "Knowledge category and content type must match.");
    }
    const content = validateContent(input.content, contentType);
    const { effective, expires } = expiryPair(input.effectiveAt || nowValue(now()), input.expiresAt);
    if (input.supersedesVersionId) throw new KnowledgeServiceError("knowledge_supersession_invalid", "An initial knowledge version cannot supersede another version.");
    return withTransaction(pool, async (client) => {
      const tx = txRepositories(client);
      const entry = await tx.knowledgeEntryRepository.create({
        knowledgeKey: key,
        category,
        contentType,
        locale,
        ownerStaffUserId: actorId,
      });
      const version = await tx.knowledgeVersionRepository.create({
        entryId: entry.id,
        versionNumber: 1,
        content,
        contentHash: contentHash(content),
        createdByStaffUserId: actorId,
        effectiveAt: effective,
        expiresAt: expires,
        internalReviewNote: input.internalReviewNote || null,
      });
      await audit(tx.auditEventRepository, {
        actorId,
        action: "knowledge.entry.created",
        resourceType: "knowledge_entry",
        resourceId: entry.id,
        beforeSummary: {},
        afterSummary: summaryEntry(entry),
        requestId: options.requestId,
      });
      await audit(tx.auditEventRepository, {
        actorId,
        action: "knowledge.version.created",
        resourceType: "knowledge_version",
        resourceId: version.id,
        beforeSummary: {},
        afterSummary: summaryVersion(version),
        requestId: options.requestId,
      });
      return aggregate(entry, [version]);
    });
  }

  async function createDraftVersion(entryId, input = {}, actor, options = {}) {
    const actorId = requireActor(actor, "knowledge.edit_draft");
    uuid(entryId, "Knowledge entry");
    const { effective, expires } = expiryPair(input.effectiveAt || nowValue(now()), input.expiresAt);
    return withTransaction(pool, async (client) => {
      const tx = txRepositories(client);
      const entry = await tx.knowledgeEntryRepository.findById(entryId, { forUpdate: true });
      if (!entry) return undefined;
      if (entry.lifecycleStatus === "archived") throw new KnowledgeServiceError("knowledge_entry_archived", "Archived knowledge entries cannot receive new versions.");
      const content = validateContent(input.content, entry.contentType);
      const versions = await tx.knowledgeVersionRepository.listForEntry(entry.id);
      const supersedes = input.supersedesVersionId ? uuid(input.supersedesVersionId, "Superseded knowledge version") : null;
      if (supersedes && !versions.some((version) => version.id === supersedes)) throw new KnowledgeServiceError("knowledge_supersession_invalid", "The superseded version must belong to the same knowledge entry.");
      const version = await tx.knowledgeVersionRepository.create({
        entryId: entry.id,
        versionNumber: Math.max(0, ...versions.map((versionRow) => versionRow.versionNumber)) + 1,
        content,
        contentHash: contentHash(content),
        createdByStaffUserId: actorId,
        effectiveAt: effective,
        expiresAt: expires,
        supersedesVersionId: supersedes,
        internalReviewNote: input.internalReviewNote || null,
      });
      await audit(tx.auditEventRepository, {
        actorId,
        action: "knowledge.version.created",
        resourceType: "knowledge_version",
        resourceId: version.id,
        beforeSummary: {},
        afterSummary: summaryVersion(version),
        requestId: options.requestId,
      });
      return aggregate(entry, [...versions, version]);
    });
  }

  async function updateDraftVersion(versionId, input = {}, actor, options = {}) {
    const actorId = requireActor(actor, "knowledge.edit_draft");
    uuid(versionId, "Knowledge version");
    return withTransaction(pool, async (client) => {
      const tx = txRepositories(client);
      const version = await tx.knowledgeVersionRepository.findById(versionId, { forUpdate: true });
      if (!version) return undefined;
      const entry = await tx.knowledgeEntryRepository.findById(version.entryId, { forUpdate: true });
      if (!entry) return undefined;
      if (entry.lifecycleStatus === "archived") throw new KnowledgeServiceError("knowledge_entry_archived", "Archived knowledge entries cannot be edited.");
      if (version.status !== "draft") throw new KnowledgeServiceError("knowledge_version_immutable", "Only draft knowledge versions can be edited.");
      const content = validateContent(input.content, entry.contentType);
      const { effective, expires } = expiryPair(input.effectiveAt || version.effectiveAt, input.expiresAt === undefined ? version.expiresAt : input.expiresAt);
      const updated = await tx.knowledgeVersionRepository.updateDraft(version.id, {
        content,
        contentHash: contentHash(content),
        effectiveAt: effective,
        expiresAt: expires,
        internalReviewNote: input.internalReviewNote === undefined ? version.internalReviewNote : input.internalReviewNote,
        now: nowValue(now()),
      });
      if (!updated) throw new KnowledgeServiceError("knowledge_version_immutable", "Only draft knowledge versions can be edited.");
      await audit(tx.auditEventRepository, {
        actorId,
        action: "knowledge.version.draft_updated",
        resourceType: "knowledge_version",
        resourceId: updated.id,
        beforeSummary: summaryVersion(version),
        afterSummary: summaryVersion(updated),
        requestId: options.requestId,
      });
      return aggregate(entry, await tx.knowledgeVersionRepository.listForEntry(entry.id));
    });
  }

  async function transitionVersion(versionId, nextStatus, actor, options = {}) {
    const permission = nextStatus === "in_review"
      ? "knowledge.submit_review"
      : nextStatus === "approved"
        ? "knowledge.approve"
        : nextStatus === "rejected"
          ? "knowledge.review"
        : nextStatus === "published"
          ? "knowledge.publish"
          : "knowledge.archive";
    const actorId = requireActor(actor, permission);
    uuid(versionId, "Knowledge version");
    return withTransaction(pool, async (client) => {
      const tx = txRepositories(client);
      const version = await tx.knowledgeVersionRepository.findById(versionId, { forUpdate: true });
      if (!version) return undefined;
      const entry = await tx.knowledgeEntryRepository.findById(version.entryId, { forUpdate: true });
      if (!entry) return undefined;
      if (nextStatus !== "archived" && entry.lifecycleStatus === "archived") throw new KnowledgeServiceError("knowledge_entry_archived", "Archived knowledge entries cannot be published.");
      if (version.status === nextStatus) return aggregate(entry, await tx.knowledgeVersionRepository.listForEntry(entry.id));
      if (!TRANSITIONS[version.status]?.has(nextStatus)) {
        throw new KnowledgeServiceError("knowledge_transition_invalid", `Knowledge version cannot transition from ${version.status} to ${nextStatus}.`);
      }
      if (nextStatus === "published" && version.expiresAt && new Date(version.expiresAt) <= new Date(version.effectiveAt)) {
        throw new KnowledgeServiceError("knowledge_expiry_invalid", "A published version must have a valid effective window.");
      }
      const updated = await tx.knowledgeVersionRepository.transition(version.id, {
        nextStatus,
        actorId,
        now: nowValue(now()),
        rejectionReason: options.rejectionReason,
        internalReviewNote: options.internalReviewNote,
      });
      await audit(tx.auditEventRepository, {
        actorId,
        action: `knowledge.version.${nextStatus}`,
        resourceType: "knowledge_version",
        resourceId: version.id,
        beforeSummary: summaryVersion(version),
        afterSummary: summaryVersion(updated),
        requestId: options.requestId,
      });
      return aggregate(entry, await tx.knowledgeVersionRepository.listForEntry(entry.id));
    });
  }

  async function archiveEntry(entryId, actor, options = {}) {
    const actorId = requireActor(actor, "knowledge.archive");
    uuid(entryId, "Knowledge entry");
    return withTransaction(pool, async (client) => {
      const tx = txRepositories(client);
      const entry = await tx.knowledgeEntryRepository.findById(entryId, { forUpdate: true });
      if (!entry) return undefined;
      if (entry.lifecycleStatus === "archived") return aggregate(entry, await tx.knowledgeVersionRepository.listForEntry(entry.id));
      const updated = await tx.knowledgeEntryRepository.updateLifecycle(entry.id, {
        status: "archived",
        archivedByStaffUserId: actorId,
        now: nowValue(now()),
      });
      await audit(tx.auditEventRepository, {
        actorId,
        action: "knowledge.entry.archived",
        resourceType: "knowledge_entry",
        resourceId: entry.id,
        beforeSummary: summaryEntry(entry),
        afterSummary: summaryEntry(updated),
        requestId: options.requestId,
      });
      return aggregate(updated, await tx.knowledgeVersionRepository.listForEntry(updated.id));
    });
  }

  async function listEntries({ limit, offset, category, locale, includeArchived = false } = {}, actor) {
    requireActor(actor, "knowledge.read_internal");
    const result = await repositories.knowledgeEntryRepository.list({ limit, offset, category, locale, includeArchived });
    const items = await Promise.all(result.items.map(async (entry) => aggregate(entry, await repositories.knowledgeVersionRepository.listForEntry(entry.id))));
    return { total: result.total, items };
  }

  async function getEntry(entryId, actor) {
    requireActor(actor, "knowledge.read_internal");
    uuid(entryId, "Knowledge entry");
    return loadAggregate(repositories.knowledgeEntryRepository, repositories.knowledgeVersionRepository, entryId);
  }

  async function history(entryId, actor) {
    requireActor(actor, "knowledge.read_history");
    uuid(entryId, "Knowledge entry");
    return repositories.knowledgeVersionRepository.listForEntry(entryId);
  }

  async function auditHistory(resourceType, resourceId, actor) {
    requireActor(actor, "knowledge.read_history");
    uuid(resourceId, "Audit resource");
    return repositories.auditEventRepository.listForResource(resourceType, resourceId);
  }

  async function getApprovedGuidance({ knowledgeKey, locale, now: requestedNow } = {}) {
    const key = validateKey(knowledgeKey);
    const requestedLocale = validateLocale(locale);
    const at = nowValue(requestedNow || now());
    const entry = await repositories.knowledgeEntryRepository.findByKeyLocale(key, requestedLocale);
    if (!entry) {
      const otherLocale = await repositories.knowledgeEntryRepository.findAnyByKey(key);
      return { status: otherLocale ? "locale_unavailable" : "not_found", found: false, guidance: null };
    }
    if (entry.lifecycleStatus === "archived") return { status: "archived", found: false, guidance: null };
    const version = await repositories.knowledgeVersionRepository.findEligiblePublished(entry.id, { now: at });
    if (version) {
      const safeContent = validateContent(version.content, entry.contentType);
      return {
        status: "found",
        found: true,
        guidance: {
          knowledgeKey: entry.knowledgeKey,
          category: entry.category,
          contentType: entry.contentType,
          locale: entry.locale,
          versionNumber: version.versionNumber,
          effectiveAt: version.effectiveAt,
          expiresAt: version.expiresAt,
          content: safeContent,
        },
      };
    }
    const versions = await repositories.knowledgeVersionRepository.listForEntry(entry.id);
    const future = versions.some((candidate) => candidate.status === "published" && new Date(candidate.effectiveAt) > at);
    const expired = versions.some((candidate) => candidate.status === "published" && candidate.expiresAt && new Date(candidate.expiresAt) <= at);
    return { status: future ? "not_yet_effective" : expired ? "expired" : "not_found", found: false, guidance: null };
  }

  return Object.freeze({
    createEntry,
    createDraftVersion,
    updateDraftVersion,
    submitForReview: (versionId, actor, options) => transitionVersion(versionId, "in_review", actor, options),
    approveVersion: (versionId, actor, options) => transitionVersion(versionId, "approved", actor, options),
    rejectVersion: (versionId, rejectionReason, actor, options = {}) => transitionVersion(versionId, "rejected", actor, { ...options, rejectionReason }),
    publishVersion: (versionId, actor, options) => transitionVersion(versionId, "published", actor, options),
    archiveVersion: (versionId, actor, options) => transitionVersion(versionId, "archived", actor, options),
    archiveEntry,
    listEntries,
    getEntry,
    history,
    auditHistory,
    getApprovedGuidance,
  });
}

export function createUnavailableKnowledgeService() {
  const unavailable = async () => { throw unavailableServiceError(); };
  return Object.freeze({
    createEntry: unavailable,
    createDraftVersion: unavailable,
    updateDraftVersion: unavailable,
    submitForReview: unavailable,
    approveVersion: unavailable,
    rejectVersion: unavailable,
    publishVersion: unavailable,
    archiveVersion: unavailable,
    archiveEntry: unavailable,
    listEntries: unavailable,
    getEntry: unavailable,
    history: unavailable,
    auditHistory: unavailable,
    async getApprovedGuidance() { return { status: "not_found", found: false, guidance: null }; },
  });
}
