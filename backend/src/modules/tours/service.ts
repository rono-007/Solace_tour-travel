import type { Context } from "hono";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { createDb, type AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import type { AppEnv, AuthStaff } from "../../types/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors";
import { parseJsonSafe } from "../../utils/slug";
import {
  tourPackageWriteSchema,
  type TourPackageUpdateInput,
  type TourPackageWriteInput,
} from "../../validators/catalogue";
import { recordAudit } from "../audit/service";
import { formatAdminPackage, parseTravellerRules } from "./mapper";
import {
  findAdminPackageById,
  findPackageBySlugAnyStatus,
  insertPackageAtomic,
  updatePackageAtomic,
} from "./repository";

async function assertPackageReferencesValid(
  db: AppDatabase,
  destinationId: string,
  categoryIds: string[],
  coverImageId: string | null | undefined,
  galleryMediaIds: string[],
) {
  const dest = await db
    .select({ id: destinations.id })
    .from(destinations)
    .where(and(eq(destinations.id, destinationId), isNull(destinations.deletedAt)))
    .limit(1);
  if (!dest[0]) throw new NotFoundError("Referenced destination not found.");

  const uniqueCats = [...new Set(categoryIds)];
  const cats = await db
    .select({ id: tourCategories.id })
    .from(tourCategories)
    .where(
      and(
        inArray(tourCategories.id, uniqueCats),
        isNull(tourCategories.deletedAt),
      ),
    );
  if (cats.length !== uniqueCats.length) {
    throw new NotFoundError("One or more referenced tour categories not found.");
  }

  const allMediaIds = [
    ...(coverImageId ? [coverImageId] : []),
    ...galleryMediaIds,
  ];
  if (allMediaIds.length > 0) {
    const uniqueMedia = [...new Set(allMediaIds)];
    const foundMedia = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(
        and(
          inArray(mediaAssets.id, uniqueMedia),
          isNull(mediaAssets.deletedAt),
        ),
      );
    if (foundMedia.length !== uniqueMedia.length) {
      throw new NotFoundError("One or more referenced media assets not found.");
    }
  }
}

export async function createTourPackageService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  input: TourPackageWriteInput,
) {
  if (
    input.status === "published" &&
    !staff.permissions.includes("tours:publish")
  ) {
    throw new ForbiddenError(
      "You do not have permission to publish packages directly; save as draft.",
    );
  }

  const db = createDb(c.env.DB);
  const existingSlug = await findPackageBySlugAnyStatus(db, input.slug);
  if (existingSlug) {
    throw new ConflictError(
      existingSlug.deletedAt
        ? "An archived/deleted package owns this slug; restore or rename it."
        : "A tour package with this slug already exists.",
    );
  }

  await assertPackageReferencesValid(
    db,
    input.destinationId,
    input.categoryIds,
    input.coverImageId,
    input.gallery.map((g) => g.mediaId),
  );

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const uniqueCats = [...new Set(input.categoryIds)];

  const created = await insertPackageAtomic(
    c.env.DB,
    {
      id,
      destinationId: input.destinationId,
      slug: input.slug,
      title: input.title,
      classification: input.classification,
      format: input.format,
      summary: input.summary,
      description: input.description,
      days: input.days,
      nights: input.nights,
      minTravellers: input.minTravellers,
      maxTravellers: input.maxTravellers,
      minDepartureTravellers: input.minDepartureTravellers,
      travellerRulesJson: JSON.stringify(input.travellerRules),
      itineraryJson: JSON.stringify(input.itinerary),
      inclusionsJson: JSON.stringify(input.inclusions),
      exclusionsJson: JSON.stringify(input.exclusions),
      galleryJson: JSON.stringify(input.gallery),
      additionalInfoJson: JSON.stringify(input.additionalInfo),
      coverImageId: input.coverImageId ?? null,
      themeKey: input.themeKey,
      isSample: input.isSample ? 1 : 0,
      isFeatured: input.isFeatured ? 1 : 0,
      status: input.status,
      publishedAt: input.status === "published" ? now : null,
      now,
    },
    uniqueCats,
  );

  await recordAudit(c, db, {
    action: "tour_package.create",
    resourceType: "tour_package",
    resourceId: id,
    changes: { slug: input.slug, status: input.status },
  });

  return formatAdminPackage(created, uniqueCats);
}

