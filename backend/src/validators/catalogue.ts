import { z } from "./zod";
import { cmsSeoSchema } from "../modules/cms/schemas";
import {
  classificationSchema,
  publishStatusSchema,
  slugSchema,
  themeKeySchema,
  tourFormatSchema,
  uuidSchema,
} from "./common";

export const itineraryDaySchema = z
  .object({
    day: z.number().int().min(1).max(60),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(1500),
  })
  .strict();

export const travellerRulesSchema = z
  .object({
    adultsMin: z.number().int().min(1).max(50).default(1),
    childrenAllowed: z.boolean().default(true),
    infantsAllowed: z.boolean().default(true),
    countChildrenTowardOccupancy: z.boolean().default(true),
    countInfantsTowardOccupancy: z.boolean().default(false),
    childMaxAge: z.number().int().min(1).max(17).optional(),
    infantMaxAge: z.number().int().min(0).max(5).optional(),
  })
  .strict()
  .superRefine((rules, ctx) => {
    if (
      rules.childMaxAge !== undefined &&
      rules.infantMaxAge !== undefined &&
      rules.childMaxAge <= rules.infantMaxAge
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["childMaxAge"],
        message: "childMaxAge must be greater than infantMaxAge.",
      });
    }
  });

export const galleryItemSchema = z
  .object({
    mediaId: uuidSchema,
    alt: z.string().trim().max(240).default(""),
    focalX: z.number().min(0).max(1).default(0.5),
    focalY: z.number().min(0).max(1).default(0.5),
  })
  .strict();

const tourPackageBaseObject = z.object({
  slug: slugSchema,
  title: z.string().trim().min(2).max(160),
  destinationId: uuidSchema,
  classification: classificationSchema,
  format: tourFormatSchema.default("private"),
  categoryIds: z.array(uuidSchema).min(1).max(10),
  summary: z.string().trim().min(1).max(320),
  description: z.string().trim().min(1).max(5000),
  days: z.number().int().min(1).max(60),
  nights: z.number().int().min(0).max(60),
  minTravellers: z.number().int().min(1).max(50).default(1),
  maxTravellers: z.number().int().min(1).max(100).default(50),
  minDepartureTravellers: z.number().int().min(1).max(100).default(1),
  travellerRules: travellerRulesSchema.default({
    adultsMin: 1,
    childrenAllowed: true,
    infantsAllowed: true,
    countChildrenTowardOccupancy: true,
    countInfantsTowardOccupancy: false,
  }),
  itinerary: z.array(itineraryDaySchema).max(60).default([]),
  inclusions: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
  exclusions: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
  coverImageId: uuidSchema.nullable().optional(),
  gallery: z.array(galleryItemSchema).max(20).default([]),
  additionalInfo: z
    .record(
      z.string().max(80),
      z.union([z.string().max(500), z.number(), z.boolean()]),
    )
    .default({}),
  themeKey: themeKeySchema.default("solace"),
  seo: cmsSeoSchema.optional(),
  isSample: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  status: publishStatusSchema.default("draft"),
});

export const tourPackageWriteSchema = tourPackageBaseObject
  .strict()
  .superRefine((data, ctx) => {
    if (data.nights > data.days) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["nights"],
        message: "Nights cannot exceed days.",
      });
    }
    if (data.minTravellers > data.maxTravellers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minTravellers"],
        message: "Minimum travellers cannot exceed maximum travellers.",
      });
    }
    if (data.travellerRules.adultsMin > data.maxTravellers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["travellerRules", "adultsMin"],
        message: "Minimum adults cannot exceed maxTravellers per enquiry.",
      });
    }
    // Note: minDepartureTravellers (e.g., 20 for a group departure) is intentionally
    // independent from per-enquiry minTravellers/maxTravellers (e.g., 1..10 per booking).
    if (data.minDepartureTravellers < 1 || data.minDepartureTravellers > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minDepartureTravellers"],
        message: "Minimum departure travellers must be between 1 and 100.",
      });
    }
    if (data.itinerary.length > data.days) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["itinerary"],
        message: "Itinerary entries cannot exceed total days.",
      });
    }
    for (let i = 0; i < data.itinerary.length; i += 1) {
      if (data.itinerary[i]?.day !== i + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["itinerary", i, "day"],
          message: `Itinerary days must be strictly consecutive starting at Day 1 (expected Day ${i + 1}).`,
        });
        break;
      }
    }
    if (data.status === "published") {
      if (data.itinerary.length !== data.days) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["itinerary"],
          message:
            "Published packages must have an itinerary entry for every day of the trip.",
        });
      }
      if (data.inclusions.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["inclusions"],
          message: "Published packages must specify at least one inclusion.",
        });
      }
    }
  });

export const tourPackageUpdateSchema = z
  .object({
    version: z.number().int().min(1),
    slug: slugSchema.optional(),
    title: z.string().trim().min(2).max(160).optional(),
    destinationId: uuidSchema.optional(),
    classification: classificationSchema.optional(),
    format: tourFormatSchema.optional(),
    categoryIds: z.array(uuidSchema).min(1).max(10).optional(),
    summary: z.string().trim().min(1).max(320).optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    days: z.number().int().min(1).max(60).optional(),
    nights: z.number().int().min(0).max(60).optional(),
    minTravellers: z.number().int().min(1).max(50).optional(),
    maxTravellers: z.number().int().min(1).max(100).optional(),
    minDepartureTravellers: z.number().int().min(1).max(100).optional(),
    travellerRules: travellerRulesSchema.optional(),
    itinerary: z.array(itineraryDaySchema).max(60).optional(),
    inclusions: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
    exclusions: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
    coverImageId: uuidSchema.nullable().optional(),
    gallery: z.array(galleryItemSchema).max(20).optional(),
    additionalInfo: z
      .record(
        z.string().max(80),
        z.union([z.string().max(500), z.number(), z.boolean()]),
      )
      .optional(),
    themeKey: themeKeySchema.optional(),
    seo: cmsSeoSchema.optional(),
    isSample: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    status: publishStatusSchema.optional(),
    saveAsDraft: z.boolean().optional(),
    revisionSummary: z.string().trim().max(240).optional(),
  })
  .strict();

export type TourPackageWriteInput = z.infer<typeof tourPackageWriteSchema>;
export type TourPackageUpdateInput = z.infer<typeof tourPackageUpdateSchema>;
