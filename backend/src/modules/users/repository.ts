import { and, desc, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  permissions,
  rolePermissions,
  roles,
  users,
} from "../../database/schema";

export async function listRolesWithPermissions(db: AppDatabase) {
  const [allRoles, mappings] = await Promise.all([
    db.select().from(roles),
    db
      .select({
        roleId: rolePermissions.roleId,
        code: permissions.code,
        description: permissions.description,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)),
  ]);

  return allRoles.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    permissions: mappings
      .filter((m) => m.roleId === r.id)
      .map((m) => ({ code: m.code, description: m.description })),
  }));
}

export async function listActiveUsersWithRoles(db: AppDatabase) {
  return db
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
}

export async function findUserWithRoleById(db: AppDatabase, id: string) {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      roleId: users.roleId,
      roleSlug: roles.slug,
      isActive: users.isActive,
      tokenValidAfter: users.tokenValidAfter,
      version: users.version,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findUserByEmailAnyStatus(db: AppDatabase, email: string) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);
  return rows[0] ?? null;
}

export async function findRoleBySlug(db: AppDatabase, slug: string) {
  const rows = await db
    .select({ id: roles.id, slug: roles.slug, name: roles.name })
    .from(roles)
    .where(eq(roles.slug, slug))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertUser(
  db: AppDatabase,
  values: {
    id: string;
    email: string;
    name: string;
    roleId: string;
    isActive: number;
    passwordHash?: string | null;
    passwordUpdatedAt?: number | null;
    now: number;
  },
) {
  await db.insert(users).values({
    id: values.id,
    email: values.email,
    name: values.name,
    roleId: values.roleId,
    isActive: values.isActive,
    passwordHash: values.passwordHash ?? null,
    passwordUpdatedAt: values.passwordUpdatedAt ?? null,
    tokenValidAfter: 0,
    version: 1,
    createdAt: values.now,
    updatedAt: values.now,
  });
}

export async function atomicUpdateUser(
  d1: D1Database,
  params: {
    id: string;
    name: string;
    roleId: string;
    isActive: number;
    tokenValidAfter?: number;
    passwordHash?: string | null;
    passwordUpdatedAt?: number | null;
    expectedVersion: number;
    now: number;
    protectLastSuperAdmin: boolean;
  },
): Promise<{ id: string; version: number } | null> {
  const tokenCutoffClause =
    params.tokenValidAfter !== undefined
      ? ", token_valid_after = MAX(token_valid_after, ?)"
      : "";
  const tokenCutoffBinds =
    params.tokenValidAfter !== undefined ? [params.tokenValidAfter] : [];
  const passwordSetClause =
    params.passwordHash !== undefined
      ? ", password_hash = ?, password_updated_at = ?"
      : "";
  const passwordBinds =
    params.passwordHash !== undefined
      ? [params.passwordHash, params.passwordUpdatedAt ?? params.now]
      : [];

  if (params.protectLastSuperAdmin) {
    return d1
      .prepare(
        `UPDATE users
         SET name = ?, role_id = ?, is_active = ?${tokenCutoffClause}, version = version + 1, updated_at = ?${passwordSetClause}
         WHERE id = ? AND version = ? AND deleted_at IS NULL
           AND (
             SELECT COUNT(*)
             FROM users u
             INNER JOIN roles r ON u.role_id = r.id
             WHERE r.slug = 'super_admin' AND u.is_active = 1 AND u.deleted_at IS NULL AND u.id != ?
           ) >= 1
         RETURNING id, version`,
      )
      .bind(
        params.name,
        params.roleId,
        params.isActive,
        ...tokenCutoffBinds,
        params.now,
        ...passwordBinds,
        params.id,
        params.expectedVersion,
        params.id,
      )
      .first<{ id: string; version: number }>();
  }

  return d1
    .prepare(
      `UPDATE users
       SET name = ?, role_id = ?, is_active = ?${tokenCutoffClause}, version = version + 1, updated_at = ?${passwordSetClause}
       WHERE id = ? AND version = ? AND deleted_at IS NULL
       RETURNING id, version`,
    )
    .bind(
      params.name,
      params.roleId,
      params.isActive,
      ...tokenCutoffBinds,
      params.now,
      ...passwordBinds,
      params.id,
      params.expectedVersion,
    )
    .first<{ id: string; version: number }>();
}

export async function atomicSoftDeleteUser(
  d1: D1Database,
  params: {
    id: string;
    now: number;
    protectLastSuperAdmin: boolean;
  },
): Promise<{ id: string } | null> {
  if (params.protectLastSuperAdmin) {
    return d1
      .prepare(
        `UPDATE users
         SET deleted_at = ?, is_active = 0, token_valid_after = ?, version = version + 1, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL
           AND (
             SELECT COUNT(*)
             FROM users u
             INNER JOIN roles r ON u.role_id = r.id
             WHERE r.slug = 'super_admin' AND u.is_active = 1 AND u.deleted_at IS NULL AND u.id != ?
           ) >= 1
         RETURNING id`,
      )
      .bind(params.now, params.now + 1, params.now, params.id, params.id)
      .first<{ id: string }>();
  }

  return d1
    .prepare(
      `UPDATE users
       SET deleted_at = ?, is_active = 0, token_valid_after = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL
       RETURNING id`,
    )
    .bind(params.now, params.now + 1, params.now, params.id)
    .first<{ id: string }>();
}
