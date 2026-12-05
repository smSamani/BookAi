import { createWriteStream } from "node:fs";
import { chmod, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, join, resolve } from "node:path";
import { MediaProcessingError } from "../errors.js";
import { assertUuid } from "../validation/mediaPolicy.js";

function assertRoot(root) {
  const value = resolve(String(root || ""));
  if (!value || value === "/" || value.length < 8) throw new TypeError("A dedicated media storage root is required.");
  return value;
}

function safeFilename(assetId) {
  return `${assertUuid(assetId, "assetId")}.bin`;
}

export function createProtectedFileStorage({ root } = {}) {
  const storageRoot = assertRoot(root);
  const pathFor = (assetId) => join(storageRoot, safeFilename(assetId));
  const tempPath = () => join(storageRoot, `.tmp-${randomUUID()}.part`);

  async function ensureRoot() {
    await mkdir(storageRoot, { recursive: true, mode: 0o700 });
    await chmod(storageRoot, 0o700);
  }

  return Object.freeze({
    driver: "local",
    root: storageRoot,
    async put({ assetId, stream, onChunk, signal } = {}) {
      const id = assertUuid(assetId, "assetId");
      if (!stream || typeof stream[Symbol.asyncIterator] !== "function") throw new TypeError("A readable media stream is required.");
      await ensureRoot();
      const temporary = tempPath();
      const abortError = () => new MediaProcessingError("media_download_timeout", "The media download exceeded its time budget.", { retryable: true });
      const onAbort = () => {
        stream.destroy?.(abortError());
      };
      if (signal?.aborted) throw abortError();
      signal?.addEventListener?.("abort", onAbort, { once: true });
      try {
        const output = createWriteStream(temporary, { flags: "wx", mode: 0o600 });
        try {
          for await (const chunk of stream) {
            if (signal?.aborted) throw abortError();
            const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            await onChunk?.(value);
            if (!output.write(value)) await new Promise((resolveWrite, rejectWrite) => {
              output.once("drain", resolveWrite);
              output.once("error", rejectWrite);
            });
          }
          await new Promise((resolveWrite, rejectWrite) => {
            output.once("close", resolveWrite);
            output.once("error", rejectWrite);
            output.end();
          });
        } catch (error) {
          output.destroy();
          throw error;
        }
        await chmod(temporary, 0o600);
        await rename(temporary, pathFor(id));
        return { storageReference: `media/${id}.bin`, path: pathFor(id) };
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        if (error instanceof MediaProcessingError) throw error;
        throw new MediaProcessingError("media_storage_failed", "Media storage failed.", { cause: error, retryable: true });
      } finally {
        signal?.removeEventListener?.("abort", onAbort);
      }
    },
    async open({ assetId } = {}) {
      const path = pathFor(assetId);
      try {
        const handle = await open(path, "r");
        return handle.createReadStream();
      } catch (error) {
        throw new MediaProcessingError("media_storage_failed", "Stored media could not be opened.", { cause: error, retryable: false });
      }
    },
    async exists({ assetId } = {}) {
      try { await stat(pathFor(assetId)); return true; } catch { return false; }
    },
    async delete({ assetId } = {}) {
      await rm(pathFor(assetId), { force: true });
      return true;
    },
    async cleanupTemporaryFiles() {
      await ensureRoot();
      const entries = await readdir(storageRoot, { withFileTypes: true });
      let removed = 0;
      for (const entry of entries) {
        if (entry.isFile() && /^\.tmp-[0-9a-f-]+\.part$/i.test(entry.name)) {
          await rm(join(storageRoot, entry.name), { force: true });
          removed += 1;
        }
      }
      return removed;
    },
    pathFor,
    basename,
  });
}

export function createUnavailableMediaStorage() {
  const unavailable = async () => { throw new MediaProcessingError("media_storage_failed", "Protected media storage is not configured.", { retryable: false }); };
  return Object.freeze({ driver: "none", put: unavailable, open: unavailable, exists: async () => false, delete: async () => false });
}
