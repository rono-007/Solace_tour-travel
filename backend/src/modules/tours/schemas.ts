import { paginationQuerySchema } from "../../utils/pagination";
import {
  classificationSchema,
  publishStatusSchema,
  slugSchema,
  tourFormatSchema,
  uuidSchema,
} from "../../validators/common";
import { z } from "../../validators/zod";

export const durationQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(60).optional(),
});

export const publicSearchSchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  type: slugSchema.optional(),
  destination: slugSchema.optional(),
  classification: classificationSchema.optional(),
  format: tourFormatSchema.optional(),
  minDays: z.coerce.number().int().min(1).max(60).optional(),
  maxDays: z.coerce.number().int().min(1).max(60).optional(),
  featured: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
});

export const adminTourListSchema = paginationQuerySchema.extend({
  status: publishStatusSchema.optional(),
  destinationId: uuidSchema.optional(),
  q: z.string().trim().max(120).optional(),
  hasDraft: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  visibility: z.enum(["noindex", "inheritedTitle"]).optional(),
  includeDeleted: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
