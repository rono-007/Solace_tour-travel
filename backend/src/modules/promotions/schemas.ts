import { uuidSchema } from "../../validators/common";
import { z } from "../../validators/zod";

export const promotionQuerySchema = z.object({
  placement: z.enum(["homepage"]).default("homepage"),
});

export const promotionWriteSchema = z
  .object({
    packageId: uuidSchema,
    categoryId: uuidSchema,
    bannerImageId: uuidSchema.nullable().optional(),
    headline: z.string().trim().min(2).max(160),
    message: z.string().trim().min(2).max(400),
    placement: z.enum(["homepage"]).default("homepage"),
    priority: z.number().int().min(0).max(1000).default(0),
    enabled: z.boolean().default(false),
    startsAt: z.number().int().positive(),
    endsAt: z.number().int().positive(),
  })
  .strict()
  .refine((data) => data.endsAt > data.startsAt, {
    path: ["endsAt"],
    message: "endsAt must be after startsAt.",
  });

export const promotionUpdateSchema = z
  .object({
    version: z.number().int().min(1),
    packageId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    headline: z.string().trim().min(2).max(160).optional(),
    message: z.string().trim().min(2).max(400).optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    enabled: z.boolean().optional(),
    startsAt: z.number().int().positive().optional(),
    endsAt: z.number().int().positive().optional(),
    bannerImageId: uuidSchema.nullable().optional(),
  })
  .strict();

export const promotionRestoreSchema = z
  .object({
    version: z.number().int().min(1).optional(),
  })
  .strict();

export type PromotionWriteInput = z.infer<typeof promotionWriteSchema>;
export type PromotionUpdateInput = z.infer<typeof promotionUpdateSchema>;
