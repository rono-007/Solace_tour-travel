# Solace frontend

Run `npm ci` and `npm run dev` from this directory. Run `npm run build` for a production check.

## Configuration

Set environment values in `frontend/.env.local` or in the frontend hosting configuration.

| Variable | Default | Purpose |
| --- | --- | --- |
| CATALOGUE_SOURCE | local | Use bundled sample itineraries, or set to api to read the catalogue API. |
| API_BASE_URL | unset | Origin of the future Hono service, such as http://localhost:8787. |
| WHATSAPP_NUMBER | unset | Agency recipient in international format, digits only. Missing or invalid values disable direct WhatsApp links. |
| SITE_URL | unset | Public site origin for absolute canonical URLs and sitemap entries. |
| MEDIA_ORIGIN | unset | Approved HTTPS asset URL prefix. Rebuild after changing it. |

Local mode provides sample itineraries for Bali, Sikkim, Europe and Maldives, including two Europe durations. These are draft planning suggestions requiring agency review. No offers are invented in local mode. Local WhatsApp drafts work when a recipient is configured. Email submission requires the connected API.

## API integration

The server catalogue reader uses the document's `/api/v1/tour-types` and nested destination/plan endpoints. Responses use `{ data }`. Full plans include itinerary, inclusions, exclusions, themeKey and canonicalPath. Plan list records should also include canonicalPath for sitemap deduplication.

The homepage offer response uses `{ id, revision, headline, message, expiresAt, planPath }` inside data, or null. expiresAt is an ISO timestamp or UTC epoch seconds. planPath is a complete relative itinerary URL.

The same-origin enquiry route allows only whatsapp and email. API mode forwards tour requests. Flight and hotel requests use the API when configured. Local mode can prepare WhatsApp drafts without an API. Email always requires the API and forwards the browser's stable Idempotency-Key. Backend validation, persistence, email delivery and rate limits belong to the connected service.

API empty lists and 404s are authoritative. Other catalogue failures render the retry screen. Offer failures are optional. Remote media must match MEDIA_ORIGIN, with bundled imagery used for missing or failed images.

The flight, stay, coastal walk and sunset images are AI-generated editorial illustrations created for the homepage. They do not depict a particular bookable property or verified guest.
