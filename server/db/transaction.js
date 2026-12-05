import { mapPostgresError } from "../repositories/repositoryErrors.js";

export async function withTransaction(pool, callback) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with connect() is required.");
  }
  if (typeof callback !== "function") throw new TypeError("A transaction callback is required.");

  let client;
  try {
    client = await pool.connect();
  } catch (error) {
    throw mapPostgresError(error, "transaction connection");
  }
  let transactionStarted = false;
  try {
    try {
      await client.query("BEGIN");
    } catch (error) {
      throw mapPostgresError(error, "transaction begin");
    }
    transactionStarted = true;
    const result = await callback(client);
    try {
      await client.query("COMMIT");
    } catch (error) {
      throw mapPostgresError(error, "transaction commit");
    }
    return result;
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
