export function createMediaRetentionService({ repositories, deletionService, clock = () => new Date() } = {}) {
  if (!repositories?.mediaAssetRepository) throw new TypeError("A media asset repository is required.");
  if (!deletionService || typeof deletionService.deleteAsset !== "function") throw new TypeError("A media deletion service is required.");
  return Object.freeze({
    async expire({ limit = 100 } = {}) {
      const assets = await repositories.mediaAssetRepository.listExpired({ now: typeof clock === "function" ? clock() : new Date(), limit });
      const outcomes = [];
      for (const asset of assets) {
        try {
          outcomes.push(await deletionService.deleteAsset(asset.id));
        } catch (error) {
          outcomes.push({ deleted: false, assetId: asset.id, errorCode: error?.code || "media_retention_failed" });
        }
      }
      return { inspected: assets.length, outcomes };
    },
  });
}