export async function updateTourPackageService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  patch: TourPackageUpdateInput,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const { pkg: existing, categoryIds: existingCatIds } = current;
  if (existing.version !== patch.version) {
    throw new ConflictError("Tour package was modified concurrently.");
  }

  const merged: TourPackageWriteInput = {
    slug: patch.slug ?? existing.slug,
    title: patch.title ?? existing.title,
    destinationId: patch.destinationId ?? existing.destinationId,
    classification: (patch.classification ??
      existing.classification) as TourPackageWriteInput["classification"],
    format: (patch.format ?? existing.format) as TourPackageWriteInput["format"],
    categoryIds: patch.categoryIds ?? existingCatIds,
    summary: patch.summary ?? existing.summary,
    description: patch.description ?? existing.description,
    days: patch.days ?? existing.days,
    nights: patch.nights ?? existing.nights,
    minTravellers: patch.minTravellers ?? existing.minTravellers,
    maxTravellers: patch.maxTravellers ?? existing.maxTravellers,
    minDepartureTravellers:
      patch.minDepartureTravellers ?? existing.minDepartureTravellers,
    travellerRules:
      patch.travellerRules ?? parseTravellerRules(existing.travellerRulesJson),
    itinerary: patch.itinerary ?? parseJsonSafe(existing.itineraryJson, []),
    inclusions: patch.inclusions ?? parseJsonSafe(existing.inclusionsJson, []),
    exclusions: patch.exclusions ?? parseJsonSafe(existing.exclusionsJson, []),
    coverImageId:
      patch.coverImageId === undefined
        ? existing.coverImageId
        : patch.coverImageId,
    gallery: patch.gallery ?? parseJsonSafe(existing.galleryJson, []),
    additionalInfo:
      patch.additionalInfo ?? parseJsonSafe(existing.additionalInfoJson, {}),
    themeKey: (patch.themeKey ??
      existing.themeKey) as TourPackageWriteInput["themeKey"],
    isSample: patch.isSample ?? existing.isSample === 1,
    isFeatured: patch.isFeatured ?? existing.isFeatured === 1,
    status: (patch.status ?? existing.status) as TourPackageWriteInput["status"],
  };

  const validated = tourPackageWriteSchema.parse(merged);

  if (
    validated.status === "published" &&
    existing.status !== "published" &&
    !staff.permissions.includes("tours:publish")
  ) {
    throw new ForbiddenError("Publishing requires tours:publish permission.");
  }

  if (validated.slug !== existing.slug) {
    const slugTaken = await findPackageBySlugAnyStatus(db, validated.slug);
    if (slugTaken && slugTaken.id !== id) {
      throw new ConflictError("A tour package with this slug already exists.");
    }
  }

  await assertPackageReferencesValid(
    db,
    validated.destinationId,
    validated.categoryIds,
    validated.coverImageId,
    validated.gallery.map((g) => g.mediaId),
  );

  const uniqueCats = [...new Set(validated.categoryIds)];
  const now = Math.floor(Date.now() / 1000);
  const updated = await updatePackageAtomic(
    c.env.DB,
    {
      id,
      expectedVersion: patch.version,
      destinationId: validated.destinationId,
      slug: validated.slug,
      title: validated.title,
      classification: validated.classification,
      format: validated.format,
      summary: validated.summary,
      description: validated.description,
      days: validated.days,
      nights: validated.nights,
      minTravellers: validated.minTravellers,
      maxTravellers: validated.maxTravellers,
      minDepartureTravellers: validated.minDepartureTravellers,
      travellerRulesJson: JSON.stringify(validated.travellerRules),
      itineraryJson: JSON.stringify(validated.itinerary),
      inclusionsJson: JSON.stringify(validated.inclusions),
      exclusionsJson: JSON.stringify(validated.exclusions),
      galleryJson: JSON.stringify(validated.gallery),
      additionalInfoJson: JSON.stringify(validated.additionalInfo),
      coverImageId: validated.coverImageId ?? null,
      themeKey: validated.themeKey,
      isSample: validated.isSample ? 1 : 0,
      isFeatured: validated.isFeatured ? 1 : 0,
      status: validated.status,
      publishedAt:
        validated.status === "published"
          ? existing.publishedAt ?? now
          : existing.publishedAt,
      now,
    },
    patch.categoryIds ? uniqueCats : null,
  );

  if (!updated) {
    throw new ConflictError("Concurrent tour package update.");
  }

  await recordAudit(c, db, {
    action: "tour_package.update",
    resourceType: "tour_package",
    resourceId: id,
    changes: { slug: validated.slug, status: validated.status },
  });

  return formatAdminPackage(updated, uniqueCats);
}

