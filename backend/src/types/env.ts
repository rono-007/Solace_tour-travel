export type EnvironmentName = "development" | "staging" | "production";

export type CanonicalRoleSlug =
  | "super_admin"
  | "admin"
  | "content_editor"
  | "enquiry_manager"
  | "viewer";

export type StaffRoleSlug =
  | CanonicalRoleSlug
  | "editor"
  | "enquiry_agent";

export type AppBindings = {
  DB: D1Database;
  ENVIRONMENT?: string;
  MEDIA_KEY_PREFIX?: string;
  RATE_LIMITER?: DurableObjectNamespace;
  RL_PUBLIC_ENQUIRY?: RateLimit;
  RL_AUTH?: RateLimit;
  RL_ANALYTICS?: RateLimit;
  RL_ADMIN_WRITE?: RateLimit;
  RL_MEDIA_UPLOAD?: RateLimit;
  AWS_ENDPOINT_URL_S3?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_REGION?: string;
  S3_BUCKET?: string;
  DATABASE_URL?: string;
  DATABASE_URL_POOLED?: string;
  WHATSAPP_NUMBER?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_TO?: string;
  ALLOWED_ORIGINS?: string;
  SITE_URL?: string;
  MEDIA_ORIGIN?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ADMIN_JWT_SECRET?: string;
  ADMIN_AUTH_ENABLED?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
  TURNSTILE_REQUIRED?: string;
};

export interface AuthStaff {
  id: string;
  email: string;
  name: string;
  role: StaffRoleSlug;
  canonicalRole: CanonicalRoleSlug;
  permissions: string[];
  authMethod: "session-cookie" | "cloudflare-access" | "bearer-token" | "auth-bypass";
}

export type AppVariables = {
  requestId: string;
  staff: AuthStaff | null;
};

export type AppEnv = {
  Bindings: AppBindings;
  Variables: AppVariables;
};
