import { Hono } from "hono";
import { isNonDevEnvironment } from "../../config/env";
import { createDb } from "../../database/client";
import { authenticateStaff } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { signHs256Jwt, timingSafeEqualStrings } from "../../utils/crypto";
import { ForbiddenError, UnauthorizedError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { recordAudit, recordAuditSafe } from "../audit/service";
import {
  findActiveStaffLoginCandidate,
  markLastLoginAndRevokePrior,
  revokeUserSessionsBefore,
} from "./repository";
import { devTokenRequestSchema } from "./schemas";

export function createAuthRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/me", authenticateStaff, (c) => {
    const staff = c.get("staff");
    return ok(c, staff, 200, undefined, "no-store");
  });

  router.post("/logout", authenticateStaff, async (c) => {
    const staff = c.get("staff")!;
    const db = createDb(c.env.DB);
    // Revoke any tokens issued before or at this second
    const cutoff = Math.floor(Date.now() / 1000) + 1;
    await revokeUserSessionsBefore(db, staff.id, cutoff);

    await recordAudit(c, db, {
      action: "auth.logout",
      resourceType: "auth_session",
      resourceId: staff.id,
      changes: { method: staff.authMethod },
    });

    const teamDomain = c.env.CF_ACCESS_TEAM_DOMAIN?.replace(/^https?:\/\//, "").replace(
      /\/$/,
      "",
    );
    return ok(
      c,
      {
        loggedOut: true,
        revokedBefore: cutoff,
        accessLogoutUrl: teamDomain
          ? `https://${teamDomain}/cdn-cgi/access/logout`
          : null,
      },
      200,
      undefined,
      "no-store",
    );
  });

  // Strictly development-only token minting; blocked in staging and production
  router.post(
    "/token",
    bodyLimitMiddleware(4 * 1024),
    rateLimitMiddleware({
      bucket: "auth",
      bindingName: "RL_AUTH",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      if (isNonDevEnvironment(c.env)) {
        const db = createDb(c.env.DB);
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: "/api/v1/admin/token",
          result: "denied",
          actorEmail: "anonymous",
          actorRole: "unauthenticated",
          changes: { reason: "dev_token_disabled_in_non_dev" },
        });
        throw new ForbiddenError(
          "Local token exchange is disabled outside development. Use Cloudflare Zero Trust Access.",
        );
      }

      const configuredSecret = c.env.ADMIN_JWT_SECRET?.trim();
      if (!configuredSecret || configuredSecret.length < 32) {
        throw new UnauthorizedError("ADMIN_JWT_SECRET is not configured.");
      }

      const input = devTokenRequestSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);

      if (!timingSafeEqualStrings(input.secret, configuredSecret)) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: "/api/v1/admin/token",
          result: "failure",
          actorEmail: input.email.toLowerCase(),
          actorRole: "unauthenticated",
          changes: { reason: "invalid_dev_secret" },
        });
        throw new UnauthorizedError("Invalid credentials.");
      }

      const user = await findActiveStaffLoginCandidate(db, input.email);
      if (!user || user.isActive !== 1) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: user?.id || "/api/v1/admin/token",
          result: "failure",
          actorId: user?.id ?? null,
          actorEmail: input.email.toLowerCase(),
          actorRole: "unauthenticated",
          changes: { reason: user ? "inactive_user" : "unknown_user" },
        });
        throw new ForbiddenError("Staff user not found or inactive.");
      }

      const now = Math.floor(Date.now() / 1000);
      await markLastLoginAndRevokePrior(db, user.id, now);

      const token = await signHs256Jwt(
        { sub: user.id, email: user.email },
        configuredSecret,
        3600,
      );

      await recordAuditSafe(c, db, {
        action: "auth.login",
        resourceType: "auth_session",
        resourceId: user.id,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: "development",
        changes: { method: "bearer-token" },
      });

      return ok(
        c,
        { token, tokenType: "Bearer", expiresInSeconds: 3600 },
        200,
        undefined,
        "no-store",
      );
    },
  );

  return router;
}
