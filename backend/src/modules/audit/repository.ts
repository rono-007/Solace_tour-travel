import { and, desc, eq, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { auditLogs } from "../../database/schema";

export type AuditResult = "success" | "failure" | "denied";

export interface InsertAuditLogInput {
  id: string;
  actorId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  result: AuditResult;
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
    result?: AuditResult;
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
  if (filters.result) {
    conditions.push(eq(auditLogs.result, filters.result));
  }

  const whereClause = conditions.length ? and(...conditions) : undefined;
  return db
    .select()
    .from(auditLogs)
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(filters.limit)
    .offset(filters.offset);
}
