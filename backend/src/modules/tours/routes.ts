import { Hono } from "hono";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import { withEdgeCache } from "../../services/cache/edge-cache";
import type { AppEnv } from "../../types/env";
import { BadRequestError, NotFoundError } from "../../utils/errors";
import { buildPaginationMeta } from "../../utils/pagination";
import { ok } from "../../utils/response";
import { slugSchema, uuidSchema } from "../../validators/common";
import { z } from "../../validators/zod";
import {
  tourPackageUpdateSchema,
  tourPackageWriteSchema,
} from "../../validators/catalogue";
import { formatAdminPackage } from "./mapper";
import {
  findAdminPackageById,
  findPublishedPlanDetail,
  listAdminPackages,
  listPublishedCategories,
  listPublishedDestinationsByCategory,
  listPublishedPlansForDestination,
  searchPublishedPackages,
} from "./repository";
import {
  adminTourListSchema,
  durationQuerySchema,
  publicSearchSchema,
} from "./schemas";
import {
  archiveTourPackageService,
  createTourPackageService,
  listTourRevisionsService,
  previewTourPackageService,
  publishTourPackageService,
  restoreTourPackageService,
  restoreTourRevisionService,
  softDeleteTourPackageService,
  hardDeleteTourPackageService,
  updateTourPackageService,
} from "./service";

export function createPublicToursRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/tour-types", async (c) => {
    return withEdgeCache(
      c,
      {
        syncScope: "global",
        cacheControl: "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
      },
      async () => {
        const db = createDb(c.env.DB);
        const items = await listPublishedCategories(db);
        return ok(c, items, 200, undefined, "public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
      },
    );
  });

  router.get("/tour-types/:type/destinations", async (c) => {
    const typeSlug = slugSchema.safeParse(c.req.param("type"));
    if (!typeSlug.success) throw new NotFoundError("Tour category not found.");

    return withEdgeCache(
      c,
      {
        syncScope: "global",
        cacheControl: "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
      },
      async () => {
        const db = createDb(c.env.DB);
        const items = await listPublishedDestinationsByCategory(db, typeSlug.data);
        if (!items) throw new NotFoundError("Tour category not found.");

        return ok(c, items, 200, undefined, "public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
      },
    );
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
      return withEdgeCache(
        c,
        {
          syncScope: "global",
          cacheControl: "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        },
        async () => {
          const db = createDb(c.env.DB);
          const result = await listPublishedPlansForDestination(
            db,
            typeSlug.data,
            destSlug.data,
            days,
          );
          if (!result) throw new NotFoundError("Destination plans not found.");

          return ok(
            c,
            result.plans,
            200,
            { destination: result.destination },
            "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
          );
        },
      );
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

      return withEdgeCache(
        c,
        {
          syncScope: "global",
          cacheControl: "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        },
        async () => {
          const db = createDb(c.env.DB);
          const record = await findPublishedPlanDetail(
            db,
            typeSlug.data,
            destSlug.data,
            planSlug.data,
          );
          if (!record) throw new NotFoundError("Tour itinerary not found.");

          return ok(c, record, 200, undefined, "public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
        },
      );
    },
  );

  router.get("/packages", async (c) => {
    const query = publicSearchSchema.parse(c.req.query());
    return withEdgeCache(
      c,
      {
        syncScope: "global",
        cacheControl: "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
      },
      async () => {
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
          "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        );
      },
    );
  });

  return router;
}

export function createAdminToursRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("tours:read"), async (c) => {
    const query = adminTourListSchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const { rows, links, total, coverMap } = await listAdminPackages(db, {
      status: query.status,
      destinationId: query.destinationId,
      includeDeleted: query.includeDeleted,
      q: query.q,
      hasDraft: query.hasDraft,
      visibility: query.visibility,
      limit: query.limit,
      offset,
    });

    const data = rows.map((pkg) =>
      formatAdminPackage(
        pkg,
        links.filter((l) => l.packageId === pkg.id).map((l) => l.categoryId),
        coverMap.get(pkg.id) ?? null,
      ),
    );

    return ok(
      c,
      data,
      200,
      buildPaginationMeta(total, query.page, query.limit),
      "no-store",
    );
  });

  router.get("/:id", requirePermission("tours:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const found = await findAdminPackageById(db, id, false);
    if (!found) throw new NotFoundError("Tour package not found.");

    return ok(
      c,
      formatAdminPackage(found.pkg, found.categoryIds, found.coverMedia),
      200,
      undefined,
      "no-store",
    );
  });

  router.post(
    "/",
    requirePermission("tours:write"),
    bodyLimitMiddleware(256 * 1024),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const input = tourPackageWriteSchema.parse(await c.req.json());
      const created = await createTourPackageService(
        c,
        c.get("staff")!,
        input,
      );
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.patch(
    "/:id",
    requirePermission("tours:write"),
    bodyLimitMiddleware(256 * 1024),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const patch = tourPackageUpdateSchema.parse(await c.req.json());
      const updated = await updateTourPackageService(
        c,
        c.get("staff")!,
        id,
        patch,
      );
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/publish",
    requirePermission("tours:publish"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const rawBody = await c.req.text();
      let expectedVersion: number | undefined;
      if (rawBody.trim()) {
        let jsonBody: unknown;
        try {
          jsonBody = JSON.parse(rawBody);
        } catch {
          throw new BadRequestError("Malformed JSON payload.");
        }
        const parsed = z
          .object({ version: z.number().int().min(1).optional() })
          .strict()
          .parse(jsonBody);
        expectedVersion = parsed.version;
      }
      const updated = await publishTourPackageService(
        c,
        id,
        c.get("staff")?.id ?? null,
        expectedVersion,
      );
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.get("/:id/preview", requirePermission("tours:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const preview = await previewTourPackageService(c, id);
    return ok(c, preview, 200, undefined, "private, no-store");
  });

  router.get("/:id/revisions", requirePermission("tours:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const revisions = await listTourRevisionsService(c, id);
    return ok(c, revisions, 200, undefined, "no-store");
  });

  router.post(
    "/:id/revisions/restore",
    requirePermission("tours:write"),
    bodyLimitMiddleware(8 * 1024),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const body = z
        .object({
          revisionId: uuidSchema,
          version: z.number().int().min(1).optional(),
        })
        .strict()
        .parse(await c.req.json());
      const restored = await restoreTourRevisionService(
        c,
        c.get("staff")!,
        id,
        body.revisionId,
        body.version,
      );
      return ok(c, restored, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/archive",
    requirePermission("tours:publish"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const updated = await archiveTourPackageService(c, id);
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/restore",
    requirePermission("tours:restore"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const restored = await restoreTourPackageService(c, id);
      return ok(c, restored, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id/permanent",
    requirePermission("tours:write"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const deleted = await hardDeleteTourPackageService(c, id);
      return ok(c, deleted, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id",
    requirePermission("tours:write"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const deleted = await softDeleteTourPackageService(c, id);
      return ok(c, deleted, 200, undefined, "no-store");
    },
  );

  return router;
}
