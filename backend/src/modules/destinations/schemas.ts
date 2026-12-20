import { paginationQuerySchema } from "../../utils/pagination";
import {
  classificationSchema,
  publishStatusSchema,
  slugSchema,
  uuidSchema,
} from "../../validators/common";
import { z } from "../../validators/zod";
import { cmsSeoSchema } from "../cms/schemas";

export const destinationWriteSchema = z
  .object({
    slug: slugSchema,
    name: z.string().trim().min(2).max(120),
    country: z.string().trim().max(120).default(""),
    region: z.string().trim().max(120).default(""),
    classification: classificationSchema.default("international"),
    summary: z.string().trim().min(1).max(320),
    description: z.string().trim().min(1).max(4000),
    coverImageId: uuidSchema.nullable().optional(),
    seo: cmsSeoSchema.optional(),
    status: publishStatusSchema.default("draft"),
  })
  .strict();

export const destinationUpdateSchema = destinationWriteSchema
  .partial()
  .extend({
    version: z.number().int().min(1),
  })
  .strict();

export const destinationRestoreSchema = z
  .object({
    version: z.number().int().min(1).optional(),
  })
  .strict();

export const categoryWriteSchema = z
  .object({
    slug: slugSchema,
    label: z.string().trim().min(2).max(120),
    caption: z.string().trim().max(240).default(""),
    icon: slugSchema.default("compass"),
    sortOrder: z.number().int().min(0).max(1000).default(0),
    seo: cmsSeoSchema.optional(),
    status: publishStatusSchema.default("published"),
  })
  .strict();

export const categoryUpdateSchema = categoryWriteSchema
  .partial()
  .extend({
    version: z.number().int().min(1),
  })
  .strict();

export const destinationListQuerySchema = paginationQuerySchema.extend({
  includeDeleted: z.coerce.boolean().optional().default(false),
});

export type DestinationWriteInput = z.infer<typeof destinationWriteSchema>;
export type DestinationUpdateInput = z.infer<typeof destinationUpdateSchema>;
export type CategoryWriteInput = z.infer<typeof categoryWriteSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
