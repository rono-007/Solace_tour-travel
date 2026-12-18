import { and, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { users } from "../../database/schema";

export async function findActiveStaffLoginCandidate(
  db: AppDatabase,
  email: string,
) {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      isActive: users.isActive,
    })
    .from(users)
    .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function markLastLoginAndRevokePrior(
  db: AppDatabase,
  userId: string,
  now: number,
  revokeBefore?: number,
) {
  await db
    .update(users)
    .set({
      lastLoginAt: now,
      ...(revokeBefore !== undefined ? { tokenValidAfter: revokeBefore } : {}),
      updatedAt: now,
    })
    .where(eq(users.id, userId));
}

export async function revokeUserSessionsBefore(
  db: AppDatabase,
  userId: string,
  cutoffTimestamp: number,
) {
  await db
    .update(users)
    .set({
      tokenValidAfter: cutoffTimestamp,
      updatedAt: Math.floor(Date.now() / 1000),
    })
    .where(eq(users.id, userId));
}
