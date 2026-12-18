import { paginationQuerySchema } from "../../utils/pagination";
import { z } from "../../validators/zod";

export const auditQuerySchema = paginationQuerySchema.extend({
  resourceType: z.string().trim().max(60).optional(),
  action: z.string().trim().max(60).optional(),
  actorEmail: z.string().trim().max(254).optional(),
  result: z.enum(["success", "failure", "denied"]).optional(),
});

export type AuditQueryInput = z.infer<typeof auditQuerySchema>;