export async function publishTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const { pkg: existing, categoryIds } = current;
  tourPackageWriteSchema.parse({
    slug: existing.slug,
    title: existing.title,
    destinationId: existing.destinationId,
    classification: existing.classification,
    format: existing.format,
    categoryIds,
    summary: existing.summary,
    description: existing.description,
    days: existing.days,
    nights: existing.nights,
    minTravellers: existing.minTravellers,
    maxTravellers: existing.maxTravellers,
    minDepartureTravellers: existing.minDepartureTravellers,
    travellerRules: parseTravellerRules(existing.travellerRulesJson),
    itinerary: parseJsonSafe(existing.itineraryJson, []),
    inclusions: parseJsonSafe(existing.inclusionsJson, []),
    exclusions: parseJsonSafe(existing.exclusionsJson, []),
    coverImageId: existing.coverImageId,
    gallery: parseJsonSafe(existing.galleryJson, []),
    additionalInfo: parseJsonSafe(existing.additionalInfoJson, {}),
    themeKey: existing.themeKey,
    isSample: existing.isSample === 1,
    isFeatured: existing.isFeatured === 1,
    status: "published",
  });

  const now = Math.floor(Date.now() / 1000);
  const updated = await db
    .update(tourPackages)
    .set({
      status: "published",
      publishedAt: existing.publishedAt ?? now,
      version: existing.version + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(tourPackages.id, id),
        eq(tourPackages.version, existing.version),
        isNull(tourPackages.deletedAt),
      ),
    )
    .returning();

  if (!updated[0]) throw new ConflictError("Concurrent update during publish.");

  await recordAudit(c, db, {
    action: "tour_package.publish",
    resourceType: "tour_package",
    resourceId: id,
  });

  return formatAdminPackage(updated[0], categoryIds);
}

export async function archiveTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findAdminPackageById(db, id, false);
  if (!existing) throw new NotFoundError("Tour package not found.");

  const now = Math.floor(Date.now() / 1000);
  const updated = await db
    .update(tourPackages)
    .set({
      status: "archived",
      version: existing.pkg.version + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(tourPackages.id, id),
        eq(tourPackages.version, existing.pkg.version),
        isNull(tourPackages.deletedAt),
      ),
    )
    .returning({
      id: tourPackages.id,
      status: tourPackages.status,
      version: tourPackages.version,
    });

  if (!updated[0]) throw new ConflictError("Concurrent update during archive.");

  await recordAudit(c, db, {
    action: "tour_package.archive",
    resourceType: "tour_package",
    resourceId: id,
  });

  return updated[0];
}

export async function softDeleteTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findAdminPackageById(db, id, false);
  if (!existing) throw new NotFoundError("Tour package not found.");

  const now = Math.floor(Date.now() / 1000);
  const deleted = await db
    .update(tourPackages)
    .set({
      deletedAt: now,
      status: "archived",
      version: existing.pkg.version + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(tourPackages.id, id),
        eq(tourPackages.version, existing.pkg.version),
        isNull(tourPackages.deletedAt),
      ),
    )
    .returning({ id: tourPackages.id, version: tourPackages.version });

  if (!deleted[0]) throw new ConflictError("Concurrent update during delete.");

  await recordAudit(c, db, {
    action: "tour_package.delete",
    resourceType: "tour_package",
    resourceId: id,
  });

  return { deleted: true, version: deleted[0].version };
}

export async function restoreTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findAdminPackageById(db, id, true);
  if (!existing || existing.pkg.deletedAt === null) {
    throw new NotFoundError("Deleted tour package not found.");
  }

  const now = Math.floor(Date.now() / 1000);
  const restored = await db
    .update(tourPackages)
    .set({
      deletedAt: null,
      status: "draft",
      version: existing.pkg.version + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(tourPackages.id, id),
        eq(tourPackages.version, existing.pkg.version),
        isNotNull(tourPackages.deletedAt),
      ),
    )
    .returning();

  if (!restored[0]) throw new ConflictError("Concurrent update during restore.");

  await recordAudit(c, db, {
    action: "tour_package.restore",
    resourceType: "tour_package",
    resourceId: id,
  });

  return formatAdminPackage(restored[0], existing.categoryIds);
}
