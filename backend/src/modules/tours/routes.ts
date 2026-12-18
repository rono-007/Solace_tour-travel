import { Hono } from "hono";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { createDb, type AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../utils/errors";
import {
  buildPaginationMeta,
  paginationQuerySchema,
} from "../../utils/pagination";
import { ok } from "../../utils/response";
import { parseJsonSafe } from "../../utils/slug";
import {
  classificationSchema,
  publishStatusSchema,
  slugSchema,
  tourFormatSchema,
  uuidSchema,
} from "../../validators/common";
import {
  tourPackageUpdateSchema,
  tourPackageWriteSchema,
  type TourPackageWriteInput,
} from "../../validators/catalogue";
import { recordAudit } from "../audit/service";
import {
  findPublishedPlanDetail,
  listPublishedCategories,
  listPublishedDestinationsByCategory,
  listPublishedPlansForDestination,
  searchPublishedPackages,
} from "./repository";

const durationQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(60).optional(),
});

const publicSearchSchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  type: slugSchema.optional(),
  destination: slugSchema.optional(),
  classification: classificationSchema.optional(),
  format: tourFormatSchema.optional(),
  minDays: z.coerce.number().int().min(1).max(60).optional(),
  maxDays: z.coerce.number().int().min(1).max(60).optional(),
  featured: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
});

const adminListSchema = paginationQuerySchema.extend({
  status: publishStatusSchema.optional(),
});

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

function formatAdminPackage(
  pkg: typeof tourPackages.$inferSelect,
  categoryIds: string[],
) {
  return {
    id: pkg.id,
    slug: pkg.slug,
    title: pkg.title,
    destinationId: pkg.destinationId,
    classification: pkg.classification,
    format: pkg.format,
    categoryIds,
    summary: pkg.summary,
    description: pkg.description,
    days: pkg.days,
    nights: pkg.nights,
    minTravellers: pkg.minTravellers,
    maxTravellers: pkg.maxTravellers,
    minDepartureTravellers: pkg.minDepartureTravellers,
    travellerRules: parseJsonSafe(pkg.travellerRulesJson, {}),
    itinerary: parseJsonSafe(pkg.itineraryJson, []),
    inclusions: parseJsonSafe(pkg.inclusionsJson, []),
    exclusions: parseJsonSafe(pkg.exclusionsJson, []),
    gallery: parseJsonSafe(pkg.galleryJson, []),
    additionalInfo: parseJsonSafe(pkg.additionalInfoJson, {}),
    coverImageId: pkg.coverImageId,
    themeKey: pkg.themeKey,
    isSample: pkg.isSample === 1,
    isFeatured: pkg.isFeatured === 1,
    status: pkg.status,
    publishedAt: pkg.publishedAt,
    version: pkg.version,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}

export function createPublicToursRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/tour-types", async (c) => {
    const db = createDb(c.env.DB);
    const items = await listPublishedCategories(db);
    return ok(c, items, 200, undefined, "public, max-age=60");
  });

  router.get("/tour-types/:type/destinations", async (c) => {
    const typeSlug = slugSchema.safeParse(c.req.param("type"));
    if (!typeSlug.success) throw new NotFoundError("Tour category not found.");

    const db = createDb(c.env.DB);
    const items = await listPublishedDestinationsByCategory(db, typeSlug.data);
    if (!items) throw new NotFoundError("Tour category not found.");

    return ok(c, items, 200, undefined, "public, max-age=60");
  });

  router.get(
    "/tour-types/:type/destinations/:destination/plans",
    async (c) => {
      const typeSlug = slugSchema.safeParse(c.req.param("type"));
      const destSlug = slugSchema.safeParse(c.req.param("destination"));
      if (!typeSlug.success || !destSlug.success) {
        throw new NotFoundError("Destination plans not found.");
      }

      const { days } = durationQuerySchema.parse(c.req.query());
      const db = createDb(c.env.DB);
      const result = await listPublishedPlansForDestination(
        db,
        typeSlug.data,
        destSlug.data,
        days,
      );
      if (!result) throw new NotFoundError("Destination plans not found.");

      return ok(c, result.plans, 200, { destination: result.destination }, "public, max-age=60");
    },
  );

  router.get(
    "/tour-types/:type/destinations/:destination/plans/:plan",
    async (c) => {
      const typeSlug = slugSchema.safeParse(c.req.param("type"));
      const destSlug = slugSchema.safeParse(c.req.param("destination"));
      const planSlug = slugSchema.safeParse(c.req.param("plan"));
      if (!typeSlug.success || !destSlug.success || !planSlug.success) {
        throw new NotFoundError("Tour itinerary not found.");
      }

      const db = createDb(c.env.DB);
      const record = await findPublishedPlanDetail(
        db,
        typeSlug.data,
        destSlug.data,
        planSlug.data,
      );
      if (!record) throw new NotFoundError("Tour itinerary not found.");

      return ok(c, record, 200, undefined, "public, max-age=60");
    },
  );

  router.get("/packages", async (c) => {
    const query = publicSearchSchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const { items, total } = await searchPublishedPackages(db, {
      q: query.q,
      type: query.type,
      destination: query.destination,
      classification: query.classification,
      format: query.format,
      minDays: query.minDays,
      maxDays: query.maxDays,
      featured: query.featured,
      limit: query.limit,
      offset,
    });

    return ok(
      c,
      items,
      200,
      buildPaginationMeta(total, query.page, query.limit),
      "public, max-age=60",
    );
  });

  return router;
}

