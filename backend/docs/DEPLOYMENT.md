# Deployment & Environment Isolation Guide

Solace API (`backend/`) isolates **development**, **staging**, and **production** in [wrangler.jsonc](../wrangler.jsonc). Default un-targeted `npm run deploy` intentionally exits with status `1` to prevent accidental deployments.

## 1. Environment Topology

| Environment | Worker Name | D1 Binding (`DB`) | D1 Database ID | Storage Key Prefix |
| :--- | :--- | :--- | :--- | :--- |
| `development` | `solace-api-dev` | `solace-db-dev` | Local placeholder (`0000...`) | `dev` |
| `staging` | `solace-api-staging` | `solace-db-staging` | Replace with staging D1 UUID before deploy | `staging` |
| `production` | `solace-api` | `solace-db` | `c0832b35-e3ba-4a58-afc6-cfc9533b467c` | `prod` |

## 2. Pre-Deployment Validation

Run from `backend/`:

```powershell
npm ci
npm run typecheck
npm run test
npm run docs:openapi
npm run audit:prod
npm run env:validate
```

Before deploying staging or production, validate the target explicitly:

```powershell
npm run env:validate -- staging
npm run dry-run:staging

# or production:
npm run env:validate -- production
npm run dry-run:production
```

## 3. Staging & Production Provisioning Steps

1. **Create independent Staging D1 database** in Cloudflare Dashboard or Wrangler (`wrangler d1 create solace-db-staging`) and set its UUID inside `env.staging.d1_databases[0].database_id` in `backend/wrangler.jsonc`.
2. **Apply D1 Migrations carefully (never overwrite existing tables):**
   ```powershell
   # Staging
   npm run db:migrate:staging
   npm run db:seed:staging

   # Production (schema migrations only; do NOT blindly re-seed live data)
   npm run db:migrate:production
   ```
3. **Provision initial `super_admin` staff user in D1** (matching the verified Cloudflare Zero Trust Access email) if none exists.
4. **Configure Worker Secrets & Non-Sensitive Vars per environment (`--env staging` / `--env production`):**
   ```powershell
   wrangler secret put AWS_ENDPOINT_URL_S3 --env production
   wrangler secret put AWS_ACCESS_KEY_ID --env production
   wrangler secret put AWS_SECRET_ACCESS_KEY --env production
   wrangler secret put CF_ACCESS_TEAM_DOMAIN --env production
   wrangler secret put CF_ACCESS_AUD --env production
   wrangler secret put ALLOWED_ORIGINS --env production
   wrangler secret put TURNSTILE_SECRET_KEY --env production
   wrangler secret put TURNSTILE_SITE_KEY --env production
   wrangler secret put TURNSTILE_ALLOWED_HOSTNAMES --env production
   wrangler secret put TURNSTILE_REQUIRED --env production
   wrangler secret put WHATSAPP_NUMBER --env production
   wrangler secret put RESEND_API_KEY --env production
   wrangler secret put EMAIL_FROM --env production
   wrangler secret put EMAIL_TO --env production
   wrangler secret put SITE_URL --env production
   ```
   *(Do **not** set `ADMIN_JWT_SECRET` in staging/production; development bearer auth is code-blocked outside `development`.)*
5. **Deploy Backend Worker explicitly:**
   ```powershell
   npm run deploy:staging
   # or after staging verification:
   npm run deploy:production
   ```
6. **Connect Frontend Worker Service Binding (Phase 12):**
   Once `solace-api` is deployed to Cloudflare, enable the `SOLACE_API` service binding and set `CATALOGUE_SOURCE="api"` in `frontend/wrangler.jsonc` / root `wrangler.jsonc` before deploying the Next.js OpenNext app.

> [!NOTE]
> Running `wrangler deploy --dry-run --env production` prints an informational Wrangler warning that `ALLOWED_ORIGINS` exists at top-level `vars` (`http://localhost:...`) and not in `env.production.vars`. This is deliberate so `wrangler deploy` never overwrites dashboard-managed production origin secrets and fails closed if `ALLOWED_ORIGINS` is unset.

## 4. Required Cloudflare Dashboard Settings (Cannot Be Automated in Worker Code)

1. **Cloudflare Zero Trust Access Application:**
   - Protect `/api/v1/admin/*` routes and the upcoming Admin UI domain.
   - Configure identity provider (Google Workspace / Microsoft Entra / GitHub / OTP) and **require MFA** via Access Policy rules.
   - Restrict session duration (recommended `8h`–`12h` max) and copy Team Domain (`<team>.cloudflareaccess.com`) + Application Audience (`AUD`) tag into `CF_ACCESS_TEAM_DOMAIN` / `CF_ACCESS_AUD`.
   - Enforce Access Service Auth / Zero Trust policy on both custom domains and `.workers.dev` previews (or disable `.workers.dev` routes for production Workers).
2. **Cloudflare Turnstile Widget:**
   - Create separate widgets for Staging and Production, bind exact allowed hostnames (`TURNSTILE_ALLOWED_HOSTNAMES`), and place keys into Worker secrets.
3. **Edge WAF / Bot Management:**
   - Enable Managed Rules / OWASP Core Ruleset on the public custom domain; restrict `/api/v1/admin/*` at Edge WAF if needed to Cloudflare Access-authenticated traffic.
