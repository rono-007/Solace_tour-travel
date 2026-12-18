import { z } from "../../validators/zod";

export const ALLOWED_SETTING_KEYS = new Set([
  "whatsapp_number",
  "agency_name",
  "support_email",
  "default_currency",
  "booking_notice",
]);

export const updateSettingSchema = z
  .object({
    version: z.number().int().min(1).optional(),
    value: z.union([z.string().max(1000), z.number().finite(), z.boolean()]),
    isPublic: z.boolean().default(false),
    description: z.string().trim().max(300).default(""),
  })
  .strict();

export type UpdateSettingInput = z.infer<typeof updateSettingSchema>;
