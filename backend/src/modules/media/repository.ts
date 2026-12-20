import { and, desc, eq, isNull, like, or } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { cmsMediaReferences, destinations, mediaAssets, specialPackages, tourPackages } from "../../database/schema";

export async function findMediaById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, id), isNull(mediaAssets.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findPublishedMediaById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.id, id),
        eq(mediaAssets.status, "published"),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listMediaAssets(
  db: AppDatabase,
  options: { status?: string; limit: number; offset: number },
) {
  const conditions = [isNull(mediaAssets.deletedAt)];
  if (options.status) {
    conditions.push(eq(mediaAssets.status, options.status));
  }
  return db
    .select()
    .from(mediaAssets)
    .where(and(...conditions))
    .orderBy(desc(mediaAssets.createdAt))
    .limit(options.limit)
    .offset(options.offset);
}

export async function countMediaReferences(
  db: AppDatabase,
  mediaId: string,
): Promise<{
  destinations: number;
  packages: number;
  promotions: number;
  cmsDocuments: number;
}> {
  const [destRefs, pkgRefs, promoRefs, cmsRefs] = await Promise.all([
    db
      .select({ id: destinations.id })
      .from(destinations)
      .where(
        and(
          eq(destinations.coverImageId, mediaId),
          isNull(destinations.deletedAt),
        ),
      ),
    db
      .select({ id: tourPackages.id })
      .from(tourPackages)
      .where(
        and(
          or(
            eq(tourPackages.coverImageId, mediaId),
            like(tourPackages.galleryJson, `%${mediaId}%`),
            like(tourPackages.draftJson, `%${mediaId}%`),
          ),
          isNull(tourPackages.deletedAt),
        ),
      ),
    db
      .select({ id: specialPackages.id })
      .from(specialPackages)
      .where(
        and(
          eq(specialPackages.bannerImageId, mediaId),
          isNull(specialPackages.deletedAt),
        ),
      ),
    db
      .select({ sourceId: cmsMediaReferences.sourceId })
      .from(cmsMediaReferences)
      .where(eq(cmsMediaReferences.mediaId, mediaId)),
  ]);

  return {
    destinations: destRefs.length,
    packages: pkgRefs.length,
    promotions: promoRefs.length,
    cmsDocuments: cmsRefs.length,
  };
}

export async function updateMediaAssetOptimistic(
  db: AppDatabase,
  params: {
    id: string;
    expectedVersion: number;
    objectKey: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    alt: string;
    focalX: number;
    focalY: number;
    status: string;
    now: number;
  },
) {
  const updated = await db
    .update(mediaAssets)
    .set({
      objectKey: params.objectKey,
      url: params.url,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      width: params.width,
      height: params.height,
      alt: params.alt,
      focalX: params.focalX,
      focalY: params.focalY,
      status: params.status,
      version: params.expectedVersion + 1,
      updatedAt: params.now,
    })
    .where(
      and(
        eq(mediaAssets.id, params.id),
        eq(mediaAssets.version, params.expectedVersion),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .returning();

  return updated[0] ?? null;
}

export async function softDeleteMediaAsset(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const rows = await db
    .update(mediaAssets)
    .set({
      deletedAt: now,
      status: "archived",
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(mediaAssets.id, id),
        eq(mediaAssets.version, expectedVersion),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .returning({ id: mediaAssets.id, version: mediaAssets.version });
  return rows[0] ?? null;
}
