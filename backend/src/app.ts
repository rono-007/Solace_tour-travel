import { Hono } from "hono";
import { createAdminCmsRoutes, createPublicCmsRoutes } from "./modules/cms/routes";
import { validateEnv } from "./config/env";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler } from "./middleware/error-handler";
import { requestIdMiddleware } from "./middleware/request-id";
import { securityHeadersMiddleware } from "./middleware/security-headers";
import {
  createAdminAnalyticsRoutes,
  createPublicAnalyticsRoutes,
} from "./modules/analytics/routes";
import { createAuditRoutes } from "./modules/audit/routes";
import { createAuthRoutes } from "./modules/auth/routes";
import { createAdminDestinationsRoutes } from "./modules/destinations/routes";
import {
  createAdminEnquiriesRoutes,
  createPublicEnquiriesRoutes,
} from "./modules/enquiries/routes";
import {
  createAdminMediaRoutes,
  createPublicMediaRoutes,
} from "./modules/media/routes";
import {
  createAdminPromotionsRoutes,
  createPublicPromotionsRoutes,
} from "./modules/promotions/routes";
import {
  createAdminSettingsRoutes,
  createPublicSettingsRoutes,
} from "./modules/settings/routes";
import {
  createAdminToursRoutes,
  createPublicToursRoutes,
} from "./modules/tours/routes";
import { createPublicCatalogueSyncRoutes } from "./modules/sync/routes";
import { createUsersRoutes } from "./modules/users/routes";
import { buildOpenApiDocument } from "./openapi/spec";
import type { AppEnv } from "./types/env";
import { fail, ok } from "./utils/response";

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use("*", requestIdMiddleware);
  app.use("*", securityHeadersMiddleware);
  app.use("*", corsMiddleware);

  // Runtime environment validation guard
  app.use("/api/*", async (c, next) => {
    validateEnv(c.env);
    await next();
  });

  app.onError(errorHandler);

  const v1 = new Hono<AppEnv>();

  // Health & Readiness check
  v1.get("/health", async (c) => {
    try {
      await c.env.DB.prepare("SELECT 1 AS ok").first();
      return ok(
        c,
        {
          status: "healthy",
          database: "connected",
          environment: c.env.ENVIRONMENT || "development",
        },
        200,
        undefined,
        "no-store",
      );
    } catch {
      return fail(c, 503, "DB_UNAVAILABLE", "Database health check failed.");
    }
  });

  // OpenAPI JSON & Documentation Viewer
  v1.get("/openapi.json", (c) => {
    const origin = new URL(c.req.url).origin;
    return c.json(buildOpenApiDocument(origin), 200, {
      "Cache-Control": "public, max-age=300",
    });
  });

  v1.get("/docs", (c) => {
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Solace API Reference</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/v1/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`;
    return c.html(html);
  });

  // Public APIs
  v1.route("/", createPublicToursRoutes());
  v1.route("/", createPublicCatalogueSyncRoutes());
  v1.route("/cms", createPublicCmsRoutes());
  v1.route("/special-packages", createPublicPromotionsRoutes());
  v1.route("/enquiries", createPublicEnquiriesRoutes());
  v1.route("/media", createPublicMediaRoutes());
  v1.route("/analytics", createPublicAnalyticsRoutes());
  v1.route("/public-config", createPublicSettingsRoutes());

  // Protected Admin APIs (default-deny RBAC inside each module)
  v1.route("/admin", createAuthRoutes());
  v1.route("/admin/cms", createAdminCmsRoutes());
  v1.route("/admin/users", createUsersRoutes());
  v1.route("/admin/tours", createAdminToursRoutes());
  v1.route("/admin/destinations", createAdminDestinationsRoutes());
  v1.route("/admin/media", createAdminMediaRoutes());
  v1.route("/admin/promotions", createAdminPromotionsRoutes());
  v1.route("/admin/enquiries", createAdminEnquiriesRoutes());
  v1.route("/admin/analytics", createAdminAnalyticsRoutes());
  v1.route("/admin/audit-logs", createAuditRoutes());
  v1.route("/admin/settings", createAdminSettingsRoutes());

  app.get("/", (c) =>
    ok(
      c,
      {
        service: "solace-api",
        version: "1.0.0",
        status: "ok",
        endpoints: {
          health: "/api/v1/health",
          docs: "/api/v1/docs",
          openapi: "/api/v1/openapi.json",
          publicConfig: "/api/v1/public-config",
          tourTypes: "/api/v1/tour-types",
          packages: "/api/v1/packages",
        },
      },
      200,
      undefined,
      "public, max-age=300",
    ),
  );

  app.route("/api/v1", v1);

  app.notFound((c) => fail(c, 404, "NOT_FOUND", "Endpoint not found."));

  return app;
}

const app = createApp();
export default app;
