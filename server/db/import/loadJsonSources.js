import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { addFinding, setSourceFile } from "./importReport.js";
import {
  ImportError,
  SOURCE_FILENAMES,
  assertPathOutside,
  isPathInside,
} from "./importUtils.js";

const OPTIONAL_FILES = new Set([SOURCE_FILENAMES.idempotency, SOURCE_FILENAMES.settings]);

async function fileMetadata(filePath, optional) {
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new ImportError("source_file_invalid", "A configured JSON source is not a regular file.");
    const content = await readFile(filePath);
    return {
      exists: true,
      bytes: content.byteLength,
      sha256: createHash("sha256").update(content).digest("hex"),
      content,
      optional,
    };
  } catch (error) {
    if (error?.code === "ENOENT" && optional) return { exists: false, bytes: 0, sha256: null, content: null, optional };
    if (error instanceof ImportError) throw error;
    if (error?.code === "ENOENT") throw new ImportError("required_source_missing", "The required bookings JSON source is missing.");
    throw new ImportError("source_read_failed", "A JSON source file could not be read.");
  }
}

function parseJson(metadata, filename) {
  if (!metadata.exists) return undefined;
  try {
    return JSON.parse(metadata.content.toString("utf8"));
  } catch {
    throw new ImportError("source_json_invalid", `The ${filename} source is not valid JSON.`);
  }
}

export async function loadJsonSources({ sourceDir, report } = {}) {
  const resolvedSourceDir = resolve(sourceDir || "server/storage");
  let sourceStat;
  try {
    sourceStat = await stat(resolvedSourceDir);
  } catch {
    throw new ImportError("source_directory_missing", "The JSON source directory does not exist.");
  }
  if (!sourceStat.isDirectory()) throw new ImportError("source_directory_invalid", "The JSON source path is not a directory.");

  const metadata = {};
  for (const filename of Object.values(SOURCE_FILENAMES)) {
    const fileMetadataValue = await fileMetadata(join(resolvedSourceDir, filename), OPTIONAL_FILES.has(filename));
    metadata[filename] = fileMetadataValue;
    if (report) setSourceFile(report, filename, fileMetadataValue);
    if (report && !fileMetadataValue.exists && fileMetadataValue.optional) {
      addFinding(report, {
        category: "warning",
        code: "optional_source_missing",
        source: filename,
        recordLabel: filename,
        message: "An optional JSON source file was not present and was skipped.",
      });
    }
  }

  const bookings = parseJson(metadata[SOURCE_FILENAMES.bookings], SOURCE_FILENAMES.bookings);
  if (!Array.isArray(bookings)) throw new ImportError("bookings_source_shape_invalid", "The bookings source must contain a JSON array.");
  const idempotency = parseJson(metadata[SOURCE_FILENAMES.idempotency], SOURCE_FILENAMES.idempotency);
  if (idempotency !== undefined && !Array.isArray(idempotency)) {
    throw new ImportError("idempotency_source_shape_invalid", "The idempotency source must contain a JSON array.");
  }
  const settings = parseJson(metadata[SOURCE_FILENAMES.settings], SOURCE_FILENAMES.settings);
  if (settings !== undefined && (settings === null || typeof settings !== "object" || Array.isArray(settings))) {
    throw new ImportError("settings_source_shape_invalid", "The settings source must contain a JSON object.");
  }

  if (report) report.counts.source = bookings.length + (idempotency?.length || 0);
  return {
    sourceDir: resolvedSourceDir,
    bookings,
    idempotency: idempotency || [],
    settings: settings || {},
    files: metadata,
  };
}

async function ensureEmptyDirectory(directory) {
  try {
    const entries = await readdir(directory);
    if (entries.length > 0) throw new ImportError("backup_directory_not_empty", "The backup destination must be empty.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    await mkdir(directory, { recursive: true });
  }
}

export async function createVerifiedBackup({ sourceDir, backupDir, files, batchId } = {}) {
  if (!sourceDir || !backupDir) throw new ImportError("backup_destination_required", "Apply mode requires an explicit backup destination.");
  const resolvedSourceDir = resolve(sourceDir);
  const resolvedBackupDir = resolve(backupDir);
  assertPathOutside(resolvedSourceDir, resolvedBackupDir, "backup_inside_source");
  await ensureEmptyDirectory(resolvedBackupDir);

  const manifest = {
    schemaVersion: 1,
    batchId,
    createdAt: new Date().toISOString(),
    sourceDirectoryName: "source",
    files: {},
  };
  for (const [filename, metadata] of Object.entries(files || {})) {
    if (!metadata?.exists) continue;
    const sourcePath = join(resolvedSourceDir, filename);
    const backupPath = join(resolvedBackupDir, filename);
    if (isPathInside(resolvedBackupDir, sourcePath)) throw new ImportError("backup_source_overlap", "The backup source and destination overlap.");
    await copyFile(sourcePath, backupPath);
    const copied = await readFile(backupPath);
    const checksum = createHash("sha256").update(copied).digest("hex");
    if (checksum !== metadata.sha256 || copied.byteLength !== metadata.bytes) {
      throw new ImportError("backup_checksum_mismatch", "The verified backup checksum does not match the source.");
    }
    manifest.files[filename] = { bytes: copied.byteLength, sha256: checksum };
  }
  const manifestPath = join(resolvedBackupDir, "manifest.json");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  return { directory: resolvedBackupDir, manifestPath, manifest };
}
