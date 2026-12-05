import { MediaProcessingError } from "../media/errors.js";

export function createMediaDeletionService({ repositories, storage, clock = () => new Date() } = {}) {
  if (!repositories?.mediaAssetRepository || !repositories?.mediaProcessingJobRepository) throw new TypeError("Media repositories are required.");
  if (!storage || typeof storage.delete !== "function") throw new TypeError("Media storage is required.");
  return Object.freeze({
    async deleteAsset(assetId) {
      const asset = await repositories.mediaAssetRepository.getById(assetId);
      if (!asset || asset.processingStatus === "deleted") return { deleted: false, alreadyDeleted: Boolean(asset) };
      if (["downloading", "validating", "processing"].includes(asset.processingStatus)) {
        throw new MediaProcessingError("media_processing_failed", "Media deletion is deferred while processing is active.", { retryable: true });
      }
      const jobs = await repositories.mediaProcessingJobRepository.listByAssetId(asset.id);
      if (jobs.some((job) => job.status === "processing")) throw new MediaProcessingError("media_processing_failed", "Media deletion is deferred while a processing job is active.", { retryable: true });
      await storage.delete({ assetId: asset.id });
      const deleted = await repositories.mediaAssetRepository.markDeleted(asset.id, typeof clock === "function" ? clock() : new Date());
      return { deleted: Boolean(deleted), asset: deleted };
    },
  });
}
