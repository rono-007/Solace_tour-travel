import { Hono } from "hono";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import {
  promotionQuerySchema,
  promotionRestoreSchema,
  promotionUpdateSchema,
  promotionWriteSchema,
} from "./schemas";
import {
  createPromotionService,
  getPublicPromotionService,
  listPromotionsService,
  restorePromotionService,
  softDeletePromotionService,
  updatePromotionService,
} from "./service";

const adminWriteLimit = rateLimitMiddleware({
  bucket: "admin-write",
  bindingName: "RL_ADMIN_WRITE",
  maxRequests: 60,
  windowSeconds: 60,
});

export function createPublicPromotionsRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) => {
    const query = promotionQuerySchema.parse(c.req.query());
    const result = await getPublicPromotionService(c, query.placement);
    return ok(c, result, 200, undefined, "no-store");
  });

  return router;
}

export function createAdminPromotionsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("promotions:read"), async (c) => {
    const items = await listPromotionsService(c);
    return ok(c, items, 200, undefined, "no-store");
  });

  router.post(
    "/",
    requirePermission("promotions:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const input = promotionWriteSchema.parse(await c.req.json());
      const created = await createPromotionService(c, input);
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.patch(
    "/:id",
    requirePermission("promotions:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = promotionUpdateSchema.parse(await c.req.json());
      const updated = await updatePromotionService(c, id, input);
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/restore",
    requirePermission("promotions:write"),
    bodyLimitMiddleware(4 * 1024),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const raw = await c.req.text();
      const body = raw.trim()
        ? promotionRestoreSchema.parse(JSON.parse(raw))
        : {};
      const restored = await restorePromotionService(c, id, body.version);
      return ok(c, restored, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id",
    requirePermission("promotions:write"),
    adminWriteLimit,
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await softDeletePromotionService(c, id);
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  return router;
}
