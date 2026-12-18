import { slugSchema } from "../../validators/common";
import { z } from "../../validators/zod";

export const eventInputSchema = z
  .object({
    eventType: z.enum([
      "page_view",
      "whatsapp_handoff",
      "offer_shown",
      "search_filter",
    ]),
    path: z
      .string()
      .trim()
      .max(200)
      .refine((v) => !v || (v.startsWith("/") && !v.startsWith("//")), {
        message: "path must be an internal relative path.",
      })
      .default(""),
    categorySlug: slugSchema.optional(),
    destinationSlug: slugSchema.optional(),
    packageSlug: slugSchema.optional(),
    service: z.enum(["tour", "flight", "hotel"]).optional(),
    metadata: z
      .record(
        z.string().trim().min(1).max(40),
        z.union([z.string().max(120), z.number().finite(), z.boolean()]),
      )
      .refine((obj) => Object.keys(obj).length <= 10, {
        message: "metadata accepts at most 10 properties.",
      })
      .optional(),
  })
  .strict();

export const securityWindowQuerySchema = z.object({
  hours: z.coerce.number().int().min(1).max(168).default(24),
});

export type EventInput = z.infer<typeof eventInputSchema>;
