import { paginationQuerySchema } from "../../utils/pagination";
import { uuidSchema } from "../../validators/common";
import { z } from "../../validators/zod";

export const adminEnquiryListQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(["new", "assigned", "quoted", "confirmed", "closed", "spam"])
    .optional(),
  service: z.enum(["tour", "flight", "hotel"]).optional(),
});

export const adminUpdateEnquirySchema = z
  .object({
    version: z.number().int().min(1),
    status: z
      .enum(["new", "assigned", "quoted", "confirmed", "closed", "spam"])
      .optional(),
    assignedTo: uuidSchema.nullable().optional(),
  })
  .strict();

export const noteCreateSchema = z
  .object({
    note: z.string().trim().min(1).max(2000),
  })
  .strict();
