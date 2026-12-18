# Production Launch Prerequisite Checklist

Complete and verify every item below before enabling production traffic or developing the Admin UI against `solace-api`.

## 1. Credential Rotation (Mandatory)

- [ ] **Rotate Neon S3 Object Storage keys** (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) because prior development values were shared outside a secret manager.
- [ ] **Rotate Neon Postgres credentials** (`DATABASE_URL`, `DATABASE_URL_POOLED`) in the Neon console even though PostgreSQL remains unused.
- [ ] **Rotate Resend API key** (`RESEND_API_KEY`) if email dispatch is enabled, and configure verified SPF/DKIM/DMARC records on `EMAIL_FROM` domain.

## 2. Cloudflare Infrastructure & Secrets

- [ ] Provision isolated `solace-db-staging` D1 database and enter its ID in `backend/wrangler.jsonc` (`env.staging.d1_databases[0].database_id`).
- [ ] Apply additive backend D1 migrations carefully:
  - Staging: `npm run db:migrate:staging` then `npm run db:seed:staging`
  - Production: capture D1 Time Travel timestamp/export first, then run `npm run db:migrate:production`
- [ ] Provision at least one active **`super_admin`** row in D1 `users` matching the owner's Cloudflare Access email.
- [ ] Configure Cloudflare Zero Trust Access application covering `/api/v1/admin/*` and enforce **MFA** for staff logins.
- [ ] Upload all mandatory production Worker secrets (`--env production`):
  - `CF_ACCESS_TEAM_DOMAIN`
  - `CF_ACCESS_AUD`
  - `ALLOWED_ORIGINS` (strict `https://` origin(s) only, never `*`)
  - `SITE_URL` (`https://...`)
  - `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`
  - `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY`, `TURNSTILE_ALLOWED_HOSTNAMES`, `TURNSTILE_REQUIRED="true"`
  - `WHATSAPP_NUMBER`
  - *(Optional until email launch)* `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TO`
- [ ] Confirm `ADMIN_JWT_SECRET` is **NOT** present in production or staging Worker secrets.
- [ ] Disable `.workers.dev` preview URL or bind Cloudflare Access policies directly on the `.workers.dev` hostname as well as custom domains.

## 3. Frontend Integration Cutover

- [ ] Deploy `solace-api` (`npm run deploy:production` in `backend/`).
- [ ] Enable `SOLACE_API` service binding (`service: "solace-api"`) and set `CATALOGUE_SOURCE="api"` in `frontend/wrangler.jsonc` and root `wrangler.jsonc`.
- [ ] Verify zero `.env*` / `.dev.vars` files exist inside `frontend/`.
- [ ] Verify live `GET /api/v1/health`, `/api/v1/public-config`, tour listing/detail pages, media `?v=N` image loading, and Turnstile-protected WhatsApp submission on Staging first.

## 4. Monitoring & Operations

- [ ] Monitor `GET /api/v1/admin/analytics/security` & `GET /api/v1/admin/audit-logs` for `auth.failure`, `authz.denied`, `rate_limit.rejected`, and `turnstile.failed` spikes.
- [ ] Monitor `email_outbox` `failed` count and `media_cleanup_jobs` queue depth.
- [ ] Verify Cloudflare D1 Time Travel availability and schedule periodic encrypted backup exports before major catalogue imports or migrations.
