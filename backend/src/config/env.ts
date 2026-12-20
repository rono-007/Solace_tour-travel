import { z } from "../validators/zod";
import type { AppBindings, EnvironmentName } from "../types/env";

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

const optionalPrefix = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^[a-z0-9][a-z0-9-]{0,31}$/.test(val),
    "MEDIA_KEY_PREFIX must be 1-32 lowercase alphanumeric/hyphen characters.",
  );

export const runtimeEnvSchema = z.object({
  ENVIRONMENT: z
    .enum(["development", "staging", "production"])
    .default("development"),
  MEDIA_KEY_PREFIX: optionalPrefix,
  AWS_ENDPOINT_URL_S3: optionalHttpsUrl,
  AWS_ACCESS_KEY_ID: z.string().trim().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().trim().optional(),
  AWS_REGION: z.string().trim().default("ap-southeast-1"),
  S3_BUCKET: z.string().trim().default("uploads"),
  WHATSAPP_NUMBER: optionalWhatsapp,
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
  EMAIL_TO: z.string().trim().optional(),
  ALLOWED_ORIGINS: z.string().trim().optional(),
  SITE_URL: z.string().trim().optional(),
  MEDIA_ORIGIN: optionalHttpsUrl,
  CF_ACCESS_TEAM_DOMAIN: z.string().trim().optional(),
  CF_ACCESS_AUD: z.string().trim().optional(),
  ADMIN_JWT_SECRET: z.string().trim().optional(),
  ADMIN_AUTH_ENABLED: z.enum(["true", "false"]).optional(),
  TURNSTILE_SECRET_KEY: z.string().trim().optional(),
  TURNSTILE_SITE_KEY: z.string().trim().optional(),
  TURNSTILE_ALLOWED_HOSTNAMES: z.string().trim().optional(),
  TURNSTILE_REQUIRED: z.enum(["true", "false"]).optional(),
});

export type ValidatedEnv = z.infer<typeof runtimeEnvSchema>;

export class SecurityConfigurationError extends Error {
  status = 503 as const;
}

export class StorageConfigurationError extends Error {
  status = 503 as const;
}

export function validateEnv(bindings: AppBindings): ValidatedEnv {
  const parsed = runtimeEnvSchema.safeParse({
    ENVIRONMENT: bindings.ENVIRONMENT || "development",
    MEDIA_KEY_PREFIX: bindings.MEDIA_KEY_PREFIX || undefined,
    AWS_ENDPOINT_URL_S3: bindings.AWS_ENDPOINT_URL_S3 || undefined,
    AWS_ACCESS_KEY_ID: bindings.AWS_ACCESS_KEY_ID || undefined,
    AWS_SECRET_ACCESS_KEY: bindings.AWS_SECRET_ACCESS_KEY || undefined,
    AWS_REGION: bindings.AWS_REGION || "ap-southeast-1",
    S3_BUCKET: bindings.S3_BUCKET || "uploads",
    WHATSAPP_NUMBER: bindings.WHATSAPP_NUMBER || undefined,
    RESEND_API_KEY: bindings.RESEND_API_KEY || undefined,
    EMAIL_FROM: bindings.EMAIL_FROM || undefined,
    EMAIL_TO: bindings.EMAIL_TO || undefined,
    ALLOWED_ORIGINS: bindings.ALLOWED_ORIGINS ?? undefined,
    SITE_URL: bindings.SITE_URL || undefined,
    MEDIA_ORIGIN: bindings.MEDIA_ORIGIN || undefined,
    CF_ACCESS_TEAM_DOMAIN: bindings.CF_ACCESS_TEAM_DOMAIN || undefined,
    CF_ACCESS_AUD: bindings.CF_ACCESS_AUD || undefined,
    ADMIN_JWT_SECRET: bindings.ADMIN_JWT_SECRET || undefined,
    ADMIN_AUTH_ENABLED: bindings.ADMIN_AUTH_ENABLED || undefined,
    TURNSTILE_SECRET_KEY: bindings.TURNSTILE_SECRET_KEY || undefined,
    TURNSTILE_SITE_KEY: bindings.TURNSTILE_SITE_KEY || undefined,
    TURNSTILE_ALLOWED_HOSTNAMES:
      bindings.TURNSTILE_ALLOWED_HOSTNAMES || undefined,
    TURNSTILE_REQUIRED: bindings.TURNSTILE_REQUIRED || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new SecurityConfigurationError(
      `Invalid backend environment configuration: ${issues}`,
    );
  }

  return parsed.data;
}

export function getEnvironmentName(bindings: AppBindings): EnvironmentName {
  const env = validateEnv(bindings);
  return env.ENVIRONMENT;
}

export function isNonDevEnvironment(bindings: AppBindings): boolean {
  return getEnvironmentName(bindings) !== "development";
}

export function isAdminAuthEnabled(bindings: AppBindings): boolean {
  return validateEnv(bindings).ADMIN_AUTH_ENABLED !== "false";
}

export function getMediaKeyPrefix(bindings: AppBindings): string {
  const env = validateEnv(bindings);
  if (env.MEDIA_KEY_PREFIX) return env.MEDIA_KEY_PREFIX;
  if (env.ENVIRONMENT === "production") return "prod";
  if (env.ENVIRONMENT === "staging") return "staging";
  return "dev";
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
  const env = validateEnv(bindings);
  const isRestricted = env.ENVIRONMENT !== "development";

  // In development only, default cleanly to localhost origins when unset.
  // Staging & production fail closed if ALLOWED_ORIGINS is omitted/empty.
  const raw =
    env.ALLOWED_ORIGINS !== undefined
      ? env.ALLOWED_ORIGINS
      : isRestricted
        ? ""
        : "http://localhost:3000,http://127.0.0.1:3000";

  const set = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/$/, "");
    if (!trimmed) continue;
    if (isRestricted) {
      if (trimmed === "*" || /\.example\b/i.test(trimmed)) continue;
      if (!trimmed.startsWith("https://")) continue;
    }
    set.add(trimmed);
  }
  return set;
}

export function requireAccessConfig(bindings: AppBindings): {
  teamDomain: string;
  aud: string;
} {
  const env = validateEnv(bindings);
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const aud = env.CF_ACCESS_AUD;
  if (!teamDomain || !aud) {
    throw new SecurityConfigurationError(
      "Cloudflare Zero Trust Access configuration is missing.",
    );
  }
  return { teamDomain, aud };
}

export function parseAllowedTurnstileHostnames(
  bindings: AppBindings,
): Set<string> {
  const env = validateEnv(bindings);
  const hosts = new Set<string>();
  if (env.TURNSTILE_ALLOWED_HOSTNAMES) {
    for (const part of env.TURNSTILE_ALLOWED_HOSTNAMES.split(",")) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) hosts.add(cleaned);
    }
  }
  if (env.SITE_URL) {
    try {
      hosts.add(new URL(env.SITE_URL).hostname.toLowerCase());
    } catch {
      /* ignore invalid SITE_URL */
    }
  }
  return hosts;
}
