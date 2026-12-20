import { z } from "../../validators/zod";

export const devTokenRequestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    secret: z.string().min(16).max(256),
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(256),
  })
  .strict();

export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z
      .string()
      .min(12, "New password must be at least 12 characters.")
      .max(256),
  })
  .strict();
