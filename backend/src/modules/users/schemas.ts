import { ASSIGNABLE_ROLE_SLUGS } from "../auth/policy";
import { z } from "../../validators/zod";

export const createUserSchema = z
  .object({
    email: z.string().trim().email().max(254),
    name: z.string().trim().min(2).max(120),
    roleSlug: z.enum(ASSIGNABLE_ROLE_SLUGS),
    isActive: z.boolean().default(true),
    password: z.string().min(12).max(256).optional(),
  })
  .strict();

export const updateUserSchema = z
  .object({
    version: z.number().int().min(1),
    name: z.string().trim().min(2).max(120).optional(),
    roleSlug: z.enum(ASSIGNABLE_ROLE_SLUGS).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(12).max(256).optional(),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
