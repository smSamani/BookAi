import { getDatabaseConfig } from "./config.js";
import { getMigrationStatus, redactDatabaseErrorMessage, runMigrations } from "./migrationRunner.js";
import { createDatabasePool } from "./pool.js";

const isStatusCommand = process.argv.slice(2).includes("--status");
const unsupportedArguments = process.argv.slice(2).filter((argument) => argument !== "--status");

async function main() {
  if (unsupportedArguments.length > 0) {
    throw new Error(`Unsupported database command argument: ${unsupportedArguments[0]}`);
  }
  const config = getDatabaseConfig({ purpose: "migration" });
  const pool = createDatabasePool({ config });
  try {
    if (isStatusCommand) {
      const status = await getMigrationStatus({ pool });
      for (const entry of status) {
        console.log(`${entry.migration.version} ${entry.migration.filename} ${entry.state}`);
      }
      return;
    }
    const result = await runMigrations({ pool });
    if (result.applied.length === 0) {
      console.log("No pending migrations.");
      return;
    }
    console.log(`Applied ${result.applied.length} migration(s): ${result.applied.map(({ version }) => version).join(", ")}.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Database migration command failed: ${redactDatabaseErrorMessage(error)}`);
  process.exitCode = 1;
});
