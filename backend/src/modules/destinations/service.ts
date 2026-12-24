import type { Context } from "hono";
import { and, eq } from "drizzle-orm";
import { createDb } from "../../database/client";
import {
  cmsMediaReferences,
  destinations,
  tourPackages,
} from "../../database/schema";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import { recordAudit } from "../audit/service";
import { bumpSyncVersions } from "../../services/cache/sync-state";
import { purgePublicEdgeCaches } from "../../services/cache/edge-cache";
import { mapCategoryRow, mapDestinationRow } from "./mapper";
import {
  activeMediaExists,
  destinationHasActivePackages,
  findActiveCategoryById,
  findCategoryBySlug,
  findDestinationById,
  findDestinationBySlug,
  insertCategory,
  insertDestination,
  listActiveCategories,
  listAdminDestinations,
  restoreDestinationRow,
  softDeleteDestination,
  updateCategoryWithVersion,
  updateDestinationWithVersion,
} from "./repository";
import type {
  CategoryUpdateInput,
  CategoryWriteInput,
  DestinationUpdateInput,
  DestinationWriteInput,
} from "./schemas";

export async function listCategoriesService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const rows = await listActiveCategories(db);
  return rows.map(mapCategoryRow);
}

export async function createCategoryService(
  c: Context<AppEnv>,
  input: CategoryWriteInput,
) {
  const db = createDb(c.env.DB);
  const dup = await findCategoryBySlug(db, input.slug);
  if (dup) throw new ConflictError("Category slug already exists.");

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const created = await insertCategory(db, id, input, now);

  await recordAudit(c, db, {
    action: "category.create",
    resourceType: "tour_category",
    resourceId: id,
    changes: { slug: input.slug, label: input.label },
  });

  await bumpSyncVersions(db, ["categories"], now);
  await purgePublicEdgeCaches(c);

  return mapCategoryRow(created);
}

