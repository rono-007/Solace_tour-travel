# Solace Tours & Travels — Backend API (`solace-api`)

Independent Cloudflare Workers + Hono + D1 + Drizzle ORM + Neon Object Storage backend preserving compatibility with the Solace Next.js frontend.

## Technology Stack

- **Runtime & Routing:** Cloudflare Workers, Hono (strict TypeScript)
- **Relational Database:** Cloudflare D1 + Drizzle ORM (`migrations/`)
- **Object Storage:** Neon Object Storage (`@aws-sdk/client-s3`, `forcePathStyle: true`) exclusively for image binaries (environment-prefixed keys)
- **Authentication & RBAC:** Cloudflare Zero Trust Access (`jose` RS256 JWKS verification + session revocation) + 5-role hierarchical RBAC (`super_admin`, `admin`, `content_editor`, `enquiry_manager`, `viewer`)
- **Abuse & Bot Controls:** Layered Cloudflare `RateLimit` bindings, `RateLimiter` Durable Object, atomic D1 `rate_limit_buckets`, streamed body byte limit, and Cloudflare Turnstile
- **Validation & Docs:** Zod v4 runtime validation + OpenAPI 3.1 (`docs/openapi.json`, `/api/v1/docs`)
- **Email & Cleanup Jobs:** Resend API backed by an idempotent `email_outbox` + `email_outbox_events` audit table and scheduled `media_cleanup_jobs` processor (`*/2 * * * *`)
- **Testing:** Vitest unit, integration, RBAC, security hardening, and storage lifecycle regression suites

## Structure

```text
backend/
├── src/
│   ├── index.ts              # Worker fetch, scheduled outbox/cleanup crons & RateLimiter DO export
│   ├── app.ts                # Hono v1 routing, security headers, CORS, error handler
│   ├── config/               # Runtime env validation & fail-closed security/storage/origin helpers
│   ├── database/             # D1 Drizzle client & 19 normalized schema tables
│   ├── durable-objects/      # RateLimiter Durable Object sliding-window coordinator
│   ├── middleware/           # Access/bearer auth, RBAC, DO/D1 rate limit, Turnstile, streamed body limit, CORS
│   ├── modules/              # Feature-sliced (routes, service, repository, schemas, mapper, types)
│   │   ├── auth/
│   │   ├── users/
│   │   ├── tours/
│   │   ├── destinations/
│   │   ├── media/
│   │   ├── enquiries/
│   │   ├── promotions/
│   │   ├── analytics/
│   │   ├── audit/
│   │   └── settings/
│   ├── jobs/                 # Scheduled email outbox & media cleanup batch workers
│   ├── services/             # Neon S3 client/upload/retrieve/delete/metadata-strip validation & Resend mailer
│   ├── validators/           # Zod v4 OpenAPI extension & strict domain schemas
│   ├── openapi/              # OpenAPI 3.1 spec builder
│   ├── scripts/              # Environment guard (`validate-env.ts`) & OpenAPI exporter
│   └── utils/                # Sanitized errors, response envelopes, WebCrypto helpers, pagination
├── migrations/               # Additive Drizzle D1 SQL migrations (`0000`, `0001`, `0002`)
├── seeds/                    # 5-role RBAC seed, settings, and catalogue baseline
├── tests/                    # Unit, public, security/RBAC & hardening regression Vitest suites
└── docs/                     # Security audit, deployment, RBAC matrix, ERD, OpenAPI & recovery docs
```

## Quick Start (Local Development)

1. Install dependencies:
   ```powershell
   cd backend
   npm ci
   ```
2. Copy `backend/.dev.vars.example` to `backend/.dev.vars` (never place `.env` or `.dev.vars` files in `frontend/`).
3. Apply local D1 migrations and initial seed data:
   ```powershell
   npm run db:migrate:local
   npm run db:seed:local
   ```
4. Start the local API server on `http://127.0.0.1:8787`:
   ```powershell
   npm run dev
   ```
5. In a separate terminal, start `frontend/` (`npm run dev`). Next.js development mode uses `http://127.0.0.1:8787` automatically; pass `$env:CATALOGUE_SOURCE="api"` to test database-backed catalogue & media routes.

## Scripts

- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run all Vitest suites
- `npm run audit:prod` — Production-only npm vulnerability check (`npm audit --omit=dev`)
- `npm run env:validate` — Verify isolated Worker names, D1 bindings, and storage prefixes
- `npm run dry-run:dev` / `dry-run:staging` / `dry-run:production` — Bundle dry-runs without deploying
- `npm run docs:openapi` — Regenerate `docs/openapi.json`
- `npm run db:migrate:local` / `db:migrate:staging` / `db:migrate:production` — Apply D1 migrations
- `npm run deploy:staging` / `npm run deploy:production` — Explicit environment deployment (bare `npm run deploy` fails closed)

## Documentation Index

- [Security Architecture](./docs/SECURITY.md)
- [Security Audit Summary](./docs/SECURITY-AUDIT.md)
- [Deployment & Environment Isolation](./docs/DEPLOYMENT.md)
- [Environment Variables Reference](./docs/ENVIRONMENT.md)
- [RBAC & Permission Matrix](./docs/PERMISSIONS.md)
- [Database Schema & Migrations](./docs/DATABASE.md)
- [Backup & Recovery Runbook](./docs/BACKUP-RECOVERY.md)
- [Media Storage & Sanitization](./docs/MEDIA-STORAGE.md)
- [Testing & Verification Guide](./docs/TESTING.md)
- [Production Launch Checklist](./docs/PRODUCTION-CHECKLIST.md)
- [OpenAPI 3.1 Spec](./docs/openapi.json) · [ERD](./docs/database-erd.md) · [JSON Schemas](./docs/schemas.md)
