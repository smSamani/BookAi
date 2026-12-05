import { createHash, randomUUID } from "node:crypto";
import {
  repositoryConflict,
  repositoryNotFound,
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";

const IDEMPOTENCY_COLUMNS = [
  "id",
  "idempotency_key",
  "request_fingerprint",
  "status",
  "booking_id",
  "booking_reference",
  "response_payload",
  "failure_code",
  "created_at",
  "updated_at",
  "expires_at",
].join(", ");
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;
const FINGERPRINT_PATTERN = /^[0-9a-f]{64}$/;
const BOOKING_REFERENCE_PATTERN = /^ATA-\d{8}-[A-Z0-9]{6}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INSERT_IDEMPOTENCY = `
  INSERT INTO booking_idempotency_records (
    id, idempotency_key, request_fingerprint, status, created_at, updated_at, expires_at
  ) VALUES ($1, $2, $3, 'processing', $4, $4, $5)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING ${IDEMPOTENCY_COLUMNS}
`;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function validateKey(key) {
  if (typeof key !== "string" || !IDEMPOTENCY_KEY_PATTERN.test(key)
    || ["__proto__", "constructor", "prototype"].includes(key.toLowerCase())) {
    throw repositoryValidationError("Idempotency key has an invalid format.");
  }
  return key;
}

function validateFingerprint(fingerprint) {
  if (typeof fingerprint !== "string" || !FINGERPRINT_PATTERN.test(fingerprint)) {
    throw repositoryValidationError("Request fingerprint must be a lowercase SHA-256 value.");
  }
  return fingerprint;
}

function uuidOrNull(value, field) {
  if (value === undefined || value === null || value === "") return null;
  if (!UUID_PATTERN.test(String(value))) throw repositoryValidationError(`${field} must be a UUID.`);
  return String(value);
}

function referenceOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  if (!BOOKING_REFERENCE_PATTERN.test(String(value))) throw repositoryValidationError("bookingReference has an invalid format.");
  return String(value);
}

function timestamp(value, field, fallback = new Date()) {
  const candidate = value === undefined || value === null ? fallback : value;
  const date = candidate instanceof Date ? candidate : new Date(candidate);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError(`${field} must be a valid timestamp.`);
  return date.toISOString();
}

function responsePayload(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw repositoryValidationError("Idempotency replay payload must be a JSON object.");
  }
  return value;
}

function rowToDomain(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    key: row.idempotency_key,
    fingerprint: row.request_fingerprint,
    status: row.status,
    bookingId: row.booking_id || null,
    bookingReference: row.booking_reference || null,
    response: row.response_payload || null,
    failureCode: row.failure_code || null,
    createdAt: timestamp(row.created_at, "created_at"),
    updatedAt: timestamp(row.updated_at, "updated_at"),
    expiresAt: row.expires_at ? timestamp(row.expires_at, "expires_at") : null,
  };
}

function expired(record) {
  return Boolean(record?.expiresAt && Date.parse(record.expiresAt) <= Date.now());
}

