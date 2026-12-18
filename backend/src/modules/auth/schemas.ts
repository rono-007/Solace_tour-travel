import { z } from "../../validators/zod";

export const devTokenRequestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    secret: z.string().min(16).max(256),
  })
  .strict();
