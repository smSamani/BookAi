import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { bookingResponseSchema } from "../../shared/contracts/index.js";
import { assertSafeTestStoragePath } from "../db/testSafety.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultStoragePath = join(__dirname, "..", "storage", "booking-idempotency.json");
const PROCESSING_STALE_AFTER_MS = 5 * 60 * 1000;

let storagePath = defaultStoragePath;
let storageOperation = Promise.resolve();
const keyOperations = new Map();

export function setBookingIdempotencyStoragePathForTests(filePath) {
  storagePath = assertSafeTestStoragePath(filePath);
}

export function resetBookingIdempotencyStoragePath() {
  storagePath = defaultStoragePath;
}

function withStorageLock(operation) {
  const next = storageOperation.then(operation, operation);
  storageOperation = next.catch(() => undefined);
  return next;
}

export function runWithBookingIdempotencyKey(key, operation) {
  const previous = keyOperations.get(key) || Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  keyOperations.set(key, current);
  return current.finally(() => {
    if (keyOperations.get(key) === current) keyOperations.delete(key);
  });
}

async function ensureStore() {
  await mkdir(dirname(storagePath), { recursive: true });
  try {
    await readFile(storagePath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeFile(storagePath, "[]\n", "utf8");
  }
}

async function readRecords() {
  await ensureStore();
  const raw = await readFile(storagePath, "utf8");
  const records = JSON.parse(raw);
  if (!Array.isArray(records)) throw new Error("Idempotency storage is invalid.");
  return records;
}

async function writeRecords(records) {
  await mkdir(dirname(storagePath), { recursive: true });
  const temporaryPath = `${storagePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, "utf8");
    await rename(temporaryPath, storagePath);
  } finally {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
  }
}

function processingRecord({ key, fingerprint, now = new Date().toISOString() }) {
  return {
    key,
    fingerprint,
    bookingId: null,
    bookingReference: null,
    storedResponse: null,
    createdAt: now,
    updatedAt: now,
    status: "processing",
  };
}

function isFreshProcessingRecord(record) {
  const createdAt = Date.parse(record.createdAt || "");
  return Number.isFinite(createdAt) && Date.now() - createdAt < PROCESSING_STALE_AFTER_MS;
}

function findRecord(records, key) {
  return records.findIndex((record) => record && record.key === key);
}

export async function reserveBookingIdempotency({ key, fingerprint }) {
  return withStorageLock(async () => {
    const records = await readRecords();
    const index = findRecord(records, key);
    const existing = index >= 0 ? records[index] : undefined;

    if (existing && existing.fingerprint !== fingerprint) {
      return { status: "conflict", record: existing };
    }

    if (!existing) {
      const record = processingRecord({ key, fingerprint });
      records.push(record);
      await writeRecords(records);
      return { status: "reserved", record };
    }

    if (existing.status === "completed") {
      const parsedResponse = bookingResponseSchema.safeParse(existing.storedResponse);
      if (parsedResponse.success) {
        return { status: "replay", record: existing, response: parsedResponse.data };
      }
      if (existing.bookingId || existing.bookingReference) {
        return { status: "reconcile", record: existing };
      }
    }

    if ((existing.status === "processing" || existing.status === "failed")
      && (existing.bookingId || existing.bookingReference)) {
      return { status: "reconcile", record: existing };
    }

    if (existing.status === "processing" && isFreshProcessingRecord(existing)) {
      return { status: "in_progress", record: existing };
    }

    const record = processingRecord({ key, fingerprint });
    records[index] = record;
    await writeRecords(records);
    return { status: "reserved", record };
  });
}

async function updateRecord(key, fingerprint, update) {
  return withStorageLock(async () => {
    const records = await readRecords();
    const index = findRecord(records, key);
    if (index < 0) throw new Error("Idempotency reservation was not found.");
    const current = records[index];
    if (current.fingerprint !== fingerprint) throw new Error("Idempotency reservation fingerprint mismatch.");
    const next = update(current);
    records[index] = { ...next, updatedAt: new Date().toISOString() };
    await writeRecords(records);
    return records[index];
  });
}

export function attachBookingToIdempotency({ key, fingerprint, bookingId, bookingReference }) {
  return updateRecord(key, fingerprint, (record) => ({
    ...record,
    bookingId,
    bookingReference,
  }));
}

export function completeBookingIdempotency({ key, fingerprint, response, bookingId, bookingReference }) {
  const parsedResponse = bookingResponseSchema.parse(response);
  return updateRecord(key, fingerprint, (record) => ({
    ...record,
    bookingId: bookingId || record.bookingId,
    bookingReference: bookingReference || record.bookingReference,
    storedResponse: parsedResponse,
    status: "completed",
  }));
}

export function failBookingIdempotency({
  key,
  fingerprint,
  failureCode = "booking_creation_failed",
  bookingId,
  bookingReference,
}) {
  return updateRecord(key, fingerprint, (record) => ({
    ...record,
    bookingId: bookingId || record.bookingId,
    bookingReference: bookingReference || record.bookingReference,
    status: "failed",
    failureCode,
    storedResponse: null,
  }));
}

// Repository bridge helpers. The active API continues to use the existing
// functions above; these exports only make the current JSON state inspectable
// by the future repository adapter without changing its file shape.
export function findBookingIdempotency(key) {
  return withStorageLock(async () => {
    const records = await readRecords();
    return records.find((record) => record && record.key === key);
  });
}

export function deleteExpiredBookingIdempotency({ now = new Date() } = {}) {
  return withStorageLock(async () => {
    const cutoff = new Date(now).getTime();
    if (!Number.isFinite(cutoff)) throw new TypeError("A valid cleanup time is required.");
    const records = await readRecords();
    const retained = records.filter((record) => !record?.expiresAt || Date.parse(record.expiresAt) >= cutoff);
    if (retained.length === records.length) return 0;
    await writeRecords(retained);
    return records.length - retained.length;
  });
}