export function createPostgresIdempotencyRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  async function findRecord(key) {
    const result = await executor.query(
      `SELECT ${IDEMPOTENCY_COLUMNS}
       FROM booking_idempotency_records
       WHERE idempotency_key = $1`,
      [key],
    );
    return result.rows[0] ? rowToDomain(result.rows[0]) : undefined;
  }

  async function updateRecord({ key, fingerprint, query, values, operation }) {
    return run(operation, async () => {
      const result = await executor.query(query, values);
      if (result.rows[0]) return rowToDomain(result.rows[0]);
      const current = await findRecord(key);
      if (!current) throw repositoryNotFound("Idempotency record");
      if (current.fingerprint !== fingerprint) throw repositoryConflict("Idempotency key belongs to a different request.");
      throw repositoryNotFound("Idempotency reservation");
    });
  }

  return Object.freeze({
    async reserve({ key, fingerprint, expiresAt } = {}) {
      const idempotencyKey = validateKey(key);
      const requestFingerprint = validateFingerprint(fingerprint);
      const createdAt = new Date().toISOString();
      const expiry = timestamp(expiresAt, "expiresAt", new Date(Date.now() + 5 * 60 * 1000));
      return run("idempotency reservation", async () => {
        const inserted = await executor.query(INSERT_IDEMPOTENCY, [
          randomUUID(),
          idempotencyKey,
          requestFingerprint,
          createdAt,
          expiry,
        ]);
        if (inserted.rows[0]) return { status: "reserved", record: rowToDomain(inserted.rows[0]) };

        const existing = await findRecord(idempotencyKey);
        if (!existing) throw repositoryNotFound("Idempotency record");
        if(existing.status==="fenced")return {status:"conflict",record:existing};
        if (existing.fingerprint !== requestFingerprint) return { status: "conflict", record: existing };
        if (existing.status === "completed" && existing.response && !expired(existing)) {
          return { status: "replay", record: existing, response: existing.response };
        }
        if (existing.bookingId || existing.bookingReference) {
          return { status: "reconcile", record: existing };
        }
        if (existing.status === "processing" && !expired(existing)) {
          return { status: "in_progress", record: existing };
        }

        const reset = await executor.query(
          `UPDATE booking_idempotency_records
           SET status = 'processing', booking_id = NULL, booking_reference = NULL,
               response_payload = NULL, failure_code = NULL,
               request_fingerprint = $2, created_at = $3, updated_at = $3, expires_at = $4
           WHERE id = $1
           RETURNING ${IDEMPOTENCY_COLUMNS}`,
          [existing.id, requestFingerprint, createdAt, expiry],
        );
        return { status: "reserved", record: rowToDomain(reset.rows[0]) };
      });
    },

    // Internal Core operation; caller binds this to the authorized, exact
    // paused reservation and its review ledger in the same transaction.
    async fenceUncreatedBooking({key}={}) {
      const idempotencyKey=validateKey(key);
      const marker=createHash("sha256").update("bookai-core-permanent-fence-v1:").update(idempotencyKey).digest("hex");
      return run("Core booking fence",async()=>{
        const inserted=await executor.query(`INSERT INTO booking_idempotency_records(
          id,idempotency_key,request_fingerprint,status,failure_code,created_at,updated_at,expires_at)
          VALUES($1,$2,$3,'fenced','bookai_reservation_fenced',now(),now(),NULL)
          ON CONFLICT(idempotency_key) DO NOTHING RETURNING ${IDEMPOTENCY_COLUMNS}`,
          [randomUUID(),idempotencyKey,marker]);
        const record=inserted.rows[0]?rowToDomain(inserted.rows[0]):await findRecord(idempotencyKey);
        // Another transaction's unique-index entry is waited on by INSERT.
        // Never convert ambiguous or old failed records into negative evidence.
        if(record?.status==="fenced"&&record.fingerprint===marker&&!record.bookingId&&!record.bookingReference&&!record.expiresAt)
          return {status:"fenced",record};
        return {status:"conflict"};
      });
    },

    async findByKey(key) {
      const idempotencyKey = validateKey(key);
      return run("idempotency lookup", () => findRecord(idempotencyKey));
    },

    async markCompleted({ key, fingerprint, response, bookingId, bookingReference } = {}) {
      const idempotencyKey = validateKey(key);
      const requestFingerprint = validateFingerprint(fingerprint);
      const payload = responsePayload(response);
      const id = uuidOrNull(bookingId, "bookingId");
      const reference = referenceOrNull(bookingReference);
      return updateRecord({
        key: idempotencyKey,
        fingerprint: requestFingerprint,
        operation: "idempotency completion",
        query: `UPDATE booking_idempotency_records
                SET status = 'completed', booking_id = COALESCE($3, booking_id),
                    booking_reference = COALESCE($4, booking_reference), response_payload = $5,
                    failure_code = NULL, updated_at = $6
                WHERE idempotency_key = $1 AND request_fingerprint = $2
                RETURNING ${IDEMPOTENCY_COLUMNS}`,
        values: [idempotencyKey, requestFingerprint, id, reference, payload, new Date().toISOString()],
      });
    },

    async markFailed({ key, fingerprint, failureCode = "booking_creation_failed", bookingId, bookingReference } = {}) {
      const idempotencyKey = validateKey(key);
      const requestFingerprint = validateFingerprint(fingerprint);
      const id = uuidOrNull(bookingId, "bookingId");
      const reference = referenceOrNull(bookingReference);
      if (typeof failureCode !== "string" || !failureCode.trim()) throw repositoryValidationError("failureCode is required.");
      return updateRecord({
        key: idempotencyKey,
        fingerprint: requestFingerprint,
        operation: "idempotency failure update",
        query: `UPDATE booking_idempotency_records
                SET status = 'failed', booking_id = COALESCE($3, booking_id),
                    booking_reference = COALESCE($4, booking_reference), response_payload = NULL,
                    failure_code = $5, updated_at = $6
                WHERE idempotency_key = $1 AND request_fingerprint = $2
                RETURNING ${IDEMPOTENCY_COLUMNS}`,
        values: [idempotencyKey, requestFingerprint, id, reference, failureCode, new Date().toISOString()],
      });
    },

    async reconcileCompletedBooking({ key, fingerprint, bookingId, bookingReference } = {}) {
      const idempotencyKey = validateKey(key);
      const requestFingerprint = validateFingerprint(fingerprint);
      const id = uuidOrNull(bookingId, "bookingId");
      const reference = referenceOrNull(bookingReference);
      if (!id && !reference) throw repositoryValidationError("A booking id or reference is required for reconciliation.");
      return updateRecord({
        key: idempotencyKey,
        fingerprint: requestFingerprint,
        operation: "idempotency reconciliation",
        query: `UPDATE booking_idempotency_records
                SET booking_id = COALESCE($3, booking_id), booking_reference = COALESCE($4, booking_reference),
                    updated_at = $5
                WHERE idempotency_key = $1 AND request_fingerprint = $2
                RETURNING ${IDEMPOTENCY_COLUMNS}`,
        values: [idempotencyKey, requestFingerprint, id, reference, new Date().toISOString()],
      });
    },

    async deleteExpired({ before } = {}) {
      const cutoff = timestamp(before, "before", new Date());
      return run("expired idempotency cleanup", async () => {
        const result = await executor.query(
          `DELETE FROM booking_idempotency_records
           WHERE expires_at IS NOT NULL AND expires_at < $1
             AND NOT EXISTS (SELECT 1 FROM normalized_turns turn
               JOIN conversations conversation ON conversation.id=turn.conversation_id
               JOIN channel_identities identity ON identity.id=conversation.channel_identity_id
               WHERE identity.channel='telegram' AND turn.bookai_booking_authorization_json->>'idempotencyKey'=booking_idempotency_records.idempotency_key)
           RETURNING id`,
          [cutoff],
        );
        return result.rowCount;
      });
    },
  });
}
