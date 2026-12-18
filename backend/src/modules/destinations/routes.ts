import { Hono } from "hono";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import {
  destinations,
  mediaAssets,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import { paginationQuerySchema } from "../../utils/pagination";
import { ok } from "../../utils/response";
import {
  classificationSchema,
  publishStatusSchema,
  slugSchema,
  uuidSchema,
} from "../../validators/common";
import { recordAudit } from "../audit/service";

const destinationWriteSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().max(120).default(""),
  region: z.string().trim().max(120).default(""),
  classification: classificationSchema.default("international"),
  summary: z.string().trim().min(1).max(320),
  description: z.string().trim().min(1).max(4000),
  coverImageId: uuidSchema.nullable().optional(),
  status: publishStatusSchema.default("draft"),
});

const destinationUpdateSchema = destinationWriteSchema.partial().extend({
  version: z.number().int().min(1),
});

const categoryWriteSchema = z.object({
  slug: slugSchema,
  label: z.string().trim().min(2).max(120),
  caption: z.string().trim().max(240).default(""),
  icon: slugSchema.default("compass"),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  status: publishStatusSchema.default("published"),
});

const categoryUpdateSchema = categoryWriteSchema.partial().extend({
  version: z.number().int().min(1),
});

export function createAdminDestinationsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/categories", requirePermission("destinations:read"), async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(tourCategories)
      .where(isNull(tourCategories.deletedAt))
      .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));
    return ok(c, rows, 200, undefined, "no-store");
  });

  router.post(
    "/categories",
    requirePermission("destinations:write"),
    async (c) => {
      const input = categoryWriteSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);
      const dup = await db
        .select({ id: tourCategories.id })
        .from(tourCategories)
        .where(eq(tourCategories.slug, input.slug))
        .limit(1);
      if (dup[0]) throw new ConflictError("Category slug already exists.");

      const id = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      await db.insert(tourCategories).values({
        id,
        slug: input.slug,
        label: input.label,
        caption: input.caption,
        icon: input.icon,
        sortOrder: input.sortOrder,
        status: input.status,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      await recordAudit(c, db, {
        action: "category.create",
        resourceType: "tour_category",
        resourceId: id,
        changes: { slug: input.slug, label: input.label },
      });

      const created = await db
        .select()
        .from(tourCategories)
        .where(eq(tourCategories.id, id))
        .limit(1);
      return ok(c, created[0], 201, undefined, "no-store");
    },
  );

  router.patch(
    "/categories/:id",
    requirePermission("destinations:write"),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = categoryUpdateSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);

      const existingRows = await db
        .select()
        .from(tourCategories)
        .where(and(eq(tourCategories.id, id), isNull(tourCategories.deletedAt)))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new NotFoundError("Category not found.");
      if (existing.version !== input.version) {
        throw new ConflictError("Category was modified concurrently.");
      }

      const now = Math.floor(Date.now() / 1000);
      const updated = await db
        .update(tourCategories)
        .set({
          slug: input.slug ?? existing.slug,
          label: input.label ?? existing.label,
          caption: input.caption ?? existing.caption,
          icon: input.icon ?? existing.icon,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          status: input.status ?? existing.status,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(tourCategories.id, id),
            eq(tourCategories.version, input.version),
          ),
        )
        .returning();

      if (!updated[0]) throw new ConflictError("Concurrent category update.");

      await recordAudit(c, db, {
        action: "category.update",
        resourceType: "tour_category",
        resourceId: id,
        changes: { status: updated[0].status, slug: updated[0].slug },
      });

      return ok(c, updated[0], 200, undefined, "no-store");
    },
  );

  router.get("/", requirePermission("destinations:read"), async (c) => {
    const query = paginationQuerySchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;

    const rows = await db
      .select({
        destination: destinations,
        coverUrl: mediaAssets.url,
        coverAlt: mediaAssets.alt,
      })
      .from(destinations)
      .leftJoin(mediaAssets, eq(destinations.coverImageId, mediaAssets.id))
      .where(isNull(destinations.deletedAt))
      .orderBy(asc(destinations.name))
      .limit(query.limit)
      .offset(offset);

    const data = rows.map(({ destination, coverUrl, coverAlt }) => ({
      ...destination,
      coverImage: coverUrl ? { url: coverUrl, alt: coverAlt || "" } : null,
    }));

    return ok(
      c,
      data,
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  router.post("/", requirePermission("destinations:write"), async (c) => {
    const input = destinationWriteSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const dup = await db
      .select({ id: destinations.id })
      .from(destinations)
      .where(eq(destinations.slug, input.slug))
      .limit(1);
    if (dup[0]) throw new ConflictError("Destination slug already exists.");

    if (input.coverImageId) {
      const media = await db
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.id, input.coverImageId),
            isNull(mediaAssets.deletedAt),
          ),
        )
        .limit(1);
      if (!media[0]) throw new NotFoundError("Referenced cover image not found.");
    }

    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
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
      status: input.status,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit(c, db, {
      action: "destination.create",
      resourceType: "destination",
      resourceId: id,
      changes: { slug: input.slug, status: input.status },
    });

    const created = await db
      .select()
      .from(destinations)
      .where(eq(destinations.id, id))
      .limit(1);
    return ok(c, created[0], 201, undefined, "no-store");
  });

  router.patch("/:id", requirePermission("destinations:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const input = destinationUpdateSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(destinations)
      .where(and(eq(destinations.id, id), isNull(destinations.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Destination not found.");
    if (existing.version !== input.version) {
      throw new ConflictError("Destination was modified concurrently.");
    }

    if (input.coverImageId) {
      const media = await db
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.id, input.coverImageId),
            isNull(mediaAssets.deletedAt),
          ),
        )
        .limit(1);
      if (!media[0]) throw new NotFoundError("Referenced cover image not found.");
    }

    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(destinations)
      .set({
        slug: input.slug ?? existing.slug,
        name: input.name ?? existing.name,
        country: input.country ?? existing.country,
        region: input.region ?? existing.region,
        classification: input.classification ?? existing.classification,
        summary: input.summary ?? existing.summary,
        description: input.description ?? existing.description,
        coverImageId:
          input.coverImageId === undefined
            ? existing.coverImageId
            : input.coverImageId,
        status: input.status ?? existing.status,
        version: existing.version + 1,
        updatedAt: now,
      })
      .where(and(eq(destinations.id, id), eq(destinations.version, input.version)))
      .returning();

    if (!updated[0]) throw new ConflictError("Concurrent destination update.");

    await recordAudit(c, db, {
      action: "destination.update",
      resourceType: "destination",
      resourceId: id,
      changes: { status: updated[0].status, slug: updated[0].slug },
    });

    return ok(c, updated[0], 200, undefined, "no-store");
  });

  router.delete("/:id", requirePermission("destinations:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const existing = await db
      .select({ id: destinations.id })
      .from(destinations)
      .where(and(eq(destinations.id, id), isNull(destinations.deletedAt)))
      .limit(1);
    if (!existing[0]) throw new NotFoundError("Destination not found.");

    const activePackages = await db
      .select({ id: tourPackages.id })
      .from(tourPackages)
      .where(
        and(eq(tourPackages.destinationId, id), isNull(tourPackages.deletedAt)),
      )
      .limit(1);
    if (activePackages[0]) {
      throw new ConflictError(
        "Cannot delete destination while tour packages reference it.",
      );
    }

    const now = Math.floor(Date.now() / 1000);
    await db
      .update(destinations)
      .set({ deletedAt: now, status: "archived", updatedAt: now })
      .where(eq(destinations.id, id));

    await recordAudit(c, db, {
      action: "destination.delete",
      resourceType: "destination",
      resourceId: id,
    });

    return ok(c, { deleted: true }, 200, undefined, "no-store");
  });

  return router;
}
