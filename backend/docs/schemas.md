# Solace Backend — JSON Schemas & API Contracts

The complete OpenAPI 3.1 + JSON Schema specification for every request, response, security scheme, and error envelope is generated automatically into [`openapi.json`](./openapi.json) via:

```bash
npm run docs:openapi
```

When running the Worker, live JSON and interactive API documentation are available at:
- `GET /api/v1/openapi.json`
- `GET /api/v1/docs`

---

## 1. Response Envelopes

All JSON API responses follow the existing frontend-compatible envelope:

```json
{
  "data": {},
  "meta": {}
}
```

Error responses return:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error summary.",
    "fields": {
      "fieldName": ["Validation detail"]
    }
  },
  "requestId": "uuid"
}
```

---

## 2. Media Reference Schema (`media_assets`)

Image files are stored exclusively in Neon Object Storage (`AWS_ENDPOINT_URL_S3`). Cloudflare D1 stores metadata and independent media identifiers (`/api/v1/media/{media-uuid}`) without exposing internal tour package UUIDs:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "MediaReference",
  "type": "object",
  "required": ["objectKey", "url", "mimeType", "sizeBytes", "width", "height", "focalX", "focalY"],
  "properties": {
    "objectKey": {
      "type": "string",
      "pattern": "^(tours|destinations|promotions)/[a-zA-Z0-9-]+/(cover|banner|gallery/[a-zA-Z0-9-]+)\\.(jpg|png|webp|avif)$"
    },
    "url": {
      "type": "string",
      "description": "Public delivery path (/api/v1/media/{media-uuid}) or bundled /assets/*.webp path."
    },
    "alt": { "type": "string", "maxLength": 240 },
    "mimeType": {
      "type": "string",
      "enum": ["image/jpeg", "image/png", "image/webp", "image/avif"]
    },
    "sizeBytes": { "type": "integer", "minimum": 64, "maximum": 5242880 },
    "width": { "type": "integer", "minimum": 1, "maximum": 8000 },
    "height": { "type": "integer", "minimum": 1, "maximum": 8000 },
    "focalX": { "type": "number", "minimum": 0, "maximum": 1 },
    "focalY": { "type": "number", "minimum": 0, "maximum": 1 }
  }
}
```

---

## 3. Tour Package JSON Columns (`tour_packages`)

### `itinerary_json`

Consecutive days from `1..N` (`N <= days`; publishing requires `N === days`):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "TourItinerary",
  "type": "array",
  "maxItems": 60,
  "items": {
    "type": "object",
    "required": ["day", "title", "description"],
    "properties": {
      "day": { "type": "integer", "minimum": 1, "maximum": 60 },
      "title": { "type": "string", "minLength": 1, "maxLength": 120 },
      "description": { "type": "string", "minLength": 1, "maxLength": 1500 }
    }
  }
}
```

### `traveller_rules_json`

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "TravellerRules",
  "type": "object",
  "required": ["adultsMin", "childrenAllowed", "infantsAllowed"],
  "properties": {
    "adultsMin": { "type": "integer", "minimum": 1, "maximum": 50 },
    "childrenAllowed": { "type": "boolean" },
    "infantsAllowed": { "type": "boolean" },
    "childMaxAge": { "type": "integer", "minimum": 1, "maximum": 17 },
    "infantMaxAge": { "type": "integer", "minimum": 0, "maximum": 5 }
  }
}
```

### `gallery_json`

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "TourGallery",
  "type": "array",
  "maxItems": 20,
  "items": {
    "type": "object",
    "required": ["mediaId", "alt", "focalX", "focalY"],
    "properties": {
      "mediaId": { "type": "string", "format": "uuid" },
      "alt": { "type": "string", "maxLength": 240 },
      "focalX": { "type": "number", "minimum": 0, "maximum": 1 },
      "focalY": { "type": "number", "minimum": 0, "maximum": 1 }
    }
  }
}
```

---

## 4. Public Enquiry Request Payloads (`/api/v1/enquiries/:channel`)

Matches the frontend `tour`, `flight`, and `hotel` enquiry forms (`contactEmail` is required when `channel === "email"`):

- **`service: "tour"`**: `name?`, `type?`, `destination?`, `plan?`, `destinationRequest?` (required if tuple absent), `checkIn?`, `checkOut?`, `preferredDate?`, `travellers` (`1..50`), `children?` (`0..50`), `infants?` (`0..20`), `hotelCategory?` (`"3 Star" | "4 Star" | "5 Star"`), `flightNeeded?`, `flightOrigin?`, `notes?`, `contactEmail?`, `turnstileToken?`.
- **`service: "flight"`**: `origin`, `destination`, `tripType` (`"round-trip" | "one-way"`), `departureDate`, `returnDate?` (required if `round-trip`), `passengers` (`1..50`), `cabin?`, `notes?`, `contactEmail?`, `turnstileToken?`.
- **`service: "hotel"`**: `destination`, `checkIn`, `checkOut`, `guests` (`1..50`), `rooms` (`1..50`), `preference?`, `notes?`, `contactEmail?`, `turnstileToken?`.
