import { Hono } from "hono";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import { permissions, rolePermissions, roles, users } from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import { recordAudit } from "../audit/service";

const createUserSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(2).max(120),
  roleSlug: z.enum(["admin", "editor", "enquiry_agent"]),
  isActive: z.boolean().default(true),
});

const updateUserSchema = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(2).max(120).optional(),
  roleSlug: z.enum(["admin", "editor", "enquiry_agent"]).optional(),
  isActive: z.boolean().optional(),
});

export function createUsersRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/roles", requirePermission("users:read"), async (c) => {
    const db = createDb(c.env.DB);
    const allRoles = await db.select().from(roles);
    const mappings = await db
      .select({
        roleId: rolePermissions.roleId,
        code: permissions.code,
        description: permissions.description,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id));

    const data = allRoles.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      permissions: mappings
        .filter((m) => m.roleId === r.id)
        .map((m) => ({ code: m.code, description: m.description })),
    }));

    return ok(c, data, 200, undefined, "no-store");
  });

  router.get("/", requirePermission("users:read"), async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        version: users.version,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
        roleSlug: roles.slug,
        roleName: roles.name,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(isNull(users.deletedAt))
      .orderBy(desc(users.createdAt));

    return ok(
      c,
      rows.map((row) => ({
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.roleSlug,
        roleName: row.roleName,
        isActive: row.isActive === 1,
        lastLoginAt: row.lastLoginAt,
        version: row.version,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      200,
      undefined,
      "no-store",
    );
  });

  router.post("/", requirePermission("users:write"), async (c) => {
    const input = createUserSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const normalizedEmail = input.email.toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      throw new ConflictError("A staff user with this email already exists.");
    }

    const roleRows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.slug, input.roleSlug))
      .limit(1);
    const role = roleRows[0];
    if (!role) {
      throw new NotFoundError("Specified role does not exist.");
    }

    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    await db.insert(users).values({
      id,
      email: normalizedEmail,
      name: input.name,
      roleId: role.id,
      isActive: input.isActive ? 1 : 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit(c, db, {
      action: "user.create",
      resourceType: "user",
      resourceId: id,
      changes: {
        email: normalizedEmail,
        role: input.roleSlug,
        isActive: input.isActive,
      },
    });

    return ok(
      c,
      {
        id,
        email: normalizedEmail,
        name: input.name,
        role: input.roleSlug,
        isActive: input.isActive,
        version: 1,
      },
      201,
      undefined,
      "no-store",
    );
  });

  router.patch("/:id", requirePermission("users:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const input = updateUserSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Staff user not found.");
    if (existing.version !== input.version) {
      throw new ConflictError("User record was modified by another session.");
    }

    let roleId = existing.roleId;
    if (input.roleSlug) {
      const roleRows = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.slug, input.roleSlug))
        .limit(1);
      if (!roleRows[0]) throw new NotFoundError("Role not found.");
      roleId = roleRows[0].id;
    }

    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(users)
      .set({
        name: input.name ?? existing.name,
        roleId,
        isActive:
          input.isActive === undefined
            ? existing.isActive
            : input.isActive
              ? 1
              : 0,
        version: existing.version + 1,
        updatedAt: now,
      })
      .where(and(eq(users.id, id), eq(users.version, input.version)))
      .returning({ id: users.id, version: users.version });

    if (!updated[0]) {
      throw new ConflictError("Concurrent user update detected.");
    }

    await recordAudit(c, db, {
      action: "user.update",
      resourceType: "user",
      resourceId: id,
      changes: {
        roleSlug: input.roleSlug,
        isActive: input.isActive,
      },
    });

    return ok(
      c,
      { id, version: updated[0].version },
      200,
      undefined,
      "no-store",
    );
  });

  router.delete("/:id", requirePermission("users:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const staff = c.get("staff");
    if (staff?.id === id) {
      throw new ForbiddenError("You cannot delete your own account.");
    }

    const db = createDb(c.env.DB);
    const now = Math.floor(Date.now() / 1000);
    const deleted = await db
      .update(users)
      .set({ deletedAt: now, isActive: 0, updatedAt: now })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (!deleted[0]) throw new NotFoundError("Staff user not found.");

    await recordAudit(c, db, {
      action: "user.delete",
      resourceType: "user",
      resourceId: id,
    });

    return ok(c, { deleted: true }, 200, undefined, "no-store");
  });

  return router;
}
