import { z } from "./zod";
import { SLUG_REGEX, UUID_REGEX } from "../utils/slug";

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(SLUG_REGEX, "Slug must contain lowercase letters, numbers, and hyphens.");

export const uuidSchema = z
  .string()
  .trim()
  .regex(UUID_REGEX, "Invalid UUID format.");

export const publishStatusSchema = z.enum(["draft", "published", "archived"]);
export const themeKeySchema = z.enum([
  "solace",
  "alpine",
  "lagoon",
  "terracotta",
  "heritage",
]);
export const classificationSchema = z.enum(["domestic", "international"]);
export const tourFormatSchema = z.enum(["private", "shared"]);

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format.")
  .refine((value) => {
    const ms = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
  }, "Invalid calendar date.");
