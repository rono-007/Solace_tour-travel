# Solace Tours & Travels — Backend API (`solace-api`)

Independent Cloudflare Workers + Hono + D1 + Drizzle ORM + Neon Object Storage backend preserving compatibility with the Solace Next.js frontend.

## Technology Stack

- **Runtime & Routing:** Cloudflare Workers, Hono (strict TypeScript)
- **Relational Database:** Cloudflare D1 + Drizzle ORM (`migrations/`)
- **Object Storage:** Neon Object Storage (`@aws-sdk/client-s3`, `forcePathStyle: true`) exclusively for image binaries
- **Validation & Docs:** Zod runtime validation + OpenAPI 3.1 (`docs/openapi.json`, `/api/v1/docs`)
- **Email Delivery:** Resend API backed by an idempotent `email_outbox` table + scheduled cron retry worker
- **Testing:** Vitest unit, integration, RBAC, security, and storage lifecycle tests

## Structure

```text
backend/
├── src/
│   ├── index.ts          # Cloudflare Worker fetch + scheduled cron entrypoint
│   ├── app.ts            # Hono v1 routing, security headers, CORS, error handler
│   ├── config/           # Runtime env Zod validation & S3/Resend/origin helpers
│   ├── database/         # D1 Drizzle client & 16 normalized schema tables
│   ├── middleware/       # Auth (CF Access / dev bearer), RBAC, rate limit, Turnstile, CORS
│   ├── modules/          # auth, users, tours, destinations, media, enquiries, promotions, analytics, audit, settings
│   ├── jobs/             # Scheduled email outbox processor (Resend + lease backoff)
│   ├── services/         # Neon S3 storage client/upload/retrieve/delete/validation & Resend mailer
│   ├── validators/       # Zod request & domain rules schemas
│   ├── openapi/          # OpenAPI 3.1 spec builder
│   └── utils/            # Errors, response envelopes, WebCrypto helpers, pagination
├── migrations/           # Drizzle SQL migrations for Cloudflare D1
├── seeds/                # Initial RBAC roles/permissions, settings & catalogue seed
├── tests/                # Vitest unit, public integration, and security/RBAC suites
└── docs/                 # OpenAPI JSON, ERD, JSON schemas, operations & recovery runbook
```

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Create `backend/.dev.vars` from `.dev.vars.example` (keep all secrets in `backend/.dev.vars`; do not add `.env` files in `frontend/`).
3. Apply local D1 migrations and initial seed data:
   ```bash
   npm run db:migrate:local
   npm run db:seed:local
   ```
4. Start the local API server on `http://127.0.0.1:8787`:
   ```bash
   npm run dev
   ```
5. In a separate terminal, start the frontend (`cd ../frontend && npm run dev`). In Next.js `development` mode, `frontend/lib/api.server.js` automatically defaults to `http://127.0.0.1:8787` when no `API_BASE_URL` or Worker binding is present. To load tour catalogue & offers from the API in local dev:
   ```powershell
   $env:CATALOGUE_SOURCE="api"; npm run dev
   ```

## Scripts

- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run all Vitest unit and integration tests
- `npm run db:generate` — Generate Drizzle D1 SQL migrations
- `npm run db:migrate:local` / `npm run db:seed:local` — Apply migrations and seed local D1
- `npm run docs:openapi` — Regenerate `docs/openapi.json`
- `npm run deploy` — Typecheck and deploy Worker via Wrangler

## Documentation

- [OpenAPI 3.1 Spec](./docs/openapi.json)
- [Database ERD](./docs/database-erd.md)
- [JSON Schemas & Payloads](./docs/schemas.md)
- [Operations, Deployment & Recovery](./docs/operations.md)
