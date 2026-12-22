import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import type { CategoryWriteInput, DestinationWriteInput } from "./schemas";

export async function listActiveCategories(db: AppDatabase) {
  return db
    .select()
    .from(tourCategories)
    .where(isNull(tourCategories.deletedAt))
    .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));
}

export async function findCategoryBySlug(db: AppDatabase, slug: string) {
  const rows = await db
    .select({ id: tourCategories.id })
    .from(tourCategories)
    .where(eq(tourCategories.slug, slug))
    .limit(1);
  return rows[0] ?? null;
}

export async function findActiveCategoryById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(tourCategories)
    .where(and(eq(tourCategories.id, id), isNull(tourCategories.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertCategory(
  db: AppDatabase,
  id: string,
  input: CategoryWriteInput,
  now: number,
) {
  await db.insert(tourCategories).values({
    id,
    slug: input.slug,
    label: input.label,
    caption: input.caption,
    icon: input.icon,
    sortOrder: input.sortOrder,
    seoJson: JSON.stringify(input.seo ?? {}),
    status: input.status,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  const created = await db
    .select()
    .from(tourCategories)
    .where(eq(tourCategories.id, id))
    .limit(1);
  return created[0]!;
}

export async function updateCategoryWithVersion(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  values: {
    slug: string;
    label: string;
    caption: string;
    icon: string;
    sortOrder: number;
    seoJson: string;
    status: "draft" | "published" | "archived";
    now: number;
  },
) {
  const updated = await db
    .update(tourCategories)
    .set({
      slug: values.slug,
      label: values.label,
      caption: values.caption,
      icon: values.icon,
      sortOrder: values.sortOrder,
      seoJson: values.seoJson,
      status: values.status,
      version: expectedVersion + 1,
      updatedAt: values.now,
    })
    .where(
      and(
        eq(tourCategories.id, id),
        eq(tourCategories.version, expectedVersion),
        isNull(tourCategories.deletedAt),
      ),
    )
    .returning();
  return updated[0] ?? null;
}

export async function listAdminDestinations(
  db: AppDatabase,
  options: { includeDeleted: boolean; limit: number; offset: number },
) {
  return db
    .select({
      destination: destinations,
      coverUrl: mediaAssets.url,
      coverAlt: mediaAssets.alt,
      tourCount: sql<number>`(SELECT COUNT(*) FROM tour_packages WHERE tour_packages.destination_id = ${destinations.id} AND tour_packages.deleted_at IS NULL)`,
    })
    .from(destinations)
    .leftJoin(mediaAssets, eq(destinations.coverImageId, mediaAssets.id))
    .where(options.includeDeleted ? undefined : isNull(destinations.deletedAt))
    .orderBy(asc(destinations.name))
    .limit(options.limit)
    .offset(options.offset);
}

export async function findDestinationBySlug(db: AppDatabase, slug: string) {
  const rows = await db
    .select({ id: destinations.id })
    .from(destinations)
    .where(eq(destinations.slug, slug))
    .limit(1);
  return rows[0] ?? null;
}

export async function findDestinationById(
  db: AppDatabase,
  id: string,
  includeDeleted = false,
) {
  const rows = await db
    .select()
    .from(destinations)
    .where(
      includeDeleted
        ? eq(destinations.id, id)
        : and(eq(destinations.id, id), isNull(destinations.deletedAt)),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function activeMediaExists(db: AppDatabase, mediaId: string) {
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
    .limit(1);
  return Boolean(rows[0]);
}

export async function insertDestination(
  db: AppDatabase,
  id: string,
  input: DestinationWriteInput,
  now: number,
) {
  await db.insert(destinations).values({
    id,
    slug: input.slug,
    name: input.name,
    country: input.country,
    region: input.region,
    classification: input.classification,
    summary: input.summary,
    description: input.description,
    coverImageId: input.coverImageId ?? null,
    seoJson: JSON.stringify(input.seo ?? {}),
    status: input.status,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  const created = await db
    .select()
    .from(destinations)
    .where(eq(destinations.id, id))
    .limit(1);
  return created[0]!;
}

export async function updateDestinationWithVersion(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  values: {
    slug: string;
    name: string;
    country: string;
    region: string;
    classification: "domestic" | "international";
    summary: string;
    description: string;
    coverImageId: string | null;
    seoJson: string;
    status: "draft" | "published" | "archived";
    now: number;
  },
) {
  const updated = await db
    .update(destinations)
    .set({
      slug: values.slug,
      name: values.name,
      country: values.country,
      region: values.region,
      classification: values.classification,
      summary: values.summary,
      description: values.description,
      coverImageId: values.coverImageId,
      seoJson: values.seoJson,
      status: values.status,
      version: expectedVersion + 1,
      updatedAt: values.now,
    })
    .where(
      and(
        eq(destinations.id, id),
        eq(destinations.version, expectedVersion),
        isNull(destinations.deletedAt),
      ),
    )
    .returning();
  return updated[0] ?? null;
}

export async function destinationHasActivePackages(
  db: AppDatabase,
  destinationId: string,
) {
  const rows = await db
    .select({ id: tourPackages.id })
    .from(tourPackages)
    .where(
      and(
        eq(tourPackages.destinationId, destinationId),
        isNull(tourPackages.deletedAt),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

export async function softDeleteDestination(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const updated = await db
    .update(destinations)
    .set({
      deletedAt: now,
      status: "archived",
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(destinations.id, id),
        eq(destinations.version, expectedVersion),
        isNull(destinations.deletedAt),
      ),
    )
    .returning({ id: destinations.id });
  return Boolean(updated[0]);
}

export async function restoreDestinationRow(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const updated = await db
    .update(destinations)
    .set({
      deletedAt: null,
      status: "draft",
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(and(eq(destinations.id, id), eq(destinations.version, expectedVersion)))
    .returning();
  return updated[0] ?? null;
}
