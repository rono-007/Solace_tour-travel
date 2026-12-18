# Solace Backend Security Architecture

This document summarizes the implemented security controls for the `solace-api` Cloudflare Worker backend (`backend/src/`).

## 1. Authentication & Session Enforcement

- **Staging & Production (`cloudflare-access`):** Managed in [auth.ts](../../src/middleware/auth.ts).
  - Requires `CF-Access-Jwt-Assertion` verified via `jose` (`jwtVerify`, `importJWK`) with strict `RS256` algorithm enforcement.
  - Fetches JWKS from `https://<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` with 5-minute caching and forced refresh upon unseen `kid` for seamless Cloudflare Access signing-key rotation.
  - Enforces issuer (`https://<teamDomain>`), audience (`CF_ACCESS_AUD`), expiration, not-before, clock tolerance (30s), and max token age (`24h`).
  - Fails closed (`503 SecurityConfigurationError`) via `requireAccessConfig` if `CF_ACCESS_TEAM_DOMAIN` or `CF_ACCESS_AUD` is missing outside `development`.
  - Development `Bearer` HMAC tokens and `POST /api/v1/admin/token` are disabled (`403`/`401`) whenever `ENVIRONMENT` is `staging` or `production`.
- **Subject Binding & Revocation:**
  - On first Access login for an active provisioned staff record, `users.cf_subject` is bound to `payload.sub`; subsequent tokens with mismatched `sub` are denied (`403`).
  - Inactive or soft-deleted staff accounts (`is_active = 0` or `deleted_at IS NOT NULL`) are denied on every request.
  - `POST /api/v1/admin/logout` and `POST /api/v1/admin/users/:id/revoke-sessions` advance `users.token_valid_after`, rejecting previously issued JWTs (`iat < token_valid_after`) with `401`.

## 2. Authorization & Least Privilege

- Every `/api/v1/admin/*` route requires `authenticateStaff` and explicit `requirePermission(...)` checks (see [PERMISSIONS.md](./PERMISSIONS.md)).
- Record-level enquiry scoping is enforced in [policy.ts](../../src/modules/auth/policy.ts) and [enquiries/routes.ts](../../src/modules/enquiries/routes.ts): staff without `enquiries:read_all` only view and update enquiries assigned to their `users.id`.
- Last active `super_admin` protection is enforced atomically inside SQL `UPDATE` statements ([users/repository.ts](../../src/modules/users/repository.ts)).

## 3. Transport, Input Validation & Request Limits

- **Security Headers ([security-headers.ts](../../src/middleware/security-headers.ts)):**
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, strict `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'` for JSON routes; `default-src 'none'` on media assets), and `Strict-Transport-Security` (`max-age=31536000; includeSubDomains; preload`) in `staging`/`production`.
- **Strict CORS ([cors.ts](../../src/middleware/cors.ts)):**
  - Origin allowlists fail closed in `staging` and `production` if `ALLOWED_ORIGINS` is unset, wildcarded, or non-HTTPS.
- **Validation & Mass Assignment:** All Zod schemas import `extendZodWithOpenApi`-extended `z` from [zod.ts](../../src/validators/zod.ts) and enforce `.strict()` on administrative and public write payloads.
- **Streamed Byte Limits ([body-limit.ts](../../src/middleware/body-limit.ts)):** Inspects `Content-Length` and counts actual chunks from `c.req.raw.clone().body.getReader()`, rejecting oversized chunked/spoofed requests with `413`.

## 4. Abuse Prevention & Bot Mitigation

- **Layered Rate Limiting ([rate-limit.ts](../../src/middleware/rate-limit.ts) + [RateLimiter DO](../../src/durable-objects/rate-limiter.ts)):**
  - Separate policies (`RL_PUBLIC_ENQUIRY`, `RL_AUTH`, `RL_ANALYTICS`, `RL_ADMIN_WRITE`, `RL_MEDIA_UPLOAD`).
  - Evaluates Cloudflare Worker `RateLimit` bindings first, then coordinates shared counters via the `RateLimiter` Durable Object (`RATE_LIMITER`) or atomic D1 `rate_limit_buckets` upserts (`INSERT ... ON CONFLICT DO UPDATE`), returning `Retry-After` on `429` and recording `rate_limit.rejected` audit events.
  - Client IP extraction trusts `CF-Connecting-IP` and ignores `X-Forwarded-For` outside `development`.
- **Cloudflare Turnstile ([turnstile.ts](../../src/middleware/turnstile.ts)):**
  - Verifies tokens against Cloudflare `siteverify` (5s timeout, unique `idempotency_key`), checks expected `hostname` (`TURNSTILE_ALLOWED_HOSTNAMES` / `SITE_URL`) and `action: "enquiry"`, and fails closed when `TURNSTILE_REQUIRED="true"`.

## 5. Privacy, Auditability & Data Hygiene

- Public catalogue endpoints (`tour-types`, `destinations`, `plans`, `packages`, `special-packages`, `/enquiries/whatsapp`) omit internal table UUIDs (`id`, `destination_id`, `package_categories`).
- `audit_logs` and `email_outbox_events` tables are append-only in D1 via SQLite `BEFORE UPDATE` and `BEFORE DELETE` triggers (`trg_audit_logs_no_*`, `trg_outbox_events_no_*`).
- Audit change payloads are recursively redacted ([audit/service.ts](../../src/modules/audit/service.ts)) so credentials, JWTs, `contactEmail`, `notes`, `message`, and IP addresses are replaced with `[REDACTED]` or salted SHA-256 hashes.
- Centralized error handler ([error-handler.ts](../../src/middleware/error-handler.ts)) omits stack traces, SQL errors, and internal bindings from HTTP responses.
