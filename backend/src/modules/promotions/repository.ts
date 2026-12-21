import { and, asc, desc, eq, gt, isNull, lte } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  specialPackages,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import type { PromotionWriteInput } from "./schemas";

export async function findActivePublicPromotion(
  db: AppDatabase,
  placement: string,
  now: number,
) {
  const rows = await db
    .select({
      offer: specialPackages,
      pkgSlug: tourPackages.slug,
      destSlug: destinations.slug,
      catSlug: tourCategories.slug,
      bannerUrl: mediaAssets.url,
      bannerAlt: mediaAssets.alt,
    })
    .from(specialPackages)
    .innerJoin(
      packageCategories,
      and(
        eq(specialPackages.packageId, packageCategories.packageId),
        eq(specialPackages.categoryId, packageCategories.categoryId),
      ),
    )
    .innerJoin(tourPackages, eq(specialPackages.packageId, tourPackages.id))
    .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
    .innerJoin(tourCategories, eq(specialPackages.categoryId, tourCategories.id))
    .leftJoin(
      mediaAssets,
      and(
        eq(specialPackages.bannerImageId, mediaAssets.id),
        eq(mediaAssets.status, "published"),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .where(
      and(
        eq(specialPackages.placement, placement),
        eq(specialPackages.enabled, 1),
        isNull(specialPackages.deletedAt),
        lte(specialPackages.startsAt, now),
        gt(specialPackages.endsAt, now),
        eq(tourPackages.status, "published"),
        isNull(tourPackages.deletedAt),
        eq(destinations.status, "published"),
        isNull(destinations.deletedAt),
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
      ),
    )
    .orderBy(desc(specialPackages.priority), asc(specialPackages.id))
    .limit(1);

  return rows[0] ?? null;
}

export async function listAdminPromotions(db: AppDatabase) {
  return db
    .select()
    .from(specialPackages)
    .where(isNull(specialPackages.deletedAt))
    .orderBy(desc(specialPackages.priority), desc(specialPackages.createdAt));
}

export async function findPromotionById(
  db: AppDatabase,
  id: string,
  includeDeleted = false,
) {
  const rows = await db
    .select()
    .from(specialPackages)
    .where(
      includeDeleted
        ? eq(specialPackages.id, id)
        : and(eq(specialPackages.id, id), isNull(specialPackages.deletedAt)),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function packageCategoryLinkExists(
  db: AppDatabase,
  packageId: string,
  categoryId: string,
) {
  const rows = await db
    .select({ packageId: packageCategories.packageId })
    .from(packageCategories)
    .where(
      and(
        eq(packageCategories.packageId, packageId),
        eq(packageCategories.categoryId, categoryId),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

export async function activeMediaExists(db: AppDatabase, mediaId: string) {
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
    .limit(1);
  return Boolean(rows[0]);
}

export async function insertPromotion(
  db: AppDatabase,
  id: string,
  input: PromotionWriteInput,
  now: number,
) {
  await db.insert(specialPackages).values({
    id,
    revision: 1,
    packageId: input.packageId,
    categoryId: input.categoryId,
    bannerImageId: input.bannerImageId ?? null,
    headline: input.headline,
    message: input.message,
    placement: input.placement,
    priority: input.priority,
    enabled: input.enabled ? 1 : 0,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  const created = await db
    .select()
    .from(specialPackages)
    .where(eq(specialPackages.id, id))
    .limit(1);
  return created[0]!;
}

export async function updatePromotionWithVersion(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  values: {
    packageId: string;
    categoryId: string;
    headline: string;
    message: string;
    priority: number;
    enabled: number;
    startsAt: number;
    endsAt: number;
    bannerImageId: string | null;
    revision: number;
    now: number;
  },
) {
  const updated = await db
    .update(specialPackages)
    .set({
      packageId: values.packageId,
      categoryId: values.categoryId,
      headline: values.headline,
      message: values.message,
      priority: values.priority,
      enabled: values.enabled,
      startsAt: values.startsAt,
      endsAt: values.endsAt,
      bannerImageId: values.bannerImageId,
      revision: values.revision,
      version: expectedVersion + 1,
      updatedAt: values.now,
    })
    .where(
      and(
        eq(specialPackages.id, id),
        eq(specialPackages.version, expectedVersion),
        isNull(specialPackages.deletedAt),
      ),
    )
    .returning();

  return updated[0] ?? null;
}

export async function softDeletePromotion(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const deleted = await db
    .update(specialPackages)
    .set({
      deletedAt: now,
      enabled: 0,
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(specialPackages.id, id),
        eq(specialPackages.version, expectedVersion),
        isNull(specialPackages.deletedAt),
      ),
    )
    .returning({ id: specialPackages.id });

  return Boolean(deleted[0]);
}

export async function restorePromotionRow(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const restored = await db
    .update(specialPackages)
    .set({
      deletedAt: null,
      enabled: 0,
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(and(eq(specialPackages.id, id), eq(specialPackages.version, expectedVersion)))
    .returning();

  return restored[0] ?? null;
}
