# Security & Production Readiness Audit Report

**Target Repository:** Solace Tours & Travels (`backend/` + `frontend/` integration)
**Baseline Audited:** Prior to hardening (baseline checks passed at commit `ff24b25`; `npm audit --omit=dev` flagged 4 high-severity production advisories).

## Severity Classification Summary

| Severity | Finding | Remediation Status |
| :--- | :--- | :--- |
| **Critical** | Single-environment `wrangler.jsonc` binding staging/prod to the same Worker name and D1 `database_id` (`c0832b35-e3ba-4a58-afc6-cfc9533b467c`), risking cross-environment writes & storage collisions. | **Fixed:** Isolated `development`, `staging`, and `production` Worker names, D1 bindings, rate-limit namespaces, and `MEDIA_KEY_PREFIX` (`dev`/`staging`/`prod`) + pre-deploy guard (`src/scripts/validate-env.ts`). |
| **Critical** | Hand-rolled Access JWT decode without `nbf`/algorithm hardening or session revocation mechanism (`token_valid_after`), plus implicit bearer fallback risk if misconfigured. | **Fixed:** Replaced with `jose` (`RS256` JWKS verification, `iss`/`aud`/`exp`/`nbf`/`maxTokenAge: "24h"`, `kid` rotation refresh), `cf_subject` binding, immediate deactivation checks, and server-side `token_valid_after` revocation (`POST /admin/logout`, `POST /admin/users/:id/revoke-sessions`). |
| **Critical** | Previously committed/chat-shared Neon & Resend credentials must never remain trusted in production after handoff. | **Action Required (External):** Rotate Neon S3 access keys and Postgres credentials prior to launch (never commit secrets in repo). |
| **High** | `npm audit --omit=dev` reported 4 High findings (`drizzle-orm <0.45.2` GHSA-gpj5-g38j-94v9, `zod <4.6.6` GHSA-mrhx-c7xc-m3w5, unused `@hono/zod-openapi`, `@asteasolutions/zod-to-openapi`). | **Fixed:** Removed `@hono/zod-openapi`; upgraded `drizzle-orm@^0.45.4`, `zod@^4.6.7`, `@asteasolutions/zod-to-openapi@^9.3.0`; `npm audit --omit=dev` now reports **0 vulnerabilities**. |
| **High** | Legacy 3-role RBAC (`admin`, `editor`, `enquiry_agent`) lacked Super Admin separation, allowed an editor to touch content without scoping, and allowed an agent to read/modify unassigned enquiries or risk locking out the last admin. | **Fixed:** Added 5 canonical roles (`super_admin`, `admin`, `content_editor`, `enquiry_manager`, `viewer`) via `0002_rbac_roles_and_guards.sql`, atomic last-active-`super_admin` SQL locks, self-demotion blocks, and assignment-scoped enquiry access. |
| **High** | In-memory Worker `Map` rate limiting reset on isolate recycle and skipped distributed enforcement; Turnstile lacked hostname/action checks and fail-closed option. | **Fixed:** Layered Cloudflare `RateLimit` bindings, `RateLimiter` Durable Object (`src/durable-objects/rate-limiter.ts`), atomic D1 `rate_limit_buckets`, `Retry-After` headers, and Turnstile `hostname` + `action` + `TURNSTILE_REQUIRED` verification. |
| **High** | Media uploads retained EXIF/tEXt metadata, reused mutable object keys on replacement without a cleanup queue, and frontend `next.config.mjs` / `/api/v1/media/[id]` stripped `?v=N` cache-busting params. | **Fixed:** Unique immutable versioned keys per upload/replacement, pure-TS EXIF/XMP/tEXt stripping (`stripImageMetadata`), `40 MP` pixel cap, `media_cleanup_jobs` retry worker, `?v=` URL forwarding in Next.js proxy & `next/image`. |
| **Medium** | `bodyLimitMiddleware` checked `Content-Length` only (bypassable via chunked transfer encoding); JSON columns (`inclusions`, `travellerRules`) lacked strict field controls and child/infant occupancy rules vs `minDepartureTravellers`. | **Fixed:** Streamed byte reader in `body-limit.ts`, `.strict()` Zod schemas, independent `minDepartureTravellers` vs per-enquiry limits, `countChildrenTowardOccupancy` / `countInfantsTowardOccupancy`. |
| **Medium** | Email outbox jobs lacked expired-lease recovery, attempt audit trail (`email_outbox_events`), and restriction preventing manual retry of already-sent/pending jobs. | **Fixed:** Added `processing_started_at`, atomic lease claims, immutable `email_outbox_events`, jittered backoff, and strict `state = 'failed'` manual retry guard (`409`). |
| **Low** | `frontend` plan detail page hardcoded `Private & flexible`, omitted traveller limit bounds, lacked client Turnstile widget and analytics proxy, and fallback lacked `family` category. | **Fixed:** Dynamic format & traveller bounds on `PlanPage`, client Turnstile & occupancy checks in `EnquiryForm`, `family` category in `catalogue.fallback.js`, and non-blocking analytics proxy. |

## Verification Summary (Post-Hardening)

- TypeScript (`tsc --noEmit`): 0 errors.
- Vitest regression suite (`vitest run`): 4 suites, 32/32 tests passing.
- Production dependency audit (`npm audit --omit=dev`): 0 vulnerabilities.
- Worker dry-runs (`development`, `staging`, `production`): All pass with isolated bindings.
- Local D1 migrations (`0000`, `0001`, `0002`) + seed (`0001_seed.sql`): Applied cleanly to local SQLite store.
- Frontend Next.js build (`npm run build`): Passed cleanly.
