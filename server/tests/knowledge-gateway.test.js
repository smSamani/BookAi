import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { createIsolatedTestDatabase, probeTestDatabase } from "../db/testDatabase.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { createKnowledgeService, KnowledgeServiceError } from "../services/knowledgeService.js";
import { permissionsForRoles } from "../security/permissions.js";

const availability = await probeTestDatabase();
const allKnowledgePermissions = [
  "knowledge.read_internal",
  "knowledge.create",
  "knowledge.edit_draft",
  "knowledge.submit_review",
  "knowledge.review",
  "knowledge.publish",
  "knowledge.archive",
  "knowledge.read_history",
];

function environment() {
  return {
    NODE_ENV: "test",
    PERSISTENCE_DRIVER: "postgres",
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL || "disable",
  };
}

function actor(id, permissions = allKnowledgePermissions) {
  return { id, permissions };
}

function guidance(body, title = "Approved guidance") {
  return { title, body };
}

async function insertStaff(pool, id, loginIdentity) {
  await pool.query(
    "INSERT INTO staff_users (id, login_identity, display_name) VALUES ($1, $2, $3)",
    [id, loginIdentity, loginIdentity],
  );
}

describe("approved knowledge and policy gateway", { skip: availability.available ? false : `Skipped: ${availability.reason || "TEST_DATABASE_URL unavailable"}` }, () => {
  let database;
  let repositories;
  let service;
  let adminId;
  let reviewerId;
  let limitedId;

  before(async () => {
    database = await createIsolatedTestDatabase({ env: environment() });
    adminId = randomUUID();
    reviewerId = randomUUID();
    limitedId = randomUUID();
    await insertStaff(database.pool, adminId, "knowledge-admin");
    await insertStaff(database.pool, reviewerId, "knowledge-reviewer");
    await insertStaff(database.pool, limitedId, "knowledge-reader");
    repositories = createPostgresRepositories({ pool: database.pool });
    service = createKnowledgeService({ pool: database.pool, repositories });
  });

  after(async () => {
    if (database) await database.cleanup();
  });

  it("keeps drafts private until explicit review and publication, with attributed audit events", async () => {
    const entry = await service.createEntry({
      knowledgeKey: "estimate.policy",
      category: "approved_guidance",
      contentType: "approved_guidance",
      locale: "en",
      content: guidance("An estimate is reviewed before repair work begins."),
      internalReviewNote: "Staff-only review note.",
    }, actor(adminId), { requestId: "knowledge-test-create" });
    assert.equal(entry.versions[0].status, "draft");

    const hiddenDraft = await service.getApprovedGuidance({ knowledgeKey: "estimate.policy", locale: "en" });
    assert.deepEqual(hiddenDraft, { status: "not_found", found: false, guidance: null });

    await assert.rejects(
      service.createEntry({
        knowledgeKey: "unauthorized.entry",
        category: "faq",
        contentType: "faq",
        locale: "en",
        content: guidance("No unauthorized write."),
      }, actor(limitedId, ["knowledge.read_internal"])),
      (error) => error instanceof KnowledgeServiceError && error.code === "knowledge_permission_denied",
    );

    const versionId = entry.versions[0].id;
    await service.submitForReview(versionId, actor(reviewerId, ["knowledge.submit_review"]));
    await service.approveVersion(versionId, actor(reviewerId, ["knowledge.approve"]));
    const published = await service.publishVersion(versionId, actor(adminId, ["knowledge.publish"]));
    assert.equal(published.versions[0].status, "published");

    const visible = await service.getApprovedGuidance({ knowledgeKey: "estimate.policy", locale: "en" });
    assert.equal(visible.status, "found");
    assert.equal(visible.guidance.versionNumber, 1);
    assert.equal(visible.guidance.content.body, "An estimate is reviewed before repair work begins.");
    assert.equal("entryId" in visible.guidance, false);
    assert.equal("internalReviewNote" in visible.guidance, false);
    assert.equal("ownerStaffUserId" in visible.guidance, false);

    const audit = await repositories.auditEventRepository.listForResource("knowledge_entry", entry.id);
    assert.deepEqual(audit.map((event) => event.action), ["knowledge.entry.created"]);
    const versionAudit = await repositories.auditEventRepository.listForResource("knowledge_version", versionId);
    assert.deepEqual(versionAudit.map((event) => event.action), [
      "knowledge.version.created",
      "knowledge.version.in_review",
      "knowledge.version.approved",
      "knowledge.version.published",
    ]);
    assert.equal(versionAudit.every((event) => event.actorType === "staff"), true);
    assert.equal(versionAudit.at(-1).actorId, adminId);
    assert.equal(versionAudit.at(-1).afterSummary.contentHash.length, 64);
    assert.equal(JSON.stringify(versionAudit).includes("Staff-only review note."), false);
  });

  it("uses exact locale matching and scheduled version precedence without fallback", async () => {
    const entry = await service.createEntry({
      knowledgeKey: "repair.chat.guidance",
      category: "approved_guidance",
      contentType: "approved_guidance",
      locale: "en",
      content: guidance("Use Track Repair for technician-specific questions."),
    }, actor(adminId));
    const firstVersionId = entry.versions[0].id;
    await service.submitForReview(firstVersionId, actor(adminId, ["knowledge.submit_review"]));
    await service.approveVersion(firstVersionId, actor(adminId, ["knowledge.approve"]));
    await service.publishVersion(firstVersionId, actor(adminId, ["knowledge.publish"]));

    const future = new Date(Date.now() + 60_000).toISOString();
    const replacement = await service.createDraftVersion(entry.id, {
      content: guidance("Use the current Track Repair page and Repair Chat."),
      effectiveAt: future,
      supersedesVersionId: firstVersionId,
    }, actor(adminId));
    const futureVersionId = replacement.versions.find((version) => version.versionNumber === 2).id;
    await service.submitForReview(futureVersionId, actor(adminId, ["knowledge.submit_review"]));
    await service.approveVersion(futureVersionId, actor(adminId, ["knowledge.approve"]));
    await service.publishVersion(futureVersionId, actor(adminId, ["knowledge.publish"]));

    const beforeEffective = await service.getApprovedGuidance({ knowledgeKey: entry.knowledgeKey, locale: "en" });
    assert.equal(beforeEffective.guidance.versionNumber, 1);
    const afterEffective = await service.getApprovedGuidance({
      knowledgeKey: entry.knowledgeKey,
      locale: "en",
      now: new Date(Date.now() + 120_000),
    });
    assert.equal(afterEffective.guidance.versionNumber, 2);

    const turkish = await service.createEntry({
      knowledgeKey: "repair.chat.guidance.tr",
      category: "approved_guidance",
      contentType: "approved_guidance",
      locale: "tr",
      content: guidance("Teknisyen soruları için Onarımı Takip Et sayfasını kullanın."),
    }, actor(adminId));
    await service.submitForReview(turkish.versions[0].id, actor(adminId, ["knowledge.submit_review"]));
    await service.approveVersion(turkish.versions[0].id, actor(adminId, ["knowledge.approve"]));
    await service.publishVersion(turkish.versions[0].id, actor(adminId, ["knowledge.publish"]));
    const noFallback = await service.getApprovedGuidance({ knowledgeKey: "repair.chat.guidance.tr", locale: "en" });
    assert.deepEqual(noFallback, { status: "locale_unavailable", found: false, guidance: null });
  });

  it("hides expired and archived content and preserves the full history", async () => {
    const effectiveAt = new Date(Date.now() - 120_000).toISOString();
    const expiresAt = new Date(Date.now() - 60_000).toISOString();
    const entry = await service.createEntry({
      knowledgeKey: "expired.warranty.wording",
      category: "faq",
      contentType: "faq",
      locale: "en",
      content: guidance("Warranty wording awaiting renewal."),
      effectiveAt,
      expiresAt,
    }, actor(adminId));
    const versionId = entry.versions[0].id;
    await service.submitForReview(versionId, actor(adminId, ["knowledge.submit_review"]));
    await service.approveVersion(versionId, actor(adminId, ["knowledge.approve"]));
    await service.publishVersion(versionId, actor(adminId, ["knowledge.publish"]));
    const expired = await service.getApprovedGuidance({ knowledgeKey: entry.knowledgeKey, locale: "en" });
    assert.deepEqual(expired, { status: "expired", found: false, guidance: null });

    const archived = await service.archiveEntry(entry.id, actor(adminId));
    assert.equal(archived.lifecycleStatus, "archived");
    const hidden = await service.getApprovedGuidance({ knowledgeKey: entry.knowledgeKey, locale: "en" });
    assert.deepEqual(hidden, { status: "archived", found: false, guidance: null });
    const history = await service.history(entry.id, actor(adminId));
    assert.equal(history.length, 1);
    assert.equal(history[0].status, "published");
    assert.equal(history[0].internalReviewNote, null);
  });

  it("allocates monotonic version numbers under concurrent draft creation", async () => {
    const entry = await service.createEntry({
      knowledgeKey: "concurrency.policy",
      category: "approved_guidance",
      contentType: "approved_guidance",
      locale: "en",
      content: guidance("Initial content."),
    }, actor(adminId));
    const results = await Promise.all(Array.from({ length: 8 }, (_, index) => service.createDraftVersion(entry.id, {
      content: guidance(`Concurrent draft ${index}.`),
    }, actor(adminId))));
    assert.equal(results.length, 8);
    const versions = await service.history(entry.id, actor(adminId));
    assert.deepEqual(versions.map((version) => version.versionNumber), [9, 8, 7, 6, 5, 4, 3, 2, 1]);
    assert.equal(new Set(versions.map((version) => version.versionNumber)).size, 9);
  });

  it("keeps permission ownership in the staff principal rather than request data", () => {
    assert.equal(permissionsForRoles(["admin"]).includes("knowledge.publish"), true);
    assert.equal(permissionsForRoles(["support"]).includes("knowledge.publish"), false);
    assert.equal(permissionsForRoles(["support"]).includes("knowledge.read_internal"), true);
  });
});
