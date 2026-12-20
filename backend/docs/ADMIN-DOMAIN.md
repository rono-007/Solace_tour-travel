# Admin Subdomain (`admin.solace.in`), Authentication Proxy & Draft Preview

## 1. Hostname Routing Architecture

The Next.js Worker (`frontend/`) serves both the public website and the Admin Studio via [`frontend/proxy.js`](../../frontend/proxy.js):

- **Main Public Host (`solace.in`, `www.solace.in`, `localhost:3000`):**
  - Serves `app/(site)/*` public routes (`/` hero & finder, `/flights`, `/hotels`, `/tours/...`, `/[...slug]`, `/sitemap.xml`, `/robots.txt`).
  - Sets `X-Robots-Tag: noindex, nofollow, noarchive` on `/admin*`, `/api/admin*`, and `?preview=` URLs.
- **Admin Subdomain (`admin.solace.in`, `admin.localhost:3000`, `admin.*`):**
  - Requests to `/` rewrite transparently to `/admin`.
  - Requests to `/login`, `/tours`, `/pages`, `/media`, etc. rewrite transparently to `/admin/...`.
  - Requests to `/api/admin/*` and `/api/v1/media/*` pass through directly.
  - All admin responses carry `X-Robots-Tag: noindex, nofollow, noarchive`.

> [!IMPORTANT]
> **Security Invariant:** Subdomain routing in `proxy.js` never acts as the security boundary. Both `frontend/app/admin/(dashboard)/layout.js` (SSR check via `/api/v1/admin/me`) and every route on `backend/` (`authenticateStaff` + `requirePermission`) enforce authorization independently regardless of hostname (`solace.in/admin` vs `admin.solace.in` vs `*.workers.dev`). Untrusted `CF-Access-Jwt-Assertion` or `x-solace-*` headers are stripped at the Next.js proxy boundary.

## 2. Same-Origin Allowlisted Admin API Proxy

Admin client components communicate exclusively with `/api/admin/*` ([`frontend/app/api/admin/[...path]/route.js`](../../frontend/app/api/admin/[...path]/route.js)):

- **Explicit Allowlist:** Only pre-approved paths matching documented `/api/v1/admin/*` endpoints (auth, overview, tours, destinations, media, cms, enquiries, promotions, users, audit-logs, settings) are forwarded; unknown paths return `404`.
- **CSRF Verification:** Every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) verifies that `Origin` (or `Referer`) matches the effective host (`X-Forwarded-Host` / `Host`).
- **Host-Only Cookies:** Backend `solace_session` `Set-Cookie` headers have any explicit `Domain=` stripped so cookies bind strictly as host-only cookies on `admin.solace.in` (or `localhost`), `HttpOnly`, `SameSite=Lax`.
- **No Frontend Secrets:** `backendFetch` communicates over the `SOLACE_API` Cloudflare Worker service binding in production or `http://127.0.0.1:8787` in local development. No `.env*` files or credentials exist in `frontend/`.

## 3. Authenticated Draft Preview & Cache Refresh

- **Draft Preview (`/api/admin/preview`):**
  1. Verifies the caller's cookie against `/api/v1/admin/me` (`401` if unauthenticated).
  2. Enables Next.js Draft Mode (`(await draftMode()).enable()`).
  3. Redirects safely to a validated relative path (`/` or `/{slug}` or `/tours/...`) with `?preview=1`.
  4. When `draftMode().isEnabled` is true, SSR loaders fetch unpublished draft revisions (`no-store`) and mark metadata `noindex, nofollow`, displaying an "Exit preview" bar (`?exit=1`).
- **Cache Revalidation (`/api/admin/revalidate`):**
  - After publishing a tour, page, template, appearance update, or setting, the Admin UI calls `POST /api/admin/revalidate`, which verifies the active staff session and calls `revalidateTag("cms", "max")`, `revalidateTag("catalogue", "max")`, `revalidateTag("site-config", "max")`, and `revalidatePath("/", "layout")`.

## 4. External Cloudflare Dashboard Prerequisites

To expose `admin.solace.in` in production without changing application code:
1. In **Cloudflare DNS** for `solace.in`, add a proxied **Custom Domain** (Workers & Pages -> frontend Worker -> Settings -> Domains & Routes -> Add Custom Domain) for `admin.solace.in`.
2. In **Backend Worker Secrets / Vars** (`backend/wrangler.jsonc` `[env.production]` / Secrets), include `https://admin.solace.in` and `https://solace.in` in `ALLOWED_ORIGINS`.
3. Enable `ADMIN_AUTH_ENABLED = "true"` (and optionally configure Cloudflare Zero Trust Access for `admin.solace.in` as an extra layer) once initial staff passwords are set via `npm run auth:set-password -- <email> <password> --production` or the **Staff Users** admin screen.
4. Apply migration `0004_cms_documents_revisions_redirects.sql` and run `npm run cms:import -- --production` inside `backend/` before opening the production admin panel.
