# Backend Environment Variables Reference

All secrets and environment configuration live exclusively inside `backend/` (`backend/.dev.vars` locally; encrypted Cloudflare Worker secrets/vars remotely). **Never create `.env`, `.env.local`, or `.dev.vars` inside `frontend/`.**

| Variable | Environment Scope | Storage Location | Required | Purpose & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `ENVIRONMENT` | All | `wrangler.jsonc` vars | Yes | `"development"`, `"staging"`, or `"production"`. Controls auth mode, CORS strictness, HSTS, and IP trust. |
| `MEDIA_KEY_PREFIX` | All | `wrangler.jsonc` vars | Yes | Unique prefix per environment (`dev`, `staging`, `prod`) isolating Neon S3 object keys. Must match `^[a-z0-9][a-z0-9-]{0,31}$`. |
| `ALLOWED_ORIGINS` | Dev / Staging / Prod | `.dev.vars` / CF Secret | Non-dev: Yes | Comma-separated exact origins. In `staging`/`production`, non-HTTPS origins and wildcards (`*`) are rejected; empty/missing fails closed (denies cross-origin writes). |
| `SITE_URL` | Staging / Prod | CF Var / Secret | Yes in Prod | Canonical frontend URL (used in OpenAPI/sitemap/public config and Turnstile hostname fallback). |
| `MEDIA_ORIGIN` | Optional | `.dev.vars` / CF Var | No | Optional HTTPS origin for approved remote media delivery patterns. |
| `CF_ACCESS_TEAM_DOMAIN` | Staging / Prod | CF Secret | Non-dev: Yes | Cloudflare Zero Trust team domain (e.g. `<team>.cloudflareaccess.com`) for RS256 JWKS verification. |
| `CF_ACCESS_AUD` | Staging / Prod | CF Secret | Non-dev: Yes | Cloudflare Access Application Audience (`AUD`) tag verified on `CF-Access-Jwt-Assertion`. |
| `ADMIN_JWT_SECRET` | Development only | `backend/.dev.vars` | Dev only | Min 32-char HMAC-SHA256 secret for local `POST /api/v1/admin/token`. Rejected outside `development`. |
| `AWS_ENDPOINT_URL_S3` | All | `.dev.vars` / CF Secret | Media: Yes | HTTPS S3-compatible endpoint URL for Neon Object Storage (`forcePathStyle: true`). |
| `AWS_ACCESS_KEY_ID` | All | `.dev.vars` / CF Secret | Media: Yes | Neon Object Storage S3 access key (rotate prior to production). |
| `AWS_SECRET_ACCESS_KEY` | All | `.dev.vars` / CF Secret | Media: Yes | Neon Object Storage S3 secret key (rotate prior to production). |
| `AWS_REGION` | All | `wrangler.jsonc` vars | Yes | Neon Object Storage region (`ap-southeast-1`). |
| `S3_BUCKET` | All | `wrangler.jsonc` vars | Yes | Neon Object Storage bucket (`uploads`). |
| `WHATSAPP_NUMBER` | All | `.dev.vars` / CF Secret / D1 `site_settings` | Public WA: Yes | 7–15 digits international phone number without `+` (`^[1-9]\d{6,14}$`). |
| `RESEND_API_KEY` | Optional (Email) | `.dev.vars` / CF Secret | When email active | Resend API key used exclusively by backend email outbox cron worker. |
| `EMAIL_FROM` | Optional (Email) | `.dev.vars` / CF Secret | When email active | Verified sender identity (e.g. `Solace Enquiries <enquiries@yourdomain.com>`). |
| `EMAIL_TO` | Optional (Email) | `.dev.vars` / CF Secret | When email active | Comma-separated staff notification email recipients. |
| `TURNSTILE_SECRET_KEY` | Staging / Prod | CF Secret | When Turnstile enabled | Cloudflare Turnstile server-side verification secret (`siteverify`). |
| `TURNSTILE_SITE_KEY` | Staging / Prod | CF Secret / Var | When Turnstile enabled | Public Turnstile widget site key exposed safely via `/api/v1/public-config`. |
| `TURNSTILE_ALLOWED_HOSTNAMES` | Staging / Prod | CF Secret / Var | Recommended | Comma-separated lowercase hostnames allowed inside Turnstile verification responses. |
| `TURNSTILE_REQUIRED` | Staging / Prod | CF Var / Secret | `"true"` / `"false"` | When `"true"` in non-dev, fails closed (`503`) if `TURNSTILE_SECRET_KEY` is missing. |
| `DATABASE_URL` / `DATABASE_URL_POOLED` | Unused | `.dev.vars` | No | Reserved Postgres credentials; **must remain unused** while Cloudflare D1 handles relational storage. |

## Bindings (`wrangler.jsonc`)

- `DB`: Cloudflare D1 database (`solace-db-dev`, `solace-db-staging`, `solace-db`).
- `RATE_LIMITER`: Durable Object namespace binding `RateLimiter` (`src/durable-objects/rate-limiter.ts`).
- `RL_PUBLIC_ENQUIRY`, `RL_AUTH`, `RL_ANALYTICS`, `RL_ADMIN_WRITE`, `RL_MEDIA_UPLOAD`: Cloudflare native edge `RateLimit` bindings.
