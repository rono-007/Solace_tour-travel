import { Hono } from "hono";
import { and, asc, desc, eq, gt, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  specialPackages,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import { recordAudit } from "../audit/service";

const promotionWriteSchema = z
  .object({
    packageId: uuidSchema,
    categoryId: uuidSchema,
    bannerImageId: uuidSchema.nullable().optional(),
    headline: z.string().trim().min(2).max(160),
    message: z.string().trim().min(2).max(400),
    placement: z.enum(["homepage"]).default("homepage"),
    priority: z.number().int().min(0).max(1000).default(0),
    enabled: z.boolean().default(false),
    startsAt: z.number().int().positive(),
    endsAt: z.number().int().positive(),
  })
  .refine((data) => data.endsAt > data.startsAt, {
    path: ["endsAt"],
    message: "endsAt must be after startsAt.",
  });

const promotionUpdateSchema = z.object({
  version: z.number().int().min(1),
  headline: z.string().trim().min(2).max(160).optional(),
  message: z.string().trim().min(2).max(400).optional(),
  priority: z.number().int().min(0).max(1000).optional(),
  enabled: z.boolean().optional(),
  startsAt: z.number().int().positive().optional(),
  endsAt: z.number().int().positive().optional(),
  bannerImageId: uuidSchema.nullable().optional(),
});

export function createPublicPromotionsRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) => {
    const placement = c.req.query("placement") || "homepage";
    const db = createDb(c.env.DB);
    const now = Math.floor(Date.now() / 1000);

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
      .leftJoin(mediaAssets, eq(specialPackages.bannerImageId, mediaAssets.id))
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

    const hit = rows[0];
    if (!hit) {
      return ok(c, null, 200, undefined, "no-store");
    }

    return ok(
      c,
      {
        id: hit.offer.id,
        revision: hit.offer.revision,
        headline: hit.offer.headline,
        message: hit.offer.message,
        expiresAt: hit.offer.endsAt,
        planPath: `/tours/${hit.catSlug}/${hit.destSlug}/${hit.pkgSlug}`,
        bannerImage: hit.bannerUrl
          ? { url: hit.bannerUrl, alt: hit.bannerAlt || "" }
          : null,
      },
      200,
      undefined,
      "no-store",
    );
  });

  return router;
}

export function createAdminPromotionsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("promotions:read"), async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(specialPackages)
      .where(isNull(specialPackages.deletedAt))
      .orderBy(desc(specialPackages.priority), desc(specialPackages.createdAt));

    return ok(
      c,
      rows.map((r) => ({ ...r, enabled: r.enabled === 1 })),
      200,
      undefined,
      "no-store",
    );
  });

  router.post("/", requirePermission("promotions:write"), async (c) => {
    const input = promotionWriteSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const link = await db
      .select({ packageId: packageCategories.packageId })
      .from(packageCategories)
      .where(
        and(
          eq(packageCategories.packageId, input.packageId),
          eq(packageCategories.categoryId, input.categoryId),
        ),
      )
      .limit(1);
    if (!link[0]) {
      throw new NotFoundError(
        "The selected package is not linked to the specified category.",
      );
    }

    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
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

    await recordAudit(c, db, {
      action: "promotion.create",
      resourceType: "special_package",
      resourceId: id,
      changes: { headline: input.headline, enabled: input.enabled },
    });

    const created = await db
      .select()
      .from(specialPackages)
      .where(eq(specialPackages.id, id))
      .limit(1);
    return ok(
      c,
      { ...created[0], enabled: created[0]!.enabled === 1 },
      201,
      undefined,
      "no-store",
    );
  });

  router.patch("/:id", requirePermission("promotions:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const input = promotionUpdateSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(specialPackages)
      .where(and(eq(specialPackages.id, id), isNull(specialPackages.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Promotion not found.");
    if (existing.version !== input.version) {
      throw new ConflictError("Promotion was modified concurrently.");
    }

    const startsAt = input.startsAt ?? existing.startsAt;
    const endsAt = input.endsAt ?? existing.endsAt;
    if (endsAt <= startsAt) {
      throw new ConflictError("endsAt must be after startsAt.");
    }

    const bumpRevision =
      (input.headline !== undefined && input.headline !== existing.headline) ||
      (input.message !== undefined && input.message !== existing.message) ||
      (input.enabled === true && existing.enabled === 0);

    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(specialPackages)
      .set({
        headline: input.headline ?? existing.headline,
        message: input.message ?? existing.message,
        priority: input.priority ?? existing.priority,
        enabled:
          input.enabled === undefined
            ? existing.enabled
            : input.enabled
              ? 1
              : 0,
        startsAt,
        endsAt,
        bannerImageId:
          input.bannerImageId === undefined
            ? existing.bannerImageId
            : input.bannerImageId,
        revision: bumpRevision ? existing.revision + 1 : existing.revision,
        version: existing.version + 1,
        updatedAt: now,
      })
      .where(
        and(
          eq(specialPackages.id, id),
          eq(specialPackages.version, input.version),
        ),
      )
      .returning();

    if (!updated[0]) throw new ConflictError("Concurrent promotion update.");

    await recordAudit(c, db, {
      action: "promotion.update",
      resourceType: "special_package",
      resourceId: id,
      changes: { enabled: updated[0].enabled === 1, revision: updated[0].revision },
    });

    return ok(
      c,
      { ...updated[0], enabled: updated[0].enabled === 1 },
      200,
      undefined,
      "no-store",
    );
  });

  router.delete("/:id", requirePermission("promotions:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const now = Math.floor(Date.now() / 1000);
    const deleted = await db
      .update(specialPackages)
      .set({ deletedAt: now, enabled: 0, updatedAt: now })
      .where(and(eq(specialPackages.id, id), isNull(specialPackages.deletedAt)))
      .returning({ id: specialPackages.id });

    if (!deleted[0]) throw new NotFoundError("Promotion not found.");

    await recordAudit(c, db, {
      action: "promotion.delete",
      resourceType: "special_package",
      resourceId: id,
    });

    return ok(c, { deleted: true }, 200, undefined, "no-store");
  });

  return router;
}
