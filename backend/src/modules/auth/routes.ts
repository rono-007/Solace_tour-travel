import { Hono } from "hono";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import { users } from "../../database/schema";
import { authenticateStaff } from "../../middleware/auth";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { signHs256Jwt, timingSafeEqualStrings } from "../../utils/crypto";
import { ForbiddenError, UnauthorizedError } from "../../utils/errors";
import { ok } from "../../utils/response";

const tokenRequestSchema = z.object({
  email: z.string().trim().email().max(254),
  secret: z.string().min(16).max(256),
});

export function createAuthRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/me", authenticateStaff, (c) => {
    const staff = c.get("staff");
    return ok(c, staff, 200, undefined, "no-store");
  });

  // Development-only session minting for testing when Cloudflare Access is absent
  router.post(
    "/token",
    rateLimitMiddleware({ bucket: "admin-token", maxRequests: 10, windowSeconds: 60 }),
    async (c) => {
      if ((c.env.ENVIRONMENT || "development") !== "development") {
        throw new ForbiddenError(
          "Local token exchange is disabled outside development. Use Cloudflare Access.",
        );
      }

      const configuredSecret = c.env.ADMIN_JWT_SECRET?.trim();
      if (!configuredSecret || configuredSecret.length < 32) {
        throw new UnauthorizedError("ADMIN_JWT_SECRET is not configured.");
      }

      const input = tokenRequestSchema.parse(await c.req.json());
      if (!timingSafeEqualStrings(input.secret, configuredSecret)) {
        throw new UnauthorizedError("Invalid credentials.");
      }

      const db = createDb(c.env.DB);
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          isActive: users.isActive,
        })
        .from(users)
        .where(
          and(
            eq(users.email, input.email.toLowerCase()),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);

      const user = rows[0];
      if (!user || user.isActive !== 1) {
        throw new ForbiddenError("Staff user not found or inactive.");
      }

      await db
        .update(users)
        .set({ lastLoginAt: Math.floor(Date.now() / 1000) })
        .where(eq(users.id, user.id));

      const token = await signHs256Jwt(
        { sub: user.id, email: user.email },
        configuredSecret,
        3600,
      );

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
