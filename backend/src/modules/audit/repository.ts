import { and, desc, eq, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { auditLogs } from "../../database/schema";

export interface InsertAuditLogInput {
  id: string;
  actorId: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  changesJson: string;
  requestId: string;
  ipHash: string;
}

export async function insertAuditLog(
  db: AppDatabase,
  input: InsertAuditLogInput,
) {
  await db.insert(auditLogs).values(input);
}

export async function listAuditLogs(
  db: AppDatabase,
  filters: {
    resourceType?: string;
    action?: string;
    actorEmail?: string;
    limit: number;
    offset: number;
  },
) {
  const conditions: SQL[] = [];
  if (filters.resourceType) {
    conditions.push(eq(auditLogs.resourceType, filters.resourceType));
  }
  if (filters.action) {
    conditions.push(eq(auditLogs.action, filters.action));
  }
  if (filters.actorEmail) {
    conditions.push(eq(auditLogs.actorEmail, filters.actorEmail.toLowerCase()));
  }

  const whereClause = conditions.length ? and(...conditions) : undefined;
  const rows = await db
    .select()
    .from(auditLogs)
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(filters.limit)
    .offset(filters.offset);

  return rows;
}
