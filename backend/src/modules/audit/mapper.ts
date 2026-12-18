import type { auditLogs } from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";
import type { AuditLogDto } from "./types";

type AuditLogRow = typeof auditLogs.$inferSelect;

export function mapAuditLogRow(row: AuditLogRow): AuditLogDto {
  return {
    id: row.id,
    actorId: row.actorId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    result: row.result,
    changes: parseJsonSafe<Record<string, unknown>>(row.changesJson, {}),
    requestId: row.requestId,
    createdAt: row.createdAt,
  };
}
