export type AuditResult = "success" | "failure" | "denied";

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  result: string;
  changes: Record<string, unknown>;
  requestId: string;
  createdAt: number;
}
