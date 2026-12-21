import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { staffSessions, users } from "../../database/schema";

export async function findActiveStaffLoginCandidate(
  db: AppDatabase,
  email: string,
) {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      isActive: users.isActive,
      passwordHash: users.passwordHash,
      passwordUpdatedAt: users.passwordUpdatedAt,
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
      ...(revokeBefore !== undefined
        ? {
            tokenValidAfter: sql`MAX(token_valid_after, ${revokeBefore})`,
            version: sql`version + 1`,
          }
        : {}),
      updatedAt: now,
    })
    .where(eq(users.id, userId));
}

export async function revokeUserSessionsBefore(
  db: AppDatabase,
  userId: string,
  cutoffTimestamp: number,
) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({
      tokenValidAfter: sql`MAX(token_valid_after, ${cutoffTimestamp})`,
      version: sql`version + 1`,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  await db
    .update(staffSessions)
    .set({ revokedAt: now })
    .where(and(eq(staffSessions.userId, userId), isNull(staffSessions.revokedAt)));
}

export async function createStaffSession(
  db: AppDatabase,
  input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: number;
    ipHash?: string | null;
    userAgent?: string | null;
  },
) {
  const now = Math.floor(Date.now() / 1000);
  await db.insert(staffSessions).values({
    id: input.id,
    userId: input.userId,
    tokenHash: input.tokenHash,
    createdAt: now,
    expiresAt: input.expiresAt,
    ipHash: input.ipHash ?? null,
    userAgent: input.userAgent ? input.userAgent.slice(0, 240) : null,
  });
}

export async function findActiveStaffSessionByTokenHash(
  db: AppDatabase,
  tokenHash: string,
) {
  const now = Math.floor(Date.now() / 1000);
  const rows = await db
    .select({
      sessionId: staffSessions.id,
      userId: staffSessions.userId,
      createdAt: staffSessions.createdAt,
      expiresAt: staffSessions.expiresAt,
      email: users.email,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      tokenValidAfter: users.tokenValidAfter,
    })
    .from(staffSessions)
    .innerJoin(users, eq(staffSessions.userId, users.id))
    .where(
      and(
        eq(staffSessions.tokenHash, tokenHash),
        isNull(staffSessions.revokedAt),
        gt(staffSessions.expiresAt, now),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function revokeSessionByTokenHash(
  db: AppDatabase,
  tokenHash: string,
) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(staffSessions)
    .set({ revokedAt: now })
    .where(and(eq(staffSessions.tokenHash, tokenHash), isNull(staffSessions.revokedAt)));
}

export async function updateUserPasswordHash(
  db: AppDatabase,
  userId: string,
  passwordHash: string,
) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({
      passwordHash,
      passwordUpdatedAt: now,
      tokenValidAfter: now,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  await db
    .update(staffSessions)
    .set({ revokedAt: now })
    .where(and(eq(staffSessions.userId, userId), isNull(staffSessions.revokedAt)));
}
