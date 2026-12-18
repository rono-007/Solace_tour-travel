# Operations, Deployment, and Recovery Guide

## 1. Environment Variables & Secrets Architecture

All credentials reside exclusively in **backend** configuration (`backend/.dev.vars` for local Wrangler development, Cloudflare Worker Secrets via `npx wrangler secret put` for staging/production). The `frontend/` workspace does not require `.env`, `.env.local`, or `.dev.vars` files.

### Non-Secret Worker Vars (`backend/wrangler.jsonc`)

| Variable | Purpose | Example |
| --- | --- | --- |
| `ENVIRONMENT` | Runtime environment guard (`development`, `staging`, `production`) | `"development"` |
| `AWS_REGION` | Neon Object Storage region | `"ap-southeast-1"` |
| `S3_BUCKET` | Neon Object Storage bucket name | `"uploads"` |
| `ALLOWED_ORIGINS` | Comma-separated CORS allowlist for browser origins | `"http://localhost:3000,http://127.0.0.1:3000"` |
| `SITE_URL` | Canonical public frontend URL for `/api/v1/public-config` | `"https://solacetours.example"` |
| `MEDIA_ORIGIN` | Optional HTTPS CDN origin for approved image URLs | `"https://solacetours.example"` |

### Worker Secrets (`backend/.dev.vars` locally / `wrangler secret put` in Cloudflare)

| Secret | Purpose |
| --- | --- |
| `AWS_ENDPOINT_URL_S3` | Existing Neon S3-compatible HTTPS endpoint |
| `AWS_ACCESS_KEY_ID` | Neon S3 access key |
| `AWS_SECRET_ACCESS_KEY` | Neon S3 secret key |
| `RESEND_API_KEY` | Resend API token for `email_outbox` worker delivery |
| `EMAIL_FROM` | Verified sender address used with Resend |
| `EMAIL_TO` | Comma-separated destination planner inbox addresses |
| `WHATSAPP_NUMBER` | Agency international WhatsApp number (7–15 digits, no `+`) |
| `CF_ACCESS_TEAM_DOMAIN` | Cloudflare Access team domain (`<team>.cloudflareaccess.com`) for staging/prod staff auth |
| `CF_ACCESS_AUD` | Cloudflare Access application AUD tag for staging/prod staff auth |
| `ADMIN_JWT_SECRET` | HMAC secret (>=32 chars) used only when `ENVIRONMENT="development"` via `POST /api/v1/admin/token` |
| `TURNSTILE_SECRET_KEY` | Optional Cloudflare Turnstile verification secret for public enquiry routes |

> **PostgreSQL credentials (`DATABASE_URL`, `DATABASE_URL_POOLED`)**: All application data resides in Cloudflare D1 (`DB` binding). PostgreSQL connection strings remain unused unless explicitly needed in the future. Do **not** run Neon CLI (`neonctl`, `neon init`, `neon deploy`) against the provisioned bucket.

---

## 2. Database Provisioning, Migrations & Seeding (Cloudflare D1)

1. Generate Drizzle migrations after schema changes:
   ```bash
   cd backend
   npm run db:generate
   ```
2. Apply locally and seed initial RBAC + frontend catalogue parity data:
   ```bash
   npm run db:migrate:local
   npm run db:seed:local
   ```
3. For first-time Cloudflare provisioning:
   ```bash
   npx wrangler d1 create solace-db
   # Update database_id in backend/wrangler.jsonc under production / default d1_databases
   npm run db:migrate:remote -- --env production
   npx wrangler d1 execute solace-db --remote --env production --file=./seeds/0001_seed.sql
   ```
4. Provision an admin staff account in `users` matching your Cloudflare Access email:
   ```bash
   npx wrangler d1 execute solace-db --remote --env production --command="INSERT INTO users (id, email, name, role_id, is_active) VALUES ('<uuid>', 'you@yourdomain.com', 'Owner Name', '11111111-1111-4111-8111-111111111101', 1);"
   ```

---

## 3. Production Worker & Frontend Deployment

Deploy the backend Worker **before** attaching the `SOLACE_API` service binding to the frontend Worker:

1. Upload backend Worker secrets (`npx wrangler secret put <NAME> --env production` inside `backend/`).
2. Deploy the backend Worker:
   ```bash
   cd backend
   npm run deploy -- --env production
   ```
3. In root [`wrangler.jsonc`](../../wrangler.jsonc) and [`frontend/wrangler.jsonc`](../../frontend/wrangler.jsonc), uncomment the `SOLACE_API` service binding (`{ "binding": "SOLACE_API", "service": "solace-api" }`) and set `"CATALOGUE_SOURCE": "api"`.
4. Deploy the frontend OpenNext Worker (or push to GitHub for Cloudflare CI auto-deployment):
   ```bash
   cd frontend
   npm run deploy
   ```

---

## 4. Email Outbox Monitoring & Retries

- Cloudflare Cron Trigger (`"crons": ["*/2 * * * *"]` in `backend/wrangler.jsonc`) runs `processEmailOutboxBatch` automatically every 2 minutes, acquiring short-lived database leases (`lease_token`, `lease_until`) and calling Resend.
- Inspect exhausted jobs (`attempt_count >= max_attempts` or non-retryable 4xx errors):
  `GET /api/v1/admin/enquiries/outbox/failed`
- Requeue a failed job once upstream configuration/credentials are corrected:
  `POST /api/v1/admin/enquiries/outbox/:jobId/retry`

---

## 5. Backup & Recovery Procedures

### Cloudflare D1 Backups & Point-in-Time Restore

1. Export a logical SQL snapshot before risky operations:
   ```bash
   npx wrangler d1 export solace-db --remote --env production --output=./solace-db-backup.sql
   ```
2. Restore using Cloudflare D1 Time Travel bookmarks:
   ```bash
   npx wrangler d1 time-travel info solace-db --env production
   npx wrangler d1 time-travel restore solace-db --timestamp="2026-12-18T00:00:00Z" --env production
   ```

### Neon Object Storage Recovery & Consistency

- `tour_packages`, `destinations`, `media_assets`, and `enquiries` use soft deletes (`deleted_at` timestamps) in D1 before permanent object removal.
- Deleting shared media via `DELETE /api/v1/admin/media/:id` is blocked with `409 Conflict` if referenced by any non-deleted destination, tour package cover/gallery, or special package.
- If a DB insert fails mid-upload on `POST /api/v1/admin/media`, the backend automatically deletes the newly uploaded S3 key to prevent orphaned objects.
