import { Hono } from "hono";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { updateSettingSchema } from "./schemas";
import {
  getPublicConfigService,
  listSettingsService,
  upsertSettingService,
} from "./service";

const adminWriteLimit = rateLimitMiddleware({
  bucket: "admin-write",
  bindingName: "RL_ADMIN_WRITE",
  maxRequests: 60,
  windowSeconds: 60,
});

export function createPublicSettingsRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) => {
    const config = await getPublicConfigService(c);
    return ok(c, config, 200, undefined, "public, max-age=60");
  });

  return router;
}

export function createAdminSettingsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("settings:read"), async (c) => {
    const items = await listSettingsService(c);
    return ok(c, items, 200, undefined, "no-store");
  });

  router.put(
    "/:key",
    requirePermission("settings:write"),
    bodyLimitMiddleware(16 * 1024),
    adminWriteLimit,
    async (c) => {
      const key = c.req.param("key").trim();
      const input = updateSettingSchema.parse(await c.req.json());
      const result = await upsertSettingService(
        c,
        c.get("staff")!,
        key,
        input,
      );
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  return router;
}
