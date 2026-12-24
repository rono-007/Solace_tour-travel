import type { Context } from "hono";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { createDb, type AppDatabase } from "../../database/client";
import {
  cmsMediaReferences,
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
import { cmsSeoSchema } from "../cms/schemas";
import { recordAudit } from "../audit/service";
import { bumpSyncVersions } from "../../services/cache/sync-state";
import { purgePublicEdgeCaches } from "../../services/cache/edge-cache";
import { formatAdminPackage, parseTravellerRules } from "./mapper";
import {
  findAdminPackageById,
  findPackageBySlugAnyStatus,
  findTourRevisionById,
  insertPackageAtomic,
  insertTourRevision,
  listTourRevisions,
  savePublishedTourDraftSnapshot,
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
      seoJson: JSON.stringify(input.seo ?? {}),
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

  await insertTourRevision(db, {
    packageId: id,
    snapshotJson: JSON.stringify({ ...input, categoryIds: uniqueCats }),
    summary: "Initial creation",
    createdBy: staff.id,
    now,
  });

  await recordAudit(c, db, {
    action: "tour_package.create",
    resourceType: "tour_package",
    resourceId: id,
    changes: { slug: input.slug, status: input.status },
  });

  if (input.status === "published") {
    await bumpSyncVersions(db, ["tours"], now);
    await purgePublicEdgeCaches(c);
  }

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

  // When updating a staged draft on an already-published tour, preserve any existing draft fields
  // that the caller did not explicitly override (e.g., Quick Edit updating only `seo`).
  const stagedBase =
    existing.status === "published" &&
    patch.saveAsDraft === true &&
    existing.draftJson
      ? parseJsonSafe<Partial<TourPackageWriteInput>>(existing.draftJson, {})
      : null;

  const merged: TourPackageWriteInput = {
    slug: patch.slug ?? stagedBase?.slug ?? existing.slug,
    title: patch.title ?? stagedBase?.title ?? existing.title,
    destinationId:
      patch.destinationId ?? stagedBase?.destinationId ?? existing.destinationId,
    classification: (patch.classification ??
      stagedBase?.classification ??
      existing.classification) as TourPackageWriteInput["classification"],
    format: (patch.format ??
      stagedBase?.format ??
      existing.format) as TourPackageWriteInput["format"],
    categoryIds:
      patch.categoryIds ?? stagedBase?.categoryIds ?? existingCatIds,
    summary: patch.summary ?? stagedBase?.summary ?? existing.summary,
    description:
      patch.description ?? stagedBase?.description ?? existing.description,
    days: patch.days ?? stagedBase?.days ?? existing.days,
    nights: patch.nights ?? stagedBase?.nights ?? existing.nights,
    minTravellers:
      patch.minTravellers ?? stagedBase?.minTravellers ?? existing.minTravellers,
    maxTravellers:
      patch.maxTravellers ?? stagedBase?.maxTravellers ?? existing.maxTravellers,
    minDepartureTravellers:
      patch.minDepartureTravellers ??
      stagedBase?.minDepartureTravellers ??
      existing.minDepartureTravellers,
    travellerRules:
      patch.travellerRules ??
      stagedBase?.travellerRules ??
      parseTravellerRules(existing.travellerRulesJson),
    itinerary:
      patch.itinerary ??
      stagedBase?.itinerary ??
      parseJsonSafe(existing.itineraryJson, []),
    inclusions:
      patch.inclusions ??
      stagedBase?.inclusions ??
      parseJsonSafe(existing.inclusionsJson, []),
    exclusions:
      patch.exclusions ??
      stagedBase?.exclusions ??
      parseJsonSafe(existing.exclusionsJson, []),
    coverImageId:
      patch.coverImageId === undefined
        ? stagedBase?.coverImageId === undefined
          ? existing.coverImageId
          : stagedBase.coverImageId
        : patch.coverImageId,
    gallery:
      patch.gallery ??
      stagedBase?.gallery ??
      parseJsonSafe(existing.galleryJson, []),
    additionalInfo:
      patch.additionalInfo ??
      stagedBase?.additionalInfo ??
      parseJsonSafe(existing.additionalInfoJson, {}),
    seo:
      patch.seo ??
      stagedBase?.seo ??
      (existing.seoJson
        ? cmsSeoSchema.parse(parseJsonSafe(existing.seoJson, {}))
        : undefined),
    themeKey: (patch.themeKey ??
      stagedBase?.themeKey ??
      existing.themeKey) as TourPackageWriteInput["themeKey"],
    isSample:
      patch.isSample ?? stagedBase?.isSample ?? existing.isSample === 1,
    isFeatured:
      patch.isFeatured ?? stagedBase?.isFeatured ?? existing.isFeatured === 1,
    status: (patch.status ??
      stagedBase?.status ??
      existing.status) as TourPackageWriteInput["status"],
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

  // Preserve live published content when saving a draft revision on a published tour
  if (existing.status === "published" && patch.saveAsDraft === true) {
    const draftPayload = { ...validated, categoryIds: uniqueCats };
    const saved = await savePublishedTourDraftSnapshot(db, {
      id,
      expectedVersion: patch.version,
      draftJson: JSON.stringify(draftPayload),
      now,
    });
    if (!saved) {
      throw new ConflictError("Concurrent tour package update.");
    }

    await insertTourRevision(db, {
      packageId: id,
      snapshotJson: JSON.stringify(draftPayload),
      summary: patch.revisionSummary || "Saved draft edits while published",
      createdBy: staff.id,
      now,
    });

    await recordAudit(c, db, {
      action: "tour_package.draft_saved",
      resourceType: "tour_package",
      resourceId: id,
      changes: { slug: validated.slug, version: saved.version },
    });

    return formatAdminPackage(saved, uniqueCats);
  }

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
      seoJson: JSON.stringify(validated.seo ?? {}),
      draftJson: null,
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

  await insertTourRevision(db, {
    packageId: id,
    snapshotJson: JSON.stringify({ ...validated, categoryIds: uniqueCats }),
    summary: patch.revisionSummary || "Updated package",
    createdBy: staff.id,
    now,
  });

  await recordAudit(c, db, {
    action: "tour_package.update",
    resourceType: "tour_package",
    resourceId: id,
    changes: { slug: validated.slug, status: validated.status },
  });

  if (validated.status === "published" || existing.status === "published") {
    await bumpSyncVersions(db, ["tours"], now);
    await purgePublicEdgeCaches(c);
  }

  return formatAdminPackage(updated, uniqueCats);
}

export async function publishTourPackageService(
  c: Context<AppEnv>,
  id: string,
  actorId: string | null = null,
  expectedVersion?: number,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const { pkg: existing, categoryIds } = current;
  if (expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new ConflictError("Tour package was modified concurrently.");
  }
  const now = Math.floor(Date.now() / 1000);

  if (existing.draftJson) {
    const draftParsed = tourPackageWriteSchema.parse({
      ...parseJsonSafe<Record<string, unknown>>(existing.draftJson, {}),
      status: "published",
    });

    if (draftParsed.slug !== existing.slug) {
      const slugTaken = await findPackageBySlugAnyStatus(db, draftParsed.slug);
      if (slugTaken && slugTaken.id !== id) {
        throw new ConflictError("A tour package with this slug already exists.");
      }
    }

    await assertPackageReferencesValid(
      db,
      draftParsed.destinationId,
      draftParsed.categoryIds,
      draftParsed.coverImageId,
      draftParsed.gallery.map((g) => g.mediaId),
    );

    const uniqueCats = [...new Set(draftParsed.categoryIds)];
    const promoted = await updatePackageAtomic(
      c.env.DB,
      {
        id,
        expectedVersion: existing.version,
        destinationId: draftParsed.destinationId,
        slug: draftParsed.slug,
        title: draftParsed.title,
        classification: draftParsed.classification,
        format: draftParsed.format,
        summary: draftParsed.summary,
        description: draftParsed.description,
        days: draftParsed.days,
        nights: draftParsed.nights,
        minTravellers: draftParsed.minTravellers,
        maxTravellers: draftParsed.maxTravellers,
        minDepartureTravellers: draftParsed.minDepartureTravellers,
        travellerRulesJson: JSON.stringify(draftParsed.travellerRules),
        itineraryJson: JSON.stringify(draftParsed.itinerary),
        inclusionsJson: JSON.stringify(draftParsed.inclusions),
        exclusionsJson: JSON.stringify(draftParsed.exclusions),
        galleryJson: JSON.stringify(draftParsed.gallery),
        additionalInfoJson: JSON.stringify(draftParsed.additionalInfo),
        seoJson: JSON.stringify(draftParsed.seo ?? {}),
        draftJson: null,
        coverImageId: draftParsed.coverImageId ?? null,
        themeKey: draftParsed.themeKey,
        isSample: draftParsed.isSample ? 1 : 0,
        isFeatured: draftParsed.isFeatured ? 1 : 0,
        status: "published",
        publishedAt: existing.publishedAt ?? now,
        now,
      },
      uniqueCats,
    );

    if (!promoted) throw new ConflictError("Concurrent update during publish.");

    await insertTourRevision(db, {
      packageId: id,
      snapshotJson: JSON.stringify({ ...draftParsed, categoryIds: uniqueCats }),
      summary: "Published staged draft revision",
      createdBy: actorId ?? c.get("staff")?.id ?? null,
      now,
    });

    await recordAudit(c, db, {
      action: "tour_package.publish",
      resourceType: "tour_package",
      resourceId: id,
    });

    await bumpSyncVersions(db, ["tours"], now);
    await purgePublicEdgeCaches(c);

    return formatAdminPackage(promoted, uniqueCats);
  }

  const snapshot = tourPackageWriteSchema.parse({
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
    seo: existing.seoJson ? cmsSeoSchema.parse(parseJsonSafe(existing.seoJson, {})) : undefined,
    themeKey: existing.themeKey,
    isSample: existing.isSample === 1,
    isFeatured: existing.isFeatured === 1,
    status: "published",
  });

  const updated = await db
    .update(tourPackages)
    .set({
      status: "published",
      publishedAt: existing.publishedAt ?? now,
      draftJson: null,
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

  await insertTourRevision(db, {
    packageId: id,
    snapshotJson: JSON.stringify(snapshot),
    summary: "Published tour package",
    createdBy: actorId ?? c.get("staff")?.id ?? null,
    now,
  });

  await recordAudit(c, db, {
    action: "tour_package.publish",
    resourceType: "tour_package",
    resourceId: id,
  });

  await bumpSyncVersions(db, ["tours"], now);
  await purgePublicEdgeCaches(c);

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

  await bumpSyncVersions(db, ["tours"], now);
  await purgePublicEdgeCaches(c);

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

  await bumpSyncVersions(db, ["tours"], now);
  await purgePublicEdgeCaches(c);

  return { deleted: true, version: deleted[0].version };
}

export async function hardDeleteTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findAdminPackageById(db, id, true);
  if (!existing) throw new NotFoundError("Tour package not found.");

  const now = Math.floor(Date.now() / 1000);

  await db
    .delete(cmsMediaReferences)
    .where(
      and(
        eq(cmsMediaReferences.sourceType, "tour"),
        eq(cmsMediaReferences.sourceId, id),
      ),
    );

  const deleted = await db
    .delete(tourPackages)
    .where(eq(tourPackages.id, id))
    .returning({ id: tourPackages.id });

  if (!deleted[0]) throw new NotFoundError("Tour package not found.");

  await recordAudit(c, db, {
    action: "tour_package.permanent_delete",
    resourceType: "tour_package",
    resourceId: id,
    changes: { title: existing.pkg.title, slug: existing.pkg.slug },
  });

  await bumpSyncVersions(db, ["tours"], now);
  await purgePublicEdgeCaches(c);

  return { deleted: true, permanent: true };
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

export async function listTourRevisionsService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const revs = await listTourRevisions(db, id);
  return revs.map((r) => ({
    id: r.id,
    packageId: r.packageId,
    revisionNumber: r.revisionNumber,
    summary: r.summary,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    snapshot: parseJsonSafe<Record<string, unknown>>(r.snapshotJson, {}),
  }));
}

export async function restoreTourRevisionService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  revisionId: string,
  expectedVersion?: number,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const { pkg: existing } = current;
  if (expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new ConflictError("Concurrent tour package update.");
  }

  const rev = await findTourRevisionById(db, revisionId);
  if (!rev || rev.packageId !== id) {
    throw new NotFoundError("Tour revision not found.");
  }

  const parsed = tourPackageWriteSchema.parse({
    ...parseJsonSafe<Record<string, unknown>>(rev.snapshotJson, {}),
    status: existing.status,
  });

  if (parsed.slug !== existing.slug) {
    const slugTaken = await findPackageBySlugAnyStatus(db, parsed.slug);
    if (slugTaken && slugTaken.id !== id) {
      throw new ConflictError("A tour package with this slug already exists.");
    }
  }

  await assertPackageReferencesValid(
    db,
    parsed.destinationId,
    parsed.categoryIds,
    parsed.coverImageId,
    parsed.gallery.map((g) => g.mediaId),
  );

  const uniqueCats = [...new Set(parsed.categoryIds)];
  const now = Math.floor(Date.now() / 1000);
  const summary = `Restored from revision #${rev.revisionNumber}`;

  // If published, stage restored revision in draftJson so live site stays safe until published.
  if (existing.status === "published") {
    const snapshot = { ...parsed, categoryIds: uniqueCats };
    const saved = await savePublishedTourDraftSnapshot(db, {
      id,
      expectedVersion: existing.version,
      draftJson: JSON.stringify(snapshot),
      now,
    });
    if (!saved) throw new ConflictError("Concurrent tour package update.");

    await insertTourRevision(db, {
      packageId: id,
      snapshotJson: JSON.stringify(snapshot),
      summary,
      createdBy: staff.id,
      now,
    });

    await recordAudit(c, db, {
      action: "tour_package.restore_revision",
      resourceType: "tour_package",
      resourceId: id,
      changes: { revisionId, revisionNumber: rev.revisionNumber, stagedDraft: true },
    });

    return formatAdminPackage(saved, uniqueCats);
  }

  const updated = await updatePackageAtomic(
    c.env.DB,
    {
      id,
      expectedVersion: existing.version,
      destinationId: parsed.destinationId,
      slug: parsed.slug,
      title: parsed.title,
      classification: parsed.classification,
      format: parsed.format,
      summary: parsed.summary,
      description: parsed.description,
      days: parsed.days,
      nights: parsed.nights,
      minTravellers: parsed.minTravellers,
      maxTravellers: parsed.maxTravellers,
      minDepartureTravellers: parsed.minDepartureTravellers,
      travellerRulesJson: JSON.stringify(parsed.travellerRules),
      itineraryJson: JSON.stringify(parsed.itinerary),
      inclusionsJson: JSON.stringify(parsed.inclusions),
      exclusionsJson: JSON.stringify(parsed.exclusions),
      galleryJson: JSON.stringify(parsed.gallery),
      additionalInfoJson: JSON.stringify(parsed.additionalInfo),
      seoJson: JSON.stringify(parsed.seo ?? {}),
      draftJson: null,
      coverImageId: parsed.coverImageId ?? null,
      themeKey: parsed.themeKey,
      isSample: parsed.isSample ? 1 : 0,
      isFeatured: parsed.isFeatured ? 1 : 0,
      status: existing.status,
      publishedAt: existing.publishedAt,
      now,
    },
    uniqueCats,
  );

  if (!updated) throw new ConflictError("Concurrent tour package update.");

  await insertTourRevision(db, {
    packageId: id,
    snapshotJson: JSON.stringify({ ...parsed, categoryIds: uniqueCats }),
    summary,
    createdBy: staff.id,
    now,
  });

  await recordAudit(c, db, {
    action: "tour_package.restore_revision",
    resourceType: "tour_package",
    resourceId: id,
    changes: { revisionId, revisionNumber: rev.revisionNumber, stagedDraft: false },
  });

  if (existing.status === "published") {
    await bumpSyncVersions(db, ["tours"], now);
    await purgePublicEdgeCaches(c);
  }

  return formatAdminPackage(updated, uniqueCats);
}

export async function previewTourPackageService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const current = await findAdminPackageById(db, id, false);
  if (!current) throw new NotFoundError("Tour package not found.");

  const { pkg, categoryIds } = current;
  const draft = pkg.draftJson
    ? parseJsonSafe<Partial<TourPackageWriteInput> | null>(pkg.draftJson, null)
    : null;

  const activeCategoryIds = draft?.categoryIds ?? categoryIds;
  const destinationId = draft?.destinationId ?? pkg.destinationId;

  const [destRows, catRows] = await Promise.all([
    db
      .select()
      .from(destinations)
      .where(eq(destinations.id, destinationId))
      .limit(1),
    activeCategoryIds.length
      ? db
          .select({ slug: tourCategories.slug })
          .from(tourCategories)
          .where(inArray(tourCategories.id, activeCategoryIds))
      : Promise.resolve([]),
  ]);

  const dest = destRows[0];
  const types = catRows.map((row) => row.slug);
  const primaryType = types[0] || "international";
  const slug = draft?.slug ?? pkg.slug;
  const coverImageId =
    draft?.coverImageId !== undefined ? draft.coverImageId : pkg.coverImageId;
  const galleryItems =
    draft?.gallery ??
    parseJsonSafe<Array<{ mediaId: string; alt: string }>>(pkg.galleryJson, []);

  const mediaIds = [
    ...(coverImageId ? [coverImageId] : []),
    ...galleryItems.map((g) => g.mediaId),
  ].filter(Boolean);

  const mediaRows = mediaIds.length
    ? await db
        .select({
          id: mediaAssets.id,
          url: mediaAssets.url,
          alt: mediaAssets.alt,
          focalX: mediaAssets.focalX,
          focalY: mediaAssets.focalY,
        })
        .from(mediaAssets)
        .where(inArray(mediaAssets.id, mediaIds))
    : [];
  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
  const cover = coverImageId ? mediaById.get(coverImageId) : null;

  return {
    preview: true,
    slug,
    title: draft?.title ?? pkg.title,
    destination: dest?.slug ?? "",
    destinationName: dest?.name ?? "",
    country: dest?.country ?? "",
    region: dest?.region ?? "",
    classification: draft?.classification ?? pkg.classification,
    format: draft?.format ?? pkg.format,
    days: draft?.days ?? pkg.days,
    nights: draft?.nights ?? pkg.nights,
    minTravellers: draft?.minTravellers ?? pkg.minTravellers,
    maxTravellers: draft?.maxTravellers ?? pkg.maxTravellers,
    minDepartureTravellers:
      draft?.minDepartureTravellers ?? pkg.minDepartureTravellers,
    travellerRules:
      draft?.travellerRules ?? parseTravellerRules(pkg.travellerRulesJson),
    summary: draft?.summary ?? pkg.summary,
    description: draft?.description ?? pkg.description,
    itinerary: draft?.itinerary ?? parseJsonSafe(pkg.itineraryJson, []),
    inclusions: draft?.inclusions ?? parseJsonSafe(pkg.inclusionsJson, []),
    exclusions: draft?.exclusions ?? parseJsonSafe(pkg.exclusionsJson, []),
    additionalInfo:
      draft?.additionalInfo ?? parseJsonSafe(pkg.additionalInfoJson, {}),
    themeKey: draft?.themeKey ?? pkg.themeKey,
    seo: draft?.seo ?? parseJsonSafe(pkg.seoJson ?? "{}", {}),
    sample: draft?.isSample ?? pkg.isSample === 1,
    featured: draft?.isFeatured ?? pkg.isFeatured === 1,
    types,
    canonicalPath: dest ? `/tours/${primaryType}/${dest.slug}/${slug}` : "",
    coverImage: cover
      ? {
          url: cover.url,
          alt: cover.alt || draft?.title || pkg.title,
          focalX: cover.focalX,
          focalY: cover.focalY,
        }
      : null,
    gallery: galleryItems.map((g) => {
      const m = mediaById.get(g.mediaId);
      return {
        url: m?.url ?? `/api/v1/media/${g.mediaId}`,
        alt: g.alt || m?.alt || "",
        focalX: m?.focalX ?? 0.5,
        focalY: m?.focalY ?? 0.5,
      };
    }),
  };
}
