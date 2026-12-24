import { Hono } from "hono";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import {
  categoryUpdateSchema,
  categoryWriteSchema,
  destinationListQuerySchema,
  destinationRestoreSchema,
  destinationUpdateSchema,
  destinationWriteSchema,
} from "./schemas";
import {
  createCategoryService,
  createDestinationService,
  listCategoriesService,
  listDestinationsService,
  restoreDestinationService,
  softDeleteDestinationService,
  hardDeleteDestinationService,
  updateCategoryService,
  updateDestinationService,
} from "./service";

const adminWriteLimit = rateLimitMiddleware({
  bucket: "admin-write",
  bindingName: "RL_ADMIN_WRITE",
  maxRequests: 60,
  windowSeconds: 60,
});

export function createAdminDestinationsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/categories", requirePermission("destinations:read"), async (c) => {
    const items = await listCategoriesService(c);
    return ok(c, items, 200, undefined, "no-store");
  });

  router.post(
    "/categories",
    requirePermission("destinations:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const input = categoryWriteSchema.parse(await c.req.json());
      const created = await createCategoryService(c, input);
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.patch(
    "/categories/:id",
    requirePermission("destinations:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = categoryUpdateSchema.parse(await c.req.json());
      const updated = await updateCategoryService(c, id, input);
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.get("/", requirePermission("destinations:read"), async (c) => {
    const query = destinationListQuerySchema.parse(c.req.query());
    const offset = (query.page - 1) * query.limit;
    const data = await listDestinationsService(c, {
      includeDeleted: query.includeDeleted,
      limit: query.limit,
      offset,
    });

    return ok(
      c,
      data,
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  router.post(
    "/",
    requirePermission("destinations:write"),
    bodyLimitMiddleware(32 * 1024),
    adminWriteLimit,
    async (c) => {
      const input = destinationWriteSchema.parse(await c.req.json());
      const created = await createDestinationService(c, input);
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.patch(
    "/:id",
    requirePermission("destinations:write"),
    bodyLimitMiddleware(32 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = destinationUpdateSchema.parse(await c.req.json());
      const updated = await updateDestinationService(c, id, input);
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/restore",
    requirePermission("destinations:write"),
    bodyLimitMiddleware(4 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const raw = await c.req.text();
      const body = raw.trim()
        ? destinationRestoreSchema.parse(JSON.parse(raw))
        : {};
      const restored = await restoreDestinationService(c, id, body.version);
      return ok(c, restored, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id/permanent",
    requirePermission("destinations:write"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await hardDeleteDestinationService(c, id);
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id",
    requirePermission("destinations:write"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await softDeleteDestinationService(c, id);
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  return router;
}
