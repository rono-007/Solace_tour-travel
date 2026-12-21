import { z } from "./zod";
import { isoDateSchema, slugSchema } from "./common";

const optionalShortString = (max: number) =>
  z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().max(max).optional(),
  );

const optionalIsoDate = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  isoDateSchema.optional(),
);

const requiredWhatsappSchema = z
  .string()
  .trim()
  .min(7, "A valid WhatsApp number is required.")
  .max(32, "WhatsApp number is too long.")
  .refine(
    (val) => {
      const digits = val.replace(/\D/g, "");
      return /^\+?[0-9\s()-]+$/.test(val) && digits.length >= 7 && digits.length <= 15;
    },
    { message: "Please enter a valid WhatsApp number." },
  );

const requiredEmailSchema = z
  .string()
  .trim()
  .max(254)
  .email("A valid contact email address is required.");

export const tourEnquiryBaseSchema = z
  .object({
    service: z.literal("tour"),
    name: optionalShortString(120),
    type: slugSchema.optional(),
    destination: slugSchema.optional(),
    plan: slugSchema.optional(),
    destinationRequest: optionalShortString(120),
    checkIn: optionalIsoDate,
    checkOut: optionalIsoDate,
    preferredDate: optionalIsoDate,
    travellers: z.number().int().min(1).max(50),
    children: z.number().int().min(0).max(50).optional(),
    infants: z.number().int().min(0).max(20).optional(),
    hotelCategory: z
      .enum(["", "3 Star", "4 Star", "5 Star"])
      .optional()
      .transform((val) => (val === "" ? undefined : val)),
    flightNeeded: z.boolean().optional(),
    flightOrigin: optionalShortString(120),
    notes: optionalShortString(1000),
    contactWhatsapp: requiredWhatsappSchema,
    contactEmail: requiredEmailSchema,
    turnstileToken: optionalShortString(2048),
  })
  .strict();

export const flightEnquiryBaseSchema = z
  .object({
    service: z.literal("flight"),
    name: optionalShortString(120),
    origin: z.string().trim().min(1).max(120),
    destination: z.string().trim().min(1).max(120),
    tripType: z.enum(["round-trip", "one-way"]),
    departureDate: isoDateSchema,
    returnDate: optionalIsoDate,
    passengers: z.number().int().min(1).max(50),
    cabin: z
      .enum(["Economy", "Premium economy", "Business", "First"])
      .optional(),
    notes: optionalShortString(1000),
    contactWhatsapp: requiredWhatsappSchema,
    contactEmail: requiredEmailSchema,
    turnstileToken: optionalShortString(2048),
  })
  .strict();

export const hotelEnquiryBaseSchema = z
  .object({
    service: z.literal("hotel"),
    name: optionalShortString(120),
    destination: z.string().trim().min(1).max(120),
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: z.number().int().min(1).max(50),
    rooms: z.number().int().min(1).max(50),
    preference: optionalShortString(160),
    notes: optionalShortString(1000),
    contactWhatsapp: requiredWhatsappSchema,
    contactEmail: requiredEmailSchema,
    turnstileToken: optionalShortString(2048),
  })
  .strict();

function validateServiceSpecificRules(
  data:
    | z.infer<typeof tourEnquiryBaseSchema>
    | z.infer<typeof flightEnquiryBaseSchema>
    | z.infer<typeof hotelEnquiryBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (data.service === "tour") {
    const hasPlanTuple = Boolean(data.type && data.destination && data.plan);
    if (!hasPlanTuple && !data.destinationRequest) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationRequest"],
        message: "Please choose a tour plan or enter a destination.",
      });
    }
    if (data.checkIn && data.checkOut && data.checkOut <= data.checkIn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["checkOut"],
        message: "Check-out must be after check-in.",
      });
    }
  } else if (data.service === "flight") {
    if (data.tripType === "round-trip") {
      if (!data.returnDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["returnDate"],
          message: "Return date is required for round-trip flights.",
        });
      } else if (data.returnDate < data.departureDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["returnDate"],
          message: "Return date must be on or after departure date.",
        });
      }
    }
  } else if (data.service === "hotel") {
    if (data.checkOut <= data.checkIn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["checkOut"],
        message: "Check-out must be after check-in.",
      });
    }
  }
}

export const enquiryInputBaseUnion = z.discriminatedUnion("service", [
  tourEnquiryBaseSchema,
  flightEnquiryBaseSchema,
  hotelEnquiryBaseSchema,
]);

export const enquiryInputSchema = enquiryInputBaseUnion.superRefine(
  validateServiceSpecificRules,
);

export const emailEnquiryInputSchema = enquiryInputBaseUnion
  .superRefine(validateServiceSpecificRules)
  .superRefine((data, ctx) => {
    if (
      !data.contactEmail ||
      !z.string().email().safeParse(data.contactEmail).success
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["contactEmail"],
        message: "A valid contact email address is required.",
      });
    }
  });

export type EnquiryInput = z.infer<typeof enquiryInputSchema>;
