import { z } from "zod";
import type { AppBindings } from "../types/env";

const optionalHttpsUrl = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || val.startsWith("https://"),
    "Must be an HTTPS URL.",
  );

const optionalWhatsapp = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^[1-9]\d{6,14}$/.test(val),
    "WHATSAPP_NUMBER must contain 7–15 international digits with no + prefix.",
  );

export const runtimeEnvSchema = z.object({
  ENVIRONMENT: z
    .enum(["development", "staging", "production"])
    .default("development"),
  AWS_ENDPOINT_URL_S3: optionalHttpsUrl,
  AWS_ACCESS_KEY_ID: z.string().trim().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().trim().optional(),
  AWS_REGION: z.string().trim().default("ap-southeast-1"),
  S3_BUCKET: z.string().trim().default("uploads"),
  WHATSAPP_NUMBER: optionalWhatsapp,
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
  EMAIL_TO: z.string().trim().optional(),
  ALLOWED_ORIGINS: z
    .string()
    .trim()
    .default("http://localhost:3000,http://127.0.0.1:3000"),
  SITE_URL: z.string().trim().optional(),
  MEDIA_ORIGIN: optionalHttpsUrl,
  CF_ACCESS_TEAM_DOMAIN: z.string().trim().optional(),
  CF_ACCESS_AUD: z.string().trim().optional(),
  ADMIN_JWT_SECRET: z.string().trim().optional(),
  TURNSTILE_SECRET_KEY: z.string().trim().optional(),
});

export type ValidatedEnv = z.infer<typeof runtimeEnvSchema>;

export function validateEnv(bindings: AppBindings): ValidatedEnv {
  const parsed = runtimeEnvSchema.safeParse({
    ENVIRONMENT: bindings.ENVIRONMENT || "development",
    AWS_ENDPOINT_URL_S3: bindings.AWS_ENDPOINT_URL_S3 || undefined,
    AWS_ACCESS_KEY_ID: bindings.AWS_ACCESS_KEY_ID || undefined,
    AWS_SECRET_ACCESS_KEY: bindings.AWS_SECRET_ACCESS_KEY || undefined,
    AWS_REGION: bindings.AWS_REGION || "ap-southeast-1",
    S3_BUCKET: bindings.S3_BUCKET || "uploads",
    WHATSAPP_NUMBER: bindings.WHATSAPP_NUMBER || undefined,
    RESEND_API_KEY: bindings.RESEND_API_KEY || undefined,
    EMAIL_FROM: bindings.EMAIL_FROM || undefined,
    EMAIL_TO: bindings.EMAIL_TO || undefined,
    ALLOWED_ORIGINS:
      bindings.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000",
    SITE_URL: bindings.SITE_URL || undefined,
    MEDIA_ORIGIN: bindings.MEDIA_ORIGIN || undefined,
    CF_ACCESS_TEAM_DOMAIN: bindings.CF_ACCESS_TEAM_DOMAIN || undefined,
    CF_ACCESS_AUD: bindings.CF_ACCESS_AUD || undefined,
    ADMIN_JWT_SECRET: bindings.ADMIN_JWT_SECRET || undefined,
    TURNSTILE_SECRET_KEY: bindings.TURNSTILE_SECRET_KEY || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid backend environment configuration: ${issues}`);
  }

  return parsed.data;
}

export interface StorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  bucket: string;
}

export function requireStorageConfig(bindings: AppBindings): StorageConfig {
  const env = validateEnv(bindings);
  if (
    !env.AWS_ENDPOINT_URL_S3 ||
    !env.AWS_ACCESS_KEY_ID ||
    !env.AWS_SECRET_ACCESS_KEY ||
    !env.AWS_REGION ||
    !env.S3_BUCKET
  ) {
    throw new StorageConfigurationError(
      "Object storage credentials are not configured.",
    );
  }
  return {
    endpoint: env.AWS_ENDPOINT_URL_S3,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    region: env.AWS_REGION,
    bucket: env.S3_BUCKET,
  };
}

export interface EmailConfig {
  apiKey: string;
  from: string;
  to: string[];
}

export function requireEmailConfig(bindings: AppBindings): EmailConfig | null {
  const env = validateEnv(bindings);
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM || !env.EMAIL_TO) {
    return null;
  }
  const recipients = env.EMAIL_TO.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!recipients.length) return null;
  return {
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
    to: recipients,
  };
}

export function parseAllowedOrigins(bindings: AppBindings): Set<string> {
  const raw =
    bindings.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000";
  const set = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/$/, "");
    if (trimmed) set.add(trimmed);
  }
  return set;
}

export class StorageConfigurationError extends Error {
  status = 503 as const;
}
