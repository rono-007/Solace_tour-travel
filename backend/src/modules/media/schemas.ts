import { publishStatusSchema } from "../../validators/common";
import { paginationQuerySchema } from "../../utils/pagination";
import { z } from "../../validators/zod";

export const listMediaQuerySchema = paginationQuerySchema.extend({
  status: publishStatusSchema.optional(),
});

export const uploadMediaMetaSchema = z
  .object({
    folder: z.enum(["tours", "destinations", "promotions"]).default("tours"),
    kind: z.enum(["cover", "gallery", "banner"]).default("cover"),
    alt: z.string().trim().max(240).default(""),
    focalX: z.coerce.number().min(0).max(1).default(0.5),
    focalY: z.coerce.number().min(0).max(1).default(0.5),
    status: publishStatusSchema.default("draft"),
  })
  .strict();

export const replaceMediaMetaSchema = z
  .object({
    version: z.coerce.number().int().min(1),
    folder: z.enum(["tours", "destinations", "promotions"]).optional(),
    kind: z.enum(["cover", "gallery", "banner"]).optional(),
    alt: z.string().trim().max(240).optional(),
    focalX: z.coerce.number().min(0).max(1).optional(),
    focalY: z.coerce.number().min(0).max(1).optional(),
    status: publishStatusSchema.optional(),
  })
  .strict();

export type UploadMediaMeta = z.infer<typeof uploadMediaMetaSchema>;
export type ReplaceMediaMeta = z.infer<typeof replaceMediaMetaSchema>;