export function createAdminToursRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("tours:read"), async (c) => {
    const query = adminListSchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const conditions = [isNull(tourPackages.deletedAt)];
    if (query.status) {
      conditions.push(eq(tourPackages.status, query.status));
    }

    const rows = await db
      .select()
      .from(tourPackages)
      .where(and(...conditions))
      .orderBy(desc(tourPackages.updatedAt))
      .limit(query.limit)
      .offset(offset);

    const ids = rows.map((r) => r.id);
    const catMap = new Map<string, string[]>();
    if (ids.length > 0) {
      const links = await db
        .select()
        .from(packageCategories)
        .where(inArray(packageCategories.packageId, ids));
      for (const l of links) {
        const list = catMap.get(l.packageId) || [];
        list.push(l.categoryId);
        catMap.set(l.packageId, list);
      }
    }

    return ok(
      c,
      rows.map((r) => formatAdminPackage(r, catMap.get(r.id) || [])),
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  router.get("/:id", requirePermission("tours:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(tourPackages)
      .where(and(eq(tourPackages.id, id), isNull(tourPackages.deletedAt)))
      .limit(1);
    const pkg = rows[0];
    if (!pkg) throw new NotFoundError("Tour package not found.");

    const links = await db
      .select({ categoryId: packageCategories.categoryId })
      .from(packageCategories)
      .where(eq(packageCategories.packageId, id));

    return ok(
      c,
      formatAdminPackage(
        pkg,
        links.map((l) => l.categoryId),
      ),
      200,
      undefined,
      "no-store",
    );
  });

  router.post("/", requirePermission("tours:write"), async (c) => {
    const input = tourPackageWriteSchema.parse(await c.req.json());
    if (input.status === "published" && !c.get("staff")?.permissions.includes("tours:publish")) {
      throw new ValidationError("You do not have permission to publish packages directly; save as draft.");
    }

    const db = createDb(c.env.DB);
    const existingSlug = await db
      .select({ id: tourPackages.id })
      .from(tourPackages)
      .where(eq(tourPackages.slug, input.slug))
      .limit(1);
    if (existingSlug[0]) {
      throw new ConflictError("A tour package with this slug already exists.");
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

    await db.insert(tourPackages).values({
      id,
      slug: input.slug,
      title: input.title,
      destinationId: input.destinationId,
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
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(packageCategories).values(
      uniqueCats.map((categoryId) => ({ packageId: id, categoryId })),
    );

    await recordAudit(c, db, {
      action: "tour_package.create",
      resourceType: "tour_package",
      resourceId: id,
      changes: { slug: input.slug, status: input.status },
    });

    const created = await db
      .select()
      .from(tourPackages)
      .where(eq(tourPackages.id, id))
      .limit(1);
    return ok(
      c,
      formatAdminPackage(created[0]!, uniqueCats),
      201,
      undefined,
      "no-store",
    );
  });

  router.patch("/:id", requirePermission("tours:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const patch = tourPackageUpdateSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(tourPackages)
      .where(and(eq(tourPackages.id, id), isNull(tourPackages.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Tour package not found.");
    if (existing.version !== patch.version) {
      throw new ConflictError("Tour package was modified concurrently.");
    }

    const existingLinks = await db
      .select({ categoryId: packageCategories.categoryId })
      .from(packageCategories)
      .where(eq(packageCategories.packageId, id));

    const merged: TourPackageWriteInput = {
      slug: patch.slug ?? existing.slug,
      title: patch.title ?? existing.title,
      destinationId: patch.destinationId ?? existing.destinationId,
      classification:
        (patch.classification ?? existing.classification) as TourPackageWriteInput["classification"],
      format: (patch.format ?? existing.format) as TourPackageWriteInput["format"],
      categoryIds: patch.categoryIds ?? existingLinks.map((l) => l.categoryId),
      summary: patch.summary ?? existing.summary,
      description: patch.description ?? existing.description,
      days: patch.days ?? existing.days,
      nights: patch.nights ?? existing.nights,
      minTravellers: patch.minTravellers ?? existing.minTravellers,
      maxTravellers: patch.maxTravellers ?? existing.maxTravellers,
      minDepartureTravellers:
        patch.minDepartureTravellers ?? existing.minDepartureTravellers,
      travellerRules:
        patch.travellerRules ??
        parseJsonSafe(existing.travellerRulesJson, {
          adultsMin: 1,
          childrenAllowed: true,
          infantsAllowed: true,
        }),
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
      themeKey: (patch.themeKey ?? existing.themeKey) as TourPackageWriteInput["themeKey"],
      isSample: patch.isSample ?? existing.isSample === 1,
      isFeatured: patch.isFeatured ?? existing.isFeatured === 1,
      status: (patch.status ?? existing.status) as TourPackageWriteInput["status"],
    };

    // Re-validate merged entity using full write rules
    const validated = tourPackageWriteSchema.parse(merged);

    if (
      validated.status === "published" &&
      existing.status !== "published" &&
      !c.get("staff")?.permissions.includes("tours:publish")
    ) {
      throw new ValidationError("Publishing requires tours:publish permission.");
    }

    await assertPackageReferencesValid(
      db,
      validated.destinationId,
      validated.categoryIds,
      validated.coverImageId,
      validated.gallery.map((g) => g.mediaId),
    );

    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(tourPackages)
      .set({
        slug: validated.slug,
        title: validated.title,
        destinationId: validated.destinationId,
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
        version: existing.version + 1,
        updatedAt: now,
      })
      .where(
        and(eq(tourPackages.id, id), eq(tourPackages.version, patch.version)),
      )
      .returning();

    if (!updated[0]) throw new ConflictError("Concurrent tour package update.");

    const uniqueCats = [...new Set(validated.categoryIds)];
    if (patch.categoryIds) {
      await db
        .delete(packageCategories)
        .where(eq(packageCategories.packageId, id));
      await db.insert(packageCategories).values(
        uniqueCats.map((categoryId) => ({ packageId: id, categoryId })),
      );
    }

    await recordAudit(c, db, {
      action: "tour_package.update",
      resourceType: "tour_package",
      resourceId: id,
      changes: { slug: validated.slug, status: validated.status },
    });

    return ok(
      c,
      formatAdminPackage(updated[0], uniqueCats),
      200,
      undefined,
      "no-store",
    );
  });

  router.post("/:id/publish", requirePermission("tours:publish"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const existingRows = await db
      .select()
      .from(tourPackages)
      .where(and(eq(tourPackages.id, id), isNull(tourPackages.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Tour package not found.");

    const links = await db
      .select({ categoryId: packageCategories.categoryId })
      .from(packageCategories)
      .where(eq(packageCategories.packageId, id));

    tourPackageWriteSchema.parse({
      slug: existing.slug,
      title: existing.title,
      destinationId: existing.destinationId,
      classification: existing.classification,
      format: existing.format,
      categoryIds: links.map((l) => l.categoryId),
      summary: existing.summary,
      description: existing.description,
      days: existing.days,
      nights: existing.nights,
      minTravellers: existing.minTravellers,
      maxTravellers: existing.maxTravellers,
      minDepartureTravellers: existing.minDepartureTravellers,
      travellerRules: parseJsonSafe(existing.travellerRulesJson, {
        adultsMin: 1,
        childrenAllowed: true,
        infantsAllowed: true,
      }),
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
        and(eq(tourPackages.id, id), eq(tourPackages.version, existing.version)),
      )
      .returning();

    if (!updated[0]) throw new ConflictError("Concurrent update during publish.");

    await recordAudit(c, db, {
      action: "tour_package.publish",
      resourceType: "tour_package",
      resourceId: id,
    });

    return ok(
      c,
      formatAdminPackage(
        updated[0],
        links.map((l) => l.categoryId),
      ),
      200,
      undefined,
      "no-store",
    );
  });

  router.post("/:id/archive", requirePermission("tours:publish"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(tourPackages)
      .set({ status: "archived", updatedAt: now })
      .where(and(eq(tourPackages.id, id), isNull(tourPackages.deletedAt)))
      .returning({ id: tourPackages.id, status: tourPackages.status });

    if (!updated[0]) throw new NotFoundError("Tour package not found.");

    await recordAudit(c, db, {
      action: "tour_package.archive",
      resourceType: "tour_package",
      resourceId: id,
    });

    return ok(c, updated[0], 200, undefined, "no-store");
  });

  router.delete("/:id", requirePermission("tours:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const now = Math.floor(Date.now() / 1000);
    const deleted = await db
      .update(tourPackages)
      .set({ deletedAt: now, status: "archived", updatedAt: now })
      .where(and(eq(tourPackages.id, id), isNull(tourPackages.deletedAt)))
      .returning({ id: tourPackages.id });

    if (!deleted[0]) throw new NotFoundError("Tour package not found.");

    await recordAudit(c, db, {
      action: "tour_package.delete",
      resourceType: "tour_package",
      resourceId: id,
    });

    return ok(c, { deleted: true }, 200, undefined, "no-store");
  });

  return router;
}
