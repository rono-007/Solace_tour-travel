import { Hono } from "hono";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { eventInputSchema, securityWindowQuerySchema } from "./schemas";
import {
  getAnalyticsDashboardService,
  getAnalyticsSummaryService,
  getSecurityRejectionMetricsService,
  recordAnalyticsEventService,
} from "./service";

export function createPublicAnalyticsRoutes() {
  const router = new Hono<AppEnv>();

  router.post(
    "/events",
    bodyLimitMiddleware(8 * 1024),
    rateLimitMiddleware({
      bucket: "analytics",
      bindingName: "RL_ANALYTICS",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const body = eventInputSchema.parse(await c.req.json());
      const result = await recordAnalyticsEventService(c, body);
      return ok(c, result, 202, undefined, "no-store");
    },
  );

  return router;
}

export function createAdminAnalyticsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff, requirePermission("analytics:read"));

  router.get("/summary", async (c) => {
    const summary = await getAnalyticsSummaryService(c);
    return ok(c, summary, 200, undefined, "no-store");
  });

  router.get("/dashboard", async (c) => {
    const dashboard = await getAnalyticsDashboardService(c);
    return ok(c, dashboard, 200, undefined, "no-store");
  });

  router.get("/security", async (c) => {
    const { hours } = securityWindowQuerySchema.parse(c.req.query());
    const report = await getSecurityRejectionMetricsService(c, hours);
    return ok(c, report, 200, undefined, "no-store");
  });

  return router;
}
