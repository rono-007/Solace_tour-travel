import { and, desc, eq, isNull, like, or } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  specialPackages,
  tourPackages,
} from "../../database/schema";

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
): Promise<{ destinations: number; packages: number; promotions: number }> {
  const [destRefs, pkgRefs, promoRefs] = await Promise.all([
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
  ]);

  return {
    destinations: destRefs.length,
    packages: pkgRefs.length,
    promotions: promoRefs.length,
  };
}
