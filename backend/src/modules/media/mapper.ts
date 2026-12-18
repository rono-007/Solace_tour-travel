import type { mediaAssets } from "../../database/schema";

export function formatMediaDto(row: typeof mediaAssets.$inferSelect) {
  return {
    id: row.id,
    objectKey: row.objectKey,
    url: row.url,
    alt: row.alt,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    focalX: row.focalX,
    focalY: row.focalY,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function buildVersionedMediaUrl(mediaId: string, version: number): string {
  return `/api/v1/media/${mediaId}?v=${version}`;
}