export async function updateCategoryService(
  c: Context<AppEnv>,
  id: string,
  input: CategoryUpdateInput,
) {
  const db = createDb(c.env.DB);
  const existing = await findActiveCategoryById(db, id);
  if (!existing) throw new NotFoundError("Category not found.");
  if (existing.version !== input.version) {
    throw new ConflictError("Category was modified concurrently.");
  }

  if (input.slug && input.slug !== existing.slug) {
    const dup = await findCategoryBySlug(db, input.slug);
    if (dup && dup.id !== id) {
      throw new ConflictError("Category slug already exists.");
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const updated = await updateCategoryWithVersion(db, id, input.version, {
    slug: input.slug ?? existing.slug,
    label: input.label ?? existing.label,
    caption: input.caption ?? existing.caption,
    icon: input.icon ?? existing.icon,
    sortOrder: input.sortOrder ?? existing.sortOrder,
    seoJson:
      input.seo !== undefined
        ? JSON.stringify(input.seo)
        : existing.seoJson ?? "{}",
    status: (input.status ?? existing.status) as
      | "draft"
      | "published"
      | "archived",
    now,
  });

  if (!updated) throw new ConflictError("Concurrent category update.");

  await recordAudit(c, db, {
    action: "category.update",
    resourceType: "tour_category",
    resourceId: id,
    changes: { status: updated.status, slug: updated.slug },
  });

  await bumpSyncVersions(db, ["categories"], now);
  await purgePublicEdgeCaches(c, [`/api/v1/tour-types/${updated.slug}/destinations`]);

  return mapCategoryRow(updated);
}

export async function listDestinationsService(
  c: Context<AppEnv>,
  options: { includeDeleted: boolean; limit: number; offset: number },
) {
  const db = createDb(c.env.DB);
  const rows = await listAdminDestinations(db, options);
  return rows.map(({ destination, coverUrl, coverAlt, tourCount }) =>
    mapDestinationRow(
      destination,
      { url: coverUrl, alt: coverAlt },
      Number(tourCount ?? 0),
    ),
  );
}

export async function createDestinationService(
  c: Context<AppEnv>,
  input: DestinationWriteInput,
) {
  const db = createDb(c.env.DB);
  const dup = await findDestinationBySlug(db, input.slug);
  if (dup) throw new ConflictError("Destination slug already exists.");

  if (input.coverImageId) {
    const hasMedia = await activeMediaExists(db, input.coverImageId);
    if (!hasMedia) throw new NotFoundError("Referenced cover image not found.");
  }

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const created = await insertDestination(db, id, input, now);

  await recordAudit(c, db, {
    action: "destination.create",
    resourceType: "destination",
    resourceId: id,
    changes: { slug: input.slug, status: input.status },
  });

  if (input.status === "published") {
    await bumpSyncVersions(db, ["destinations"], now);
    await purgePublicEdgeCaches(c);
  }

  return mapDestinationRow(created);
}

export async function updateDestinationService(
  c: Context<AppEnv>,
  id: string,
  input: DestinationUpdateInput,
) {
  const db = createDb(c.env.DB);
  const existing = await findDestinationById(db, id, false);
  if (!existing) throw new NotFoundError("Destination not found.");
  if (existing.version !== input.version) {
    throw new ConflictError("Destination was modified concurrently.");
  }

  if (input.slug && input.slug !== existing.slug) {
    const dup = await findDestinationBySlug(db, input.slug);
    if (dup && dup.id !== id) {
      throw new ConflictError("Destination slug already exists.");
    }
  }

  if (input.coverImageId) {
    const hasMedia = await activeMediaExists(db, input.coverImageId);
    if (!hasMedia) throw new NotFoundError("Referenced cover image not found.");
  }

  const now = Math.floor(Date.now() / 1000);
  const updated = await updateDestinationWithVersion(db, id, input.version, {
    slug: input.slug ?? existing.slug,
    name: input.name ?? existing.name,
    country: input.country ?? existing.country,
    region: input.region ?? existing.region,
    classification: (input.classification ?? existing.classification) as
      | "domestic"
      | "international",
    summary: input.summary ?? existing.summary,
    description: input.description ?? existing.description,
    coverImageId:
      input.coverImageId === undefined
        ? existing.coverImageId
        : input.coverImageId,
    seoJson:
      input.seo !== undefined
        ? JSON.stringify(input.seo)
        : existing.seoJson ?? "{}",
    status: (input.status ?? existing.status) as
      | "draft"
      | "published"
      | "archived",
    now,
  });

  if (!updated) throw new ConflictError("Concurrent destination update.");

  await recordAudit(c, db, {
    action: "destination.update",
    resourceType: "destination",
    resourceId: id,
    changes: { status: updated.status, slug: updated.slug },
  });

  await bumpSyncVersions(db, ["destinations"], now);
  await purgePublicEdgeCaches(c);

  return mapDestinationRow(updated);
}

export async function softDeleteDestinationService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findDestinationById(db, id, false);
  if (!existing) throw new NotFoundError("Destination not found.");

  if (await destinationHasActivePackages(db, id)) {
    throw new ConflictError(
      "Cannot delete destination while tour packages reference it.",
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const deleted = await softDeleteDestination(db, id, existing.version, now);
  if (!deleted) {
    throw new ConflictError("Destination was modified concurrently.");
  }

  await recordAudit(c, db, {
    action: "destination.delete",
    resourceType: "destination",
    resourceId: id,
  });

  await bumpSyncVersions(db, ["destinations"], now);
  await purgePublicEdgeCaches(c);

  return { deleted: true };
}

export async function hardDeleteDestinationService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findDestinationById(db, id, true);
  if (!existing) throw new NotFoundError("Destination not found.");

  const referencedTour = await db
    .select({ id: tourPackages.id })
    .from(tourPackages)
    .where(eq(tourPackages.destinationId, id))
    .limit(1);

  if (referencedTour[0]) {
    throw new ConflictError(
      "Cannot permanently delete destination while tour packages (including deleted ones) still reference it. Permanently delete or move those tours first.",
    );
  }

  const now = Math.floor(Date.now() / 1000);

  await db
    .delete(cmsMediaReferences)
    .where(
      and(
        eq(cmsMediaReferences.sourceType, "destination"),
        eq(cmsMediaReferences.sourceId, id),
      ),
    );

  const deleted = await db
    .delete(destinations)
    .where(eq(destinations.id, id))
    .returning({ id: destinations.id });

  if (!deleted[0]) throw new NotFoundError("Destination not found.");

  await recordAudit(c, db, {
    action: "destination.permanent_delete",
    resourceType: "destination",
    resourceId: id,
    changes: { name: existing.name, slug: existing.slug },
  });

  await bumpSyncVersions(db, ["destinations"], now);
  await purgePublicEdgeCaches(c);

  return { deleted: true, permanent: true };
}

export async function restoreDestinationService(
  c: Context<AppEnv>,
  id: string,
  expectedVersion?: number,
) {
  const db = createDb(c.env.DB);
  const existing = await findDestinationById(db, id, true);
  if (!existing) throw new NotFoundError("Destination not found.");
  if (!existing.deletedAt) {
    throw new ConflictError("Destination is not deleted.");
  }
  const version = expectedVersion ?? existing.version;
  if (existing.version !== version) {
    throw new ConflictError("Destination was modified concurrently.");
  }

  const now = Math.floor(Date.now() / 1000);
  const restored = await restoreDestinationRow(db, id, version, now);
  if (!restored) throw new ConflictError("Concurrent destination restore.");

  await recordAudit(c, db, {
    action: "destination.restore",
    resourceType: "destination",
    resourceId: id,
    changes: { status: restored.status },
  });

  return mapDestinationRow(restored);
}
