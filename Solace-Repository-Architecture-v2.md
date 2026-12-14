add# Solace Tours & Travels · Repository architecture

Reviewed [rono-007/Solace_tour-travel](https://github.com/rono-007/Solace_tour-travel) on `main` at commit [`cf5d6df`](https://github.com/rono-007/Solace_tour-travel/commit/cf5d6df0d8b6f1e4f5aee97e6cb0199acaa1e7b8). This is a source review. The target architecture below keeps the existing `frontend/` and `backend/` folders as independent npm applications.

## 1. Current implementation

| Area | Source evidence | Behaviour today |
| --- | --- | --- |
| Frontend runtime | [frontend/package.json](https://github.com/rono-007/Solace_tour-travel/blob/cf5d6df/frontend/package.json) | Next.js 16.5.0, React 19.3.1 and JavaScript App Router. npm scripts cover dev, build and start. |
| Entry points | `frontend/app/layout.js`, `frontend/app/page.js` | Global CSS, static metadata, hero image preload, and `WHATSAPP_NUMBER` passed into the homepage. |
| Homepage | [frontend/app/travel-site.js](https://github.com/rono-007/Solace_tour-travel/blob/cf5d6df/frontend/app/travel-site.js) | One Client Component owns navigation, trip finder, reveal animations, four hardcoded destinations, category filters and the enquiry preview. |
| Public assets | `frontend/public/assets/` | Hero and destination WebP files, local fonts and SVG icons. |
| Tour discovery | `places`, `journeys` and `showPackages()` in the homepage | Search matches destination or category. Cards represent destinations. Date and traveller count feed the enquiry draft. |
| WhatsApp | `whatsapp()` and `openPreview()` in the homepage | The browser URL-encodes an editable message and links to `wa.me`. A missing business number currently produces a URL without a recipient. |
| Backend | `backend/.gitkeep` | Placeholder folder. The reviewed commit contains no API, database setup, email delivery, flight or hotel route, or first-visit offer logic. |

GitHub reported the repository as **public** during this review. For a private client codebase, change repository visibility before adding client material. Put deployment secrets in environment configuration.

## 2. Target system

Solace is an enquiry-based catalogue for tour packages, flights and hotels. Tours have browsable itineraries. Flights and hotels have requirements forms. Prices, availability and booking confirmation are handled by Solace in conversation. Keep the existing homepage design and assets as the starting point for the integration.

Use Next.js App Router in `frontend/` and Hono with TypeScript in `backend/`. Keep existing JavaScript frontend modules unless a migration is wanted. Cloudflare Workers, D1 and Resend are proposed deployment choices. The email recipient is assumed to be the Solace operations inbox.

```mermaid
flowchart LR
  B["Visitor browser"] --> W["Next.js site"]
  W --> A["Hono API"]
  A --> D["D1 catalogue and email outbox"]
  A --> E["Email provider"]
  B --> M["WhatsApp Business chat"]
```

Next.js owns pages, SEO, interaction state and the WhatsApp link UI. Hono owns catalogue rules, input validation, WhatsApp message formatting and email submission. Database credentials and email provider keys stay in the API Worker. Server Components fetch public catalogue data on the server and pass serializable records into interactive components. Interactive forms send requests to a small same-origin Next.js route that forwards to Hono. Keep this adapter thin and use an explicit allowlist of paths so it cannot relay arbitrary requests.

## 3. Target file structure

```text
Solace_tour-travel/
├── frontend/
│   ├── app/
│   │   ├── layout.js
│   │   ├── page.js
│   │   ├── globals.css
│   │   ├── tours/[type]/page.js
│   │   ├── tours/[type]/[destination]/page.js
│   │   ├── tours/[type]/[destination]/[plan]/page.js
│   │   ├── flights/page.js
│   │   ├── hotels/page.js
│   │   ├── api/enquiries/[channel]/route.js
│   │   ├── sitemap.js
│   │   └── robots.js
│   ├── components/                # Site header, footer, icon and other shared UI
│   ├── features/
│   │   ├── home/                  # Hero, trip finder and popular destinations
│   │   ├── tours/                 # Destination cards, plan cards and itinerary
│   │   ├── enquiries/             # Tour, flight and hotel forms
│   │   └── promotions/            # First-visit offer toast
│   ├── lib/api.server.js          # Server-only Hono client
│   ├── public/assets/
│   ├── package.json
│   └── package-lock.json
└── backend/
    ├── src/
    │   ├── index.ts               # Worker fetch and scheduled entry points
    │   ├── app.ts                 # Hono app, middleware and route mounting
    │   ├── env.ts                 # Worker binding and config types
    │   ├── modules/
    │   │   ├── catalogue/         # Routes, validation and SQL for tours
    │   │   ├── promotions/        # Active special package selection
    │   │   └── enquiries/         # Validation, WhatsApp links and email intake
    │   ├── email/                 # Provider adapter and outbox delivery
    │   └── middleware/            # Error response, request IDs and rate limits
    ├── migrations/
    ├── seeds/
    ├── package.json
    ├── package-lock.json
    └── wrangler.jsonc
```

Within each Hono module, start with `routes.ts` and add `service.ts` for business rules or `repository.ts` for SQL as needed. Keep Hono request schemas next to their modules. Maintain versioned endpoint shapes and response examples in the API documentation. The frontend imports its API client locally and communicates with Hono over HTTP or a Worker service binding. Each app owns its own scripts and lockfile.

### Migrate the existing homepage in place

| Existing code | Integration step |
| --- | --- |
| `app/page.js` | Keep the server entry and hero preload. Read the local catalogue first. After cutover, load homepage catalogue and active offer data there. Handle catalogue and offer failures independently. |
| `places` in `travel-site.js` | Extract the current destinations into the local catalogue first. Publish the same slugs and equivalent content to Hono for the cutover. A destination card needs a valid category in its URL. |
| `journeys` and local category filters | Keep the visual categories and point navigation at `/tours/[type]`. Display names come from Hono. Homepage filter state remains a client concern. |
| `dateText` and `adults` | Keep the formatted date as display text and carry the raw ISO date and traveller count separately into the enquiry. |
| `openPreview()` and editable textarea | Pass a real plan ID or type/destination/plan slug tuple. Request the chat draft, let the visitor edit it, then render the final link from the edited message and the configured recipient. |
| `app/globals.css` and `public/assets/` | Preserve the design during integration. Move component styles only where extracting a component improves readability. |

### Phase 1 · Local content and images

Move the existing destination data into `frontend/features/tours/catalogue.fallback.js`. Reuse the bundled Bali, Sikkim, Europe and Maldives photos in `frontend/public/assets/`. Add local destination descriptions and draft plan descriptions, day counts, inclusions and itinerary entries using the response shape below. Reuse the existing destination photo as the plan hero until dedicated images are available. For any additional stock assets, capture attribution and commercial-use terms alongside the asset. Use stable slugs for the type, destination and plan from the outset.

Create `frontend/features/tours/catalogue.server.js` as the single read interface used by homepage, destination and plan pages. Give it a server-only `CATALOGUE_SOURCE=local|api` setting. Local mode reads the hardcoded catalogue even with Hono offline. API mode uses Hono as the source for publication, text and photos. The page components receive the same view model in both modes. Seed and compare the slug mappings in staging before flipping the setting. During a timeout or upstream error, show a retry state. For a published record whose photo is null or fails to load, use a bundled placeholder in the same frame. Honour authoritative empty results and 404 responses so an archived package never reappears from the sample data.

### Media layout contract

| Surface | Frame | Behaviour |
| --- | --- | --- |
| Homepage and destination cards | Preserve the existing card container and its breakpoint sizing from `frontend/app/globals.css`. | Use the same card and image wrapper for either content source. |
| Plan list cards | Reuse the existing photo card frame. | Keep card title, duration and summary in normal document flow below the image. |
| Plan detail hero | Proposed 16:7 desktop and 4:3 mobile. | Reserve the frame before decoding. Keep the title and introductory description in their own content block. |

Give each frame an aspect ratio or reserved height, `position: relative`, clipped overflow and a shared border radius. Use `next/image` with `fill`, accurate responsive `sizes`, and `object-fit: cover`. An optional normalized focal point controls `object-position`. Configure a narrow HTTPS image-host allowlist and validate the same host and path prefix in Hono before publishing remote URLs. Keep a fixed fallback frame for broken media. Let cards and containers shrink with `min-width: 0`. Allow long text to wrap, and clamp card summaries only. Let the full detail description flow naturally. The API publishes asset metadata and cannot specify rendered frame dimensions. Compare local and remote content at 390, 768 and 1440 px with landscape, portrait and broken images, plus long titles and descriptions.

### Plan-only visual themes

Render the plan detail route under a wrapper such as `<main className={styles.plan} data-theme={plan.themeKey}>` using a route-level CSS module. Resolve the theme on the server before the first paint. Keep the global header, footer and base colours outside this wrapper. Route navigation removes the wrapper, which restores the original Solace palette on browser Back, the in-page **Back to plans** link and direct navigation to any other screen. The Back to plans link should route to the current type and destination even on a direct entry. Store no global theme state and write no theme preferences to cookies or local storage.

| Theme key | Suggested use | Local surface treatment |
| --- | --- | --- |
| `solace` | Default | Warm ivory fading into a faint fern tint. Green headings. |
| `alpine` | Sikkim and mountain routes | Cool fog at the hero edge fading into ivory. Deep pine typography. |
| `lagoon` | Maldives | Muted sea-glass wash at one edge, with warm ivory through the content column. |
| `terracotta` | Bali and warm cultural routes | Light clay and sand around the introduction. Deep olive text. |
| `heritage` | Europe city itineraries | Faint limestone and warm grey with a restrained bronze detail colour. |

Use a broad, low-contrast gradient on the introductory surface and solid reading surfaces for the itinerary. Let the cover photograph carry saturated colour. Use the accent sparingly on itinerary rules, metadata or small details. Map a validated theme key to frontend CSS tokens, with `solace` as the fallback for unsupported or missing data. Assign a key per plan during content entry so two plans for the same destination can feel different. Check text, links and focus indicators against the lightest and darkest points. Keep any entry transition short and respect reduced motion.

## 4. Catalogue and data model

| Table | Fields and rules |
| --- | --- |
| `tour_types` | ID, unique slug, label and display order. Seed `domestic`, `international`, `honeymoon`, `group`. |
| `destinations` | ID, unique slug, name, region, summary, cover image URL, image alt text and publish status. |
| `tour_plans` | ID, destination ID, slug, title, days, nights, summary, itinerary, inclusions, exclusions, media and draft/published/archived status. Unique on destination ID and plan slug. |
| `plan_types` | Composite key on plan ID and type ID. Allows one Bali plan to appear under both International and Honeymoon. |
| `special_packages` | ID, revision, plan ID and type ID, headline, short copy, priority, enabled flag, start and end timestamps. The linked plan must belong to that type. |
| `email_enquiries` | ID, validated request data, contact email, submission timestamp, unique idempotency key and a hash of the request body. |
| `email_outbox` | Unique enquiry ID, delivery state, attempt count, next attempt, lease expiry, provider message ID and last error code. |

A destination appears under a type when it has at least one published plan mapped to that type. Keep each itinerary variant as its own plan, for example `europe-highlights-7-days` and `grand-europe-12-days`. Store itinerary days as an ordered array of entries with day number, title and description. Search existing plan data for destination and duration. Carry preferred dates and traveller counts into the enquiry because Solace confirms availability separately.

Add foreign keys and indexes on type-to-plan lookup, destination-to-plan lookup and due email jobs. Store travel dates as `YYYY-MM-DD` and operational timestamps in UTC. Manage content through reviewed seed or import scripts at launch, with a CMS or admin panel as a separate follow-on if the client needs self-service editing.

### D1 catalogue migration

Keep the following shape in `backend/migrations/0001_catalogue.sql`. IDs are stable application identifiers. Validate structured JSON against the API schemas on import and publish. Whitelist asset URLs at the application boundary. Manage photos through an approved media host and store references in D1.

```sql
CREATE TABLE media_assets (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  alt TEXT NOT NULL CHECK (length(trim(alt)) > 0),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  focal_x REAL NOT NULL DEFAULT 0.5 CHECK (focal_x BETWEEN 0 AND 1),
  focal_y REAL NOT NULL DEFAULT 0.5 CHECK (focal_y BETWEEN 0 AND 1)
);

CREATE TABLE tour_types (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug IN ('domestic','international','honeymoon','group')),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE destinations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_image_id TEXT REFERENCES media_assets(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived'))
);

CREATE TABLE tour_plans (
  id TEXT PRIMARY KEY,
  destination_id TEXT NOT NULL REFERENCES destinations(id),
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  days INTEGER NOT NULL CHECK (days > 0),
  nights INTEGER NOT NULL CHECK (nights >= 0 AND nights <= days),
  cover_image_id TEXT REFERENCES media_assets(id),
  theme_key TEXT NOT NULL DEFAULT 'solace'
    CHECK (theme_key IN ('solace','alpine','lagoon','terracotta','heritage')),
  itinerary_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(itinerary_json)),
  inclusions_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(inclusions_json)),
  exclusions_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(exclusions_json)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  UNIQUE (destination_id, slug)
);

CREATE TABLE plan_types (
  plan_id TEXT NOT NULL REFERENCES tour_plans(id),
  type_id TEXT NOT NULL REFERENCES tour_types(id),
  PRIMARY KEY (plan_id, type_id)
);

CREATE TABLE special_packages (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  plan_id TEXT NOT NULL,
  type_id TEXT NOT NULL,
  headline TEXT NOT NULL,
  message TEXT NOT NULL,
  placement TEXT NOT NULL DEFAULT 'homepage',
  priority INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  FOREIGN KEY (plan_id, type_id) REFERENCES plan_types(plan_id, type_id)
);

CREATE INDEX plan_types_by_type ON plan_types(type_id, plan_id);
CREATE INDEX tour_plans_by_destination ON tour_plans(destination_id, status, days);
CREATE INDEX special_packages_by_placement ON special_packages(placement, enabled, starts_at, ends_at);
```

Offer timestamps are UTC epoch seconds. Each itinerary entry is `{ day, title, description }`. Require consecutive day numbers and an itinerary length matching the plan duration at publish time. Inclusions and exclusions are arrays of short plain-text strings. The media response is `{ url, alt, width, height, focalX, focalY }` or null. Bundled images use frontend-local URLs. Stored backend URLs use the approved media host.

For the email fallback, keep a separate migration. Use a unique `idempotency_key` on `email_enquiries` and a unique foreign key `enquiry_id` on `email_outbox`. The outbox tracks `pending|processing|sent|failed`, `attempt_count`, `next_attempt_at`, `lease_until`, `lease_token`, `provider_message_id` and `last_error_code`. Index `(state, next_attempt_at)` for due work.

## 5. API contract

All paths below are under `/api/v1` in Hono. Public reads expose published content. Return JSON as `{ data, meta? }` or `{ error: { code, message, fields? }, requestId }`.

| Method and path | Return and behaviour |
| --- | --- |
| `GET /tour-types` | Four tour types with labels, slugs and sort order. |
| `GET /tour-types/:type/destinations` | Destination cards and published plan counts for the selected type. |
| `GET /tour-types/:type/destinations/:destination/plans` | Matching plan cards with slug, title, duration, summary and cover image. Optional duration filter. |
| `GET /tour-types/:type/destinations/:destination/plans/:plan` | Full itinerary, inclusions, exclusions, images and duration. Check the complete type–destination–plan relationship. |
| `GET /special-packages?placement=homepage` | One active offer or `data: null`. Include ID, revision, headline, message, expiry and linked plan path. |
| `POST /enquiries/whatsapp` | Validate the enquiry and return `{ businessNumber, url, message }`. The request creates the chat draft and has no database write. |
| `POST /enquiries/email` | Explicit email fallback. Persist the enquiry and staff email job, then return `202` with enquiry ID and status `queued`. |
| `GET /health` | Small health response for deployment checks. |

Return `404` for unknown parents, unpublished detail pages or invalid combinations. Use `200` and an empty array for a valid collection with zero matching records. Use `400` for malformed input, `422` for field validation, `409` for reuse of an email idempotency key with different data, and `429` with `Retry-After` for rate limits. Add cursor pagination with a capped page size when collections are large enough to need it.

### Hono route logic

Validate type, destination and plan slugs and optional duration filters before SQL. Keep user inputs in bound parameters. Format response DTOs explicitly so SQL rows and unpublished data stay internal.

| Route | Read or write logic |
| --- | --- |
| Tour type list | Read seeded types ordered by display order and slug. |
| Destinations by type | Resolve the type. Join `plan_types`, published plans and published destinations. Group by destination and count matching plans. Return destination summary and cover metadata. |
| Plans by destination | Resolve the category and published destination, then join through `plan_types`. Order by duration and slug. Apply any duration filter only after validating the category–destination relationship. |
| Plan detail | Match all three slugs in the same published join. Return title, description, duration, day-by-day itinerary, inclusions, exclusions, cover metadata and `themeKey`. |
| Homepage offer | Join the same published pair and require `starts_at <= now < ends_at`. Sort by priority descending and then ID ascending. Return at most one result with the complete itinerary route. |
| WhatsApp draft | Validate service-specific fields, resolve selected plan details from the published catalogue and format the message against the configured recipient. Return the draft link with `Cache-Control: no-store`. |
| Email fallback | Validate fields and check idempotency. Insert the enquiry and outbox row atomically. On a concurrent duplicate, reload by key and compare the request hash before returning the existing record or a conflict. |

A known published destination with no matching plan in that category has no category page and returns `404`. A valid category–destination collection filtered down to zero plans returns `200` with an empty array. Direct plan URLs must resolve through the same category join as links generated from cards.

### Example catalogue response

```http
GET /api/v1/tour-types/international/destinations/europe/plans
```

```json
{
  "data": [
    {
      "slug": "europe-highlights-7-days",
      "title": "Europe Highlights",
      "days": 7,
      "nights": 6,
      "summary": "A week across selected European cities.",
      "coverImage": null
    },
    {
      "slug": "grand-europe-12-days",
      "title": "Grand Europe",
      "days": 12,
      "nights": 11,
      "summary": "A longer itinerary with more time between stops.",
      "coverImage": null
    }
  ]
}
```

Sample content for development. A cover image, when present, contains a URL and alt text.

### Enquiry schema

The shared schema uses `service` as the discriminator. The selected package supplies structured context to either channel.

| Service | Inputs |
| --- | --- |
| `tour` | Either the type, destination and plan slugs or a custom destination request. Optional preferred date and required traveller count. |
| `flight` | Origin, destination, trip type, departure date, return date for round trips, and passenger count. Cabin preference is optional. |
| `hotel` | Destination, check-in, check-out, guest count and room count. Property or area preference is optional. |

Keep the existing direct WhatsApp link for the general header CTA. Validate the configured business number before publishing that link. In local development without a number, render the CTA in a disabled state with clear feedback. The structured forms use the applicable schema and accept short optional notes. Validate date order, counts and text lengths in Hono. Resolve plan names from the database. Keep field names and validation identical across the WhatsApp and email entry points. Require a contact email for the explicit email fallback only.

## 6. WhatsApp Business handoff

Use the label **Continue on WhatsApp**. On submit, Next.js requests a draft from Hono. Return the configured recipient, message and initial URL. Show an editable preview with a direct link built from the current draft. The final click opens that link in the same tab. If Hono cannot generate the draft, offer a plain **Open WhatsApp** link and keep the entered details on screen so the visitor can copy them. Hono builds the message from validated fields and uses the agency’s business number from configuration, in international format with digits only.

```ts
const url = `https://wa.me/${businessNumber}?text=${encodeURIComponent(message)}`
```

Example message shown in the chat composer:

> Hi Solace! I'd like to enquire about Europe Highlights (7 days).  
> Preferred departure: 15 May 2027  
> Travellers: 2 adults  
> Could you share the itinerary and availability?

The visitor can edit the draft and press **Send** inside WhatsApp. Click-to-chat uses a normal link and works without a WhatsApp Business Platform API integration. The website can measure that it handed off the link. Message sending and delivery are outside that signal. Keep raw drafts and contact details out of analytics and logs.

## 7. Email notification flow

WhatsApp stays the main channel. As a launch assumption, the email endpoint powers a separately labelled **Send by email** fallback and notifies the Solace operations team. The user sees “Enquiry received” after the request is stored. This status refers to site acceptance. Record delivery separately.

1. Next.js sends an `Idempotency-Key` generated once per submission attempt. Hono validates the contact email, checks the rate limit and writes the enquiry plus outbox job in one D1 batch transaction.
2. A scheduled Worker claims due jobs with an atomic conditional update and a short lease. Use the enquiry ID as a stable Resend idempotency key. Guard job completion with the lease token so an expired worker cannot overwrite a newer attempt. Set From to a verified agency domain and use the visitor’s address as Reply-To. Build the body from escaped form inputs. Recipients come from configuration.
3. Store the provider ID on acceptance. Retry timeouts, throttling and transient failures with backoff within the provider’s idempotency window. Mark permanent failures or exhausted jobs for manual review. Look up ambiguous sends before any manual retry beyond that window.

If the business wants staff email alerts alongside WhatsApp, make that an explicit enquiry submission before opening the chat and label the alert as a website enquiry. A chat-open event is distinct from a WhatsApp message sent.

## 8. First-visit special package

On the homepage, render at most one compact offer toast after the main content is ready. Hono selects an enabled offer whose start time has passed, whose end time is in the future and whose linked plan is published in the chosen category. Use highest priority first, with a stable tie-break. Return an empty result when no offer qualifies.

Use `localStorage` keyed by offer ID and revision, recorded when the toast is shown. This means once per offer revision per browser on the visitor’s first eligible homepage visit. If storage is unavailable, use in-memory state for the current page. Let visitors dismiss the toast via a labelled button. Use a polite announcement, keep focus where it is, respect reduced motion, and avoid covering the trip finder or mobile enquiry CTA. The toast’s **View package** action opens the itinerary page. If the offer request fails, the homepage works normally.

## 9. Rendering, deployment and operations

- **Rendering and SEO.** Use Server Components for the homepage sections and catalogue pages. Use Client Components for form controls, navigation state and the toast. Include canonical URLs, sitemap entries for published pages and destination-specific metadata. For identical itineraries listed under multiple categories, link to one canonical plan URL.
- **Caching.** Start with short-lived catalogue caching, for example 60 seconds. Keep special-package responses fresh with `no-store` at launch. Use `no-store` for enquiry requests and responses. Configure timeouts and show a retry state for failed catalogue fetches.
- **Hosting.** Deploy the Next.js app and Hono API as separate Workers from the same private repo. Keep Hono behind a Worker service binding where supported by the chosen Next.js deployment path. Confirm App Router and adapter behaviour in staging under the Workers runtime before production. Use separate staging and production D1 databases, keys and notification recipients.
- **Configuration.** Set the D1 binding, business number, sender, staff inbox and email provider key in the API environment. Keep the provider key in Worker secrets. Use prepared SQL, a bounded JSON body and per-enquiry rate limits. Trust client IP information only from the hosting edge. If rates depend on that IP, forward it through the trusted same-origin adapter. Keep logs to request IDs, status, timing and job IDs. Agree with the agency on enquiry retention.
- **Release.** Run the frontend build from `frontend/` and the Hono type check and Worker build from `backend/` in CI. Add lint checks as each app adopts a lint script. Apply backward-compatible database migrations before deploying routes that rely on them. Deploy Hono before the web app for additive contracts. Seed staging with plans of different durations and a time-limited offer. Document the steps to revert a Worker deployment and replay or inspect an email job.
- **Monitoring.** Track API errors, catalogue latency and failed or overdue email jobs. Track WhatsApp CTA opens as handoffs. Check expired offers and published plan links after content updates.

### Local development and environment

Run `npm ci` and `npm run dev` in `frontend/`. After Hono is scaffolded and a backend lockfile exists, run `npm ci` in `backend/`, apply local D1 migrations, then start the Worker with its proposed `npm run dev` script wrapping Wrangler. Use port 3000 for Next.js and 8787 for Hono. Document the eventual seed command alongside the migrations. Use `API_BASE_URL=http://localhost:8787` on the Next.js server in development. Use a service binding in production if the chosen deployment supports it. A direct API origin needs its own ingress and abuse controls.

| Owner | Setting | Purpose |
| --- | --- | --- |
| Frontend | `API_BASE_URL` or `SOLACE_API` binding | Reach Hono from server code. |
| Frontend | `WHATSAPP_NUMBER` | Existing direct header CTA. Set from the same production business number as Hono. |
| Backend | `DB` binding | D1 catalogue and email outbox. |
| Backend | `WHATSAPP_NUMBER` | Fixed recipient for validated enquiry links. |
| Backend | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TO` | Provider credential, verified sender and operations inbox. |

## 10. Build order and acceptance

| Phase | Done when |
| --- | --- |
| 0. Local catalogue and themed UI | Bundled photos and descriptions render offline. Plan themes work on direct links and disappear on Back. Both image sources pass the same layout checks. |
| 1. Contracts and catalogue | All four tour types work. Each lists eligible destinations. Europe displays multiple itinerary lengths. Invalid or unpublished combinations return 404. |
| 2. Pages and enquiries | Tour, flight and hotel flows prefill the correct editable text in WhatsApp on desktop and mobile. The catalogue and forms display enquiry-oriented actions. |
| 3. Special packages and email | A valid offer appears once per browser and revision, and expired offers stay hidden. Repeating an identical email submission with the same key produces a single outbox job. |
| 4. Staging and launch | Production settings are configured, preview uses test data and recipients, and mobile layout, keyboard operation and API failure states have been checked. |

## References

- [Next.js Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
- [Hono validation](https://hono.dev/docs/guides/validation)
- [WhatsApp Click to Chat](https://faq.whatsapp.com/5913398998672934)
- [Next.js on Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
- [D1 database binding and batch operations](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)
