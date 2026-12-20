import type { Context } from "hono";
import { createDb } from "../../database/client";
import type { AppEnv, AuthStaff } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import {
  assertCanManageTargetUser,
  assertNotSelfPrivilegedMutation,
  isSuperAdminRole,
} from "../auth/policy";
import { revokeUserSessionsBefore } from "../auth/repository";
import { recordAudit } from "../audit/service";
import { hashPassword } from "../../utils/crypto";
import {
  atomicSoftDeleteUser,
  atomicUpdateUser,
  findRoleBySlug,
  findUserByEmailAnyStatus,
  findUserWithRoleById,
  insertUser,
} from "./repository";
import type { CreateUserInput, UpdateUserInput } from "./schemas";

export async function createStaffUserService(
  c: Context<AppEnv>,
  actor: AuthStaff,
  input: CreateUserInput,
) {
  assertCanManageTargetUser(actor, "viewer", input.roleSlug);

  const db = createDb(c.env.DB);
  const normalizedEmail = input.email.toLowerCase();
  const existing = await findUserByEmailAnyStatus(db, normalizedEmail);
  if (existing) {
    throw new ConflictError("A staff user with this email already exists.");
  }

  const role = await findRoleBySlug(db, input.roleSlug);
  if (!role) {
    throw new NotFoundError("Specified role does not exist.");
  }

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  await insertUser(db, {
    id,
    email: normalizedEmail,
    name: input.name,
    roleId: role.id,
    isActive: input.isActive ? 1 : 0,
    passwordHash,
    passwordUpdatedAt: passwordHash ? now : null,
    now,
  });

  await recordAudit(c, db, {
    action: "user.create",
    resourceType: "user",
    resourceId: id,
    changes: {
      role: input.roleSlug,
      isActive: input.isActive,
    },
  });

  return {
    id,
    email: normalizedEmail,
    name: input.name,
    role: input.roleSlug,
    isActive: input.isActive,
    version: 1,
  };
}

export async function updateStaffUserService(
  c: Context<AppEnv>,
  actor: AuthStaff,
  targetId: string,
  input: UpdateUserInput,
) {
  assertNotSelfPrivilegedMutation(actor.id, targetId, {
    roleSlug: input.roleSlug,
    isActive: input.isActive,
  });

  const db = createDb(c.env.DB);
  const existing = await findUserWithRoleById(db, targetId);
  if (!existing) throw new NotFoundError("Staff user not found.");

  assertCanManageTargetUser(actor, existing.roleSlug, input.roleSlug);

  if (existing.version !== input.version) {
    throw new ConflictError("User record was modified by another session.");
  }

  let nextRoleId = existing.roleId;
  let nextRoleSlug = existing.roleSlug;
  if (input.roleSlug) {
    const role = await findRoleBySlug(db, input.roleSlug);
    if (!role) throw new NotFoundError("Role not found.");
    nextRoleId = role.id;
    nextRoleSlug = role.slug;
  }

  const nextIsActive =
    input.isActive === undefined
      ? existing.isActive
      : input.isActive
        ? 1
        : 0;

  const isRemovingSuperAdmin =
    isSuperAdminRole(existing.roleSlug) &&
    existing.isActive === 1 &&
    (!isSuperAdminRole(nextRoleSlug) || nextIsActive === 0);

  const now = Math.floor(Date.now() / 1000);
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  const shouldRevokeSessions =
    nextIsActive === 0 || nextRoleId !== existing.roleId || Boolean(passwordHash);
  const nextTokenValidAfter = shouldRevokeSessions
    ? Math.max(existing.tokenValidAfter, now + 1)
    : existing.tokenValidAfter;

  const updated = await atomicUpdateUser(c.env.DB, {
    id: targetId,
    name: input.name ?? existing.name,
    roleId: nextRoleId,
    isActive: nextIsActive,
    tokenValidAfter: nextTokenValidAfter,
    passwordHash,
    passwordUpdatedAt: passwordHash ? now : undefined,
    expectedVersion: input.version,
    now,
    protectLastSuperAdmin: isRemovingSuperAdmin,
  });

  if (!updated) {
    const latest = await findUserWithRoleById(db, targetId);
    if (!latest) throw new NotFoundError("Staff user not found.");
    if (latest.version !== input.version) {
      throw new ConflictError("Concurrent user update detected.");
    }
    throw new ConflictError(
      "Cannot deactivate or demote the last active Super Admin.",
    );
  }

  await recordAudit(c, db, {
    action: "user.update",
    resourceType: "user",
    resourceId: targetId,
    changes: {
      roleSlug: nextRoleSlug,
      isActive: nextIsActive === 1,
      sessionsRevoked: shouldRevokeSessions,
    },
  });

  return {
    id: updated.id,
    version: updated.version,
    role: nextRoleSlug,
    isActive: nextIsActive === 1,
  };
}

export async function revokeTargetUserSessionsService(
  c: Context<AppEnv>,
  actor: AuthStaff,
  targetId: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findUserWithRoleById(db, targetId);
  if (!existing) throw new NotFoundError("Staff user not found.");

  assertCanManageTargetUser(actor, existing.roleSlug);

  const cutoff = Math.floor(Date.now() / 1000) + 1;
  await revokeUserSessionsBefore(db, targetId, cutoff);

  await recordAudit(c, db, {
    action: "user.sessions_revoked",
    resourceType: "user",
    resourceId: targetId,
  });

  return { userId: targetId, revokedBefore: cutoff };
}

export async function deleteStaffUserService(
  c: Context<AppEnv>,
  actor: AuthStaff,
  targetId: string,
) {
  assertNotSelfPrivilegedMutation(actor.id, targetId, { deleting: true });

  const db = createDb(c.env.DB);
  const existing = await findUserWithRoleById(db, targetId);
  if (!existing) throw new NotFoundError("Staff user not found.");

  assertCanManageTargetUser(actor, existing.roleSlug);

  const protectLastSuperAdmin =
    isSuperAdminRole(existing.roleSlug) && existing.isActive === 1;
  const now = Math.floor(Date.now() / 1000);
  const deleted = await atomicSoftDeleteUser(c.env.DB, {
    id: targetId,
    now,
    protectLastSuperAdmin,
  });

  if (!deleted) {
    const latest = await findUserWithRoleById(db, targetId);
    if (!latest) throw new NotFoundError("Staff user not found.");
    throw new ConflictError("Cannot delete the last active Super Admin.");
  }

  await recordAudit(c, db, {
    action: "user.delete",
    resourceType: "user",
    resourceId: targetId,
  });

  return { deleted: true };
}
