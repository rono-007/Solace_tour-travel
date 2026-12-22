import { Hono } from "hono";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import { withEdgeCache } from "../../services/cache/edge-cache";
import type { AppEnv } from "../../types/env";
import { NotFoundError, ValidationError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { slugSchema, uuidSchema } from "../../validators/common";
import {
  BUILTIN_PAGE_SLUGS,
  cmsListQuerySchema,
  publishCmsDocumentSchema,
  RESERVED_CMS_PAGE_SLUGS,
  restoreCmsRevisionSchema,
} from "./schemas";
import {
  archiveAdminCmsDocumentService,
  createAdminCmsPageService,
  createAdminRedirectService,
  deleteAdminRedirectService,
  getAdminCmsDocumentService,
  getPublicCmsPageService,
  getPublicSiteCmsService,
  listAdminCmsDocumentsService,
  listAdminCmsRevisionsService,
  listAdminRedirectsService,
  previewAdminCmsDocumentService,
  publishAdminCmsDocumentService,
  resolvePublicCmsPathService,
  restoreAdminCmsRevisionService,
  updateAdminCmsDocumentDraftService,
} from "./service";

const adminWriteLimit = rateLimitMiddleware({
  bucket: "admin-write",
  bindingName: "RL_ADMIN_WRITE",
  maxRequests: 60,
  windowSeconds: 60,
});

export function createPublicCmsRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/site", async (c) => {
    return withEdgeCache(
      c,
      {
        syncScope: "cms",
        cacheControl: "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
      },
      async () => {
        const bundle = await getPublicSiteCmsService(c);
        return ok(c, bundle, 200, undefined, "public, max-age=60, s-maxage=600, stale-while-revalidate=3600");
      },
    );
  });

  router.get("/pages/:slug", async (c) => {
    const parsedSlug = slugSchema.safeParse(c.req.param("slug"));
    if (!parsedSlug.success) throw new NotFoundError("Page not found.");
    return withEdgeCache(
      c,
      {
        syncScope: "cms",
        cacheControl: "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
      },
      async () => {
        const page = await getPublicCmsPageService(c, parsedSlug.data);
        if (!page) throw new NotFoundError("Page not found.");
        return ok(c, page, 200, undefined, "public, max-age=60, s-maxage=600, stale-while-revalidate=3600");
      },
    );
  });

  router.get("/resolve", async (c) => {
    const path = c.req.query("path") || "/";
    if (!path.startsWith("/") || path.startsWith("//") || path.length > 240) {
      throw new ValidationError("Invalid path query.");
    }
    return withEdgeCache(
      c,
      {
        syncScope: "cms",
        cacheControl: "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
      },
      async () => {
        const resolved = await resolvePublicCmsPathService(c, path);
        if (resolved.type === "not_found") {
          throw new NotFoundError("Content not found.");
        }
        return ok(
          c,
          resolved,
          200,
          undefined,
          "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
        );
      },
    );
  });

  return router;
}

export function createAdminCmsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/documents", requirePermission("cms:read"), async (c) => {
    const query = cmsListQuerySchema.parse(c.req.query());
    const items = await listAdminCmsDocumentsService(c, query);
    return ok(c, items, 200, undefined, "no-store");
  });

  router.get("/reserved-slugs", requirePermission("cms:read"), async (c) => {
    return ok(
      c,
      {
        reservedSlugs: [...RESERVED_CMS_PAGE_SLUGS].sort(),
        builtinSlugs: [...BUILTIN_PAGE_SLUGS].sort(),
      },
      200,
      undefined,
      "no-store",
    );
  });

  router.post(
    "/pages",
    requirePermission("cms:write"),
    bodyLimitMiddleware(256 * 1024),
    adminWriteLimit,
    async (c) => {
      const created = await createAdminCmsPageService(
        c,
        c.get("staff")!,
        await c.req.json(),
      );
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.get("/documents/:id", requirePermission("cms:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const detail = await getAdminCmsDocumentService(c, id);
    return ok(c, detail, 200, undefined, "no-store");
  });

  router.get(
    "/documents/:id/preview",
    requirePermission("cms:read"),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const preview = await previewAdminCmsDocumentService(c, id);
      return ok(c, preview, 200, undefined, "no-store");
    },
  );

  router.put(
    "/documents/:id",
    requirePermission("cms:read"),
    bodyLimitMiddleware(512 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const updated = await updateAdminCmsDocumentDraftService(
        c,
        c.get("staff")!,
        id,
        await c.req.json(),
      );
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/documents/:id/publish",
    requirePermission("cms:read"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = publishCmsDocumentSchema.parse(await c.req.json());
      const published = await publishAdminCmsDocumentService(
        c,
        c.get("staff")!,
        id,
        input,
      );
      return ok(c, published, 200, undefined, "no-store");
    },
  );

  router.post(
    "/documents/:id/archive",
    requirePermission("cms:publish"),
    bodyLimitMiddleware(8 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const body = publishCmsDocumentSchema.parse(await c.req.json());
      const archived = await archiveAdminCmsDocumentService(
        c,
        c.get("staff")!,
        id,
        body.version,
      );
      return ok(c, archived, 200, undefined, "no-store");
    },
  );

  router.get(
    "/documents/:id/revisions",
    requirePermission("cms:read"),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const revisions = await listAdminCmsRevisionsService(c, id);
      return ok(c, revisions, 200, undefined, "no-store");
    },
  );

  router.post(
    "/documents/:id/restore",
    requirePermission("cms:read"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = restoreCmsRevisionSchema.parse(await c.req.json());
      const restored = await restoreAdminCmsRevisionService(
        c,
        c.get("staff")!,
        id,
        input,
      );
      return ok(c, restored, 200, undefined, "no-store");
    },
  );

  router.get("/redirects", requirePermission("cms:read"), async (c) => {
    const items = await listAdminRedirectsService(c);
    return ok(c, items, 200, undefined, "no-store");
  });

  router.post(
    "/redirects",
    requirePermission("cms:redirects"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const created = await createAdminRedirectService(
        c,
        c.get("staff")!,
        await c.req.json(),
      );
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.delete(
    "/redirects/:id",
    requirePermission("cms:redirects"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const res = await deleteAdminRedirectService(c, id);
      return ok(c, res, 200, undefined, "no-store");
    },
  );

  return router;
}
