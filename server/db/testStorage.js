import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { serviceAreas } from "../data/serviceAreas.js";
import { istanbulServiceAreas } from "../data/istanbulServiceAreas.js";
import { repairIssues } from "../data/repairIssues.js";
import { assertSafeTestStoragePath, runtimeStorageRoot } from "./testSafety.js";

const STORAGE_FILENAMES = ["bookings.json", "admin-settings.json", "booking-idempotency.json"];

function runtimeStoragePath(filename) {
  return join(runtimeStorageRoot(), filename);
}

export async function snapshotRuntimeStorage() {
  const snapshot = {};
  for (const filename of STORAGE_FILENAMES) {
    const path = runtimeStoragePath(filename);
    try {
      const bytes = await readFile(path);
      snapshot[filename] = {
        exists: true,
        bytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      snapshot[filename] = { exists: false, bytes: 0, sha256: null };
    }
  }
  return snapshot;
}

export function assertRuntimeStorageUnchanged(before, after) {
  for (const filename of STORAGE_FILENAMES) {
    const left = before?.[filename] || { exists: false, bytes: 0, sha256: null };
    const right = after?.[filename] || { exists: false, bytes: 0, sha256: null };
    if (JSON.stringify(left) !== JSON.stringify(right)) {
      throw new Error(`Runtime storage changed during the test: ${filename}`);
    }
  }
  return true;
}

export async function withProtectedRuntimeStorage(callback) {
  const before = await snapshotRuntimeStorage();
  let result;
  let originalError;
  try {
    result = await callback();
  } catch (error) {
    originalError = error;
  }
  try {
    assertRuntimeStorageUnchanged(before, await snapshotRuntimeStorage());
  } catch (storageError) {
    if (originalError) originalError.storageError = storageError;
    else throw storageError;
  }
  if (originalError) throw originalError;
  return result;
}

function safeSettingsFixture() {
  return {
    ai: {
      provider: "gemini",
      geminiModel: "fixture-model",
      openaiModel: "fixture-model",
      geminiApiKey: "",
      openaiApiKey: "",
    },
    coverage: { areas: [...serviceAreas, ...istanbulServiceAreas] },
    pricing: { repairIssues, customDevices: [], devicePricing: [] },
  };
}

export async function createTemporaryJsonStorage({ prefix = "ifixnow-test-storage-" } = {}) {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  const paths = Object.fromEntries(STORAGE_FILENAMES.map((filename) => [filename, assertSafeTestStoragePath(join(directory, filename))]));
  try {
    await writeFile(paths["bookings.json"], "[]\n", "utf8");
    await writeFile(paths["booking-idempotency.json"], "[]\n", "utf8");
    await writeFile(paths["admin-settings.json"], `${JSON.stringify(safeSettingsFixture(), null, 2)}\n`, "utf8");
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return {
    directory: resolve(directory),
    paths,
    async cleanup() {
      await rm(directory, { recursive: true, force: true });
    },
  };
}
