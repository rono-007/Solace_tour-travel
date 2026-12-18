# Testing & Verification Guide

All backend unit and integration tests run offline using **Vitest**, an in-process `better-sqlite3` D1 shim (`tests/helpers/d1-sqlite.ts`), RSA WebCrypto JWT test signers (`jose`), and mocked S3 / Resend / Turnstile HTTP boundaries. **No production databases, buckets, or live emails are ever touched during testing.**

## 1. Test Suites (`backend/tests/`)

| Suite | Scope |
| :--- | :--- |
| `tests/unit/validators-and-storage.test.ts` | Itinerary/duration schemas, inquiry date/channel validation, PNG/WebP magic-byte & dimension parsing, MIME spoof / SVG blocking, env-prefixed immutable S3 keys. |
| `tests/integration/public-and-enquiries.test.ts` | Health & public config secrecy, seeded catalogue endpoints (`domestic`, `international`, `honeymoon`, `group`, `family`), zero internal UUID leakage, active promotion DTOs, zero-persistence WhatsApp drafts, email idempotency & `409` payload conflicts, Resend retry state transitions, public analytics events. |
| `tests/integration/security-and-rbac.test.ts` | Default-deny `401` on all admin routes, `Bearer` disabled in `production`, role permission gates, media upload/draft gating, optimistic `409` tour locking, `409` delete guard for referenced media, audit logging, CORS `403`, rate limit `429`. |
| `tests/integration/hardening-regression.test.ts` | Production fail-closed CORS/HSTS/`503` CF Access config, RS256 JWKS verification + key rotation + `cf_subject` binding + session revocation (`token_valid_after`) + immediate deactivation, 5-role RBAC (`super_admin`, `admin`, `content_editor`, `enquiry_manager`, `viewer`), admin-cannot-escalate-to-super_admin, self-demotion/self-delete locks, atomic last-active-`super_admin` SQL lock, assignment-scoped enquiry access, strict `state='failed'` retry guard, SQLite immutability triggers (`audit_logs`, `email_outbox_events`), `minDepartureTravellers=20` with party=2 & infant exclusion rules, tour transaction rollback & soft-delete restore, PNG `tEXt` metadata stripping, chunked stream `413` body limit, Turnstile hostname/action/telemetry checks, media replacement rollback & `media_cleanup_jobs` retry recovery, outbox expired-lease recovery, audit PII redaction, error sanitization, D1/DO distributed rate limiting + `Retry-After`, frontend-backend contract compatibility. |

## 2. Running Full Verification

From `backend/`:

```powershell
# 1. Regenerate OpenAPI spec from Zod validators
npm run docs:openapi

# 2. Strict TypeScript compilation
npm run typecheck

# 3. Validate Wrangler environment separation
npm run env:validate

# 4. Run all Vitest unit + integration suites
npm test

# 5. Production dependency vulnerability audit
npm run audit:prod

# 6. Verify Cloudflare Worker bundle dry-runs per environment
npm run dry-run:dev
npm run dry-run:staging
npm run dry-run:production

# 7. Verify fresh local D1 migrations + seed SQL execution
npm run db:migrate:local
npm run db:seed:local
```

From `frontend/`:

```powershell
npm run build
```

## 3. Baseline vs Post-Hardening Metrics

- **Tests Before Hardening:** 3 test files, 24 tests (`vitest run`).
- **Tests After Hardening:** 4 test files, 32 tests (`vitest run`, all passing, 0 skipped).
- **Production Vulnerabilities Before Hardening:** 4 High (`npm audit --omit=dev`).
- **Production Vulnerabilities After Hardening:** 0 vulnerabilities (`npm audit --omit=dev`; `7` dev-only tool advisories in `drizzle-kit` / `vitest` chains remain isolated from production runtime bundles).
