# Neon Object Storage & Media Hardening

Solace uses **Neon Object Storage** via its S3-compatible endpoint (`@aws-sdk/client-s3`, `forcePathStyle: true`) exclusively for image binaries. Storage configuration lives strictly in backend Worker secrets (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET`, `MEDIA_KEY_PREFIX`).

> [!IMPORTANT]
> Do not use Neon CLI (`neonctl`, `neon init`, `neon deploy`) and do not store image binaries or base64 payloads inside Cloudflare D1.

## 1. Key Isolation & Non-Enumeration

Every uploaded or replaced asset receives an independent UUID (`mediaId`) and a unique immutable version UUID segment prefixed by environment (`MEDIA_KEY_PREFIX`):

```text
{envPrefix}/tours/{media-uuid}/{variant-uuid}-cover.{ext}
{envPrefix}/tours/{media-uuid}/gallery/{variant-uuid}.{ext}
{envPrefix}/destinations/{media-uuid}/{variant-uuid}-cover.{ext}
{envPrefix}/promotions/{media-uuid}/{variant-uuid}-banner.{ext}
```

- Public image delivery URLs (`/api/v1/media/{media-uuid}?v={version}`) expose only the independent `media-uuid` and never reveal internal `tour_packages.id` or `destinations.id`.
- Separating `dev/`, `staging/`, and `prod/` prefixes prevents non-production uploads or deletes from affecting live production assets in shared buckets.

## 2. Upload Validation & Binary Metadata Removal

Implemented in [validation.ts](../../src/services/storage/validation.ts):

- **Size Bounds:** `64 bytes` minimum, `5 MiB` maximum (`MAX_IMAGE_BYTES`), also enforced at HTTP ingress via streamed `bodyLimitMiddleware`.
- **Format Allowlist & Magic Bytes:** Verifies actual file header signatures against `image/jpeg`, `image/png`, `image/webp`, and `image/avif` and rejects declared MIME mismatches or HTML/SVG/XML script smuggling payloads.
- **Dimension & Decompression-Bomb Guard:** Maximum `8000 × 8000` (`MAX_IMAGE_DIMENSION`) and maximum `40,000,000` total decoded pixels (`MAX_IMAGE_PIXELS`).
- **Pure-TypeScript Metadata Stripping (`stripImageMetadata`):** Strips EXIF (`APP1`), XMP/IPTC/comment segments (`APP13`, `COM`) from JPEG, ancillary text/time/profile chunks (`tEXt`, `zTXt`, `iTXt`, `eXIf`, `tIME`) from PNG, and `EXIF`/`XMP ` chunks from WebP RIFF containers before writing to Neon S3. *(Note: AVIF `Exif`/`meta` stripping inside ISO BMFF box trees is flagged as a residual risk below because Cloudflare Workers lack native AVIF/libvips transcoding.)*

## 3. Atomic Replacement & Orphan Cleanup

Sequence in [media/service.ts](../../src/modules/media/service.ts):

1. Validate bytes and strip metadata into a clean buffer.
2. Upload new object under a **brand new immutable object key** (`AbortSignal.timeout(10000)`).
3. Verify object persistence with `HeadObjectCommand` (`confirmImageObject`).
4. Conditionally update D1 `media_assets` with optimistic concurrency check (`WHERE id = ? AND version = ?`), incrementing `version` and updating `url` to `/api/v1/media/{id}?v={nextVersion}`.
5. If D1 update throws or conflicts, immediately delete the newly uploaded orphaned S3 object before returning error (`409` or `500`), leaving the old valid asset intact.
6. After D1 confirms the update, delete the old S3 key; if old deletion fails transiently, enqueue a record in `media_cleanup_jobs` so `scheduled()` retries cleanly via `processMediaCleanupBatch`.

## 4. Access Controls & Caching

- The Neon S3 bucket stays private (`x-amz-acl` not public-read); all reads flow through `GET /api/v1/media/:id`.
- Draft or soft-deleted media assets return `404` on the public endpoint.
- Responses include `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.
- Requests matching the current version (`/api/v1/media/{id}?v={version}`) receive `Cache-Control: public, max-age=31536000, immutable`; unversioned requests receive `public, max-age=300` so replacements remain fresh.

## 5. Residual Risks

- Pure-TypeScript `stripImageMetadata` parses and strips PNG/JPEG/WebP metadata chunks reliably in V8 isolates, whereas AVIF BMFF metadata sanitization is incomplete without a native Rust/Wasm image decoder (cloud-level Cloudflare Images/Transformations or avoiding untrusted AVIF metadata is recommended if staff upload raw smartphone AVIF files).
