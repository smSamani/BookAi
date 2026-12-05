import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, after, before, it, test } from "node:test";
import { backupTestSchema, detectPostgresTools, reconcileSchemaCounts, restoreTestSchema } from "../db/backupRestore.js";
import { createIsolatedTestDatabase, dropGeneratedTestSchema, probeTestDatabase } from "../db/testDatabase.js";
import { createTestSchemaName, isStrictPostgresTests } from "../db/testSafety.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";

const [availability, tools] = await Promise.all([probeTestDatabase(), detectPostgresTools()]);
const canRun = availability.available && Boolean(tools.pg_dump && tools.psql);

if (isStrictPostgresTests() && !canRun) {
  test("strict backup mode requires a safe database and pg_dump/psql", () => {
    throw new Error("REQUIRE_POSTGRES_TESTS=true but backup/restore prerequisites are unavailable.");
  });
}

describe("isolated PostgreSQL backup and restore", { skip: canRun ? false : `Skipped: ${availability.reason || "safe PostgreSQL target unavailable"}${tools.pg_dump && tools.psql ? "" : "; pg_dump/psql unavailable"}` }, () => {
  let database;
  let tempDirectory;

  before(async () => {
    database = await createIsolatedTestDatabase();
    tempDirectory = await mkdtemp(join(tmpdir(), "ifixnow-backup-restore-"));
  });

  after(async () => {
    if (database) await database.cleanup();
    if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true });
  });

  it("backs up one generated schema and restores it into a different generated schema", async () => {
    const targetSchema = createTestSchemaName();
    try {
      const repositories = createPostgresRepositories({ pool: database.pool });
      const input = {
        id: "77777777-7777-4777-8777-777777777777",
        reference: "ATA-20260802-BKP001",
        customer: { name: "Fictional Backup Customer", phone: "fixture-backup-phone", email: "backup@example.test" },
        device: { id: "apple-iphone-15", brand: "Apple", model: "iPhone 15", category: "smartphone", series: "iPhone", releaseYear: 2023, repairTier: "standard", partsProfile: "stocked", custom: false },
        issues: [{ id: "screen", name: "Screen Replacement" }],
        serviceMethod: "pickup",
        serviceArea: { postcode: "34000", serviceAvailable: true, serviceMethod: "pickup", provinceCode: "34", province: "Istanbul", hubCode: "IST-EU" },
        estimate: { currency: "TRY", minPrice: 100, maxPrice: 200, timeEstimate: "1 Hour", estimatedMinutes: 60, partsAvailability: "in_stock", issues: [], warnings: [], assumptions: [], version: "fixture", manualAssessmentRequired: false },
        intake: { description: "Fixture backup data.", voiceSummary: null, photoIds: [] },
        statusHistory: [{ status: "submitted", note: "Fixture", at: "2026-08-02T12:00:00.000Z", actor: "system" }],
      };
      await repositories.bookingRepository.createBooking(input);
      const dumpPath = join(tempDirectory, "fixture.sql");
      const backup = await backupTestSchema({ config: database.config, schema: database.schema, outputPath: dumpPath, tools });
      assert.equal(backup.status, "passed");
      const restored = await restoreTestSchema({
        config: database.config,
        dumpPath,
        sourceSchema: database.schema,
        targetSchema,
        tools,
      });
      assert.equal(restored.status, "passed");
      const counts = await reconcileSchemaCounts({ rawPool: database.rawPool, sourceSchema: database.schema, targetSchema, tables: ["customers", "bookings", "booking_status_history"] });
      assert.deepEqual(counts.bookings, { source: 1, target: 1 });
      assert.deepEqual(counts.customers, { source: 1, target: 1 });
    } finally {
      await dropGeneratedTestSchema({ rawPool: database.rawPool, schema: targetSchema });
    }
  });
});
