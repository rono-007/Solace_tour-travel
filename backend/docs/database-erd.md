# Solace Backend — Database Relationship Diagram (Cloudflare D1)

All relational, catalogue, RBAC, enquiry, outbox, audit, analytics, and settings data lives in **Cloudflare D1** (`DB` binding). Image binaries are stored exclusively in **Neon Object Storage** (`AWS_ENDPOINT_URL_S3`), referenced in D1 via `media_assets`.

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : granted_by
    roles ||--o{ users : assigned_to

    users ||--o{ media_assets : uploads
    users ||--o{ enquiries : assigned_to
    users ||--o{ enquiry_notes : authors
    users ||--o{ audit_logs : performs
    users ||--o{ site_settings : updates

    media_assets ||--o{ destinations : covers
    media_assets ||--o{ tour_packages : covers
    media_assets ||--o{ special_packages : banners

    destinations ||--o{ tour_packages : contains
    tour_packages ||--o{ package_categories : belongs_to
    tour_categories ||--o{ package_categories : groups

    tour_packages ||--o{ special_packages : featured_in
    tour_categories ||--o{ special_packages : targets

    tour_packages ||--o{ enquiries : referenced_by
    enquiries ||--o| email_outbox : queues
    email_outbox ||--o{ email_outbox_events : records
    enquiries ||--o{ enquiry_notes : annotated_with
    media_assets ||--o{ media_cleanup_jobs : queues_cleanup
```

## Table Summary (19 Tables)

| Domain | Tables | Notes |
| --- | --- | --- |
| Identity & RBAC | `roles`, `permissions`, `role_permissions`, `users` | Default-deny 5-role hierarchy (`super_admin`, `admin`, `content_editor`, `enquiry_manager`, `viewer` plus legacy aliases), `cf_subject`, `token_valid_after`, `version` optimistic locking, soft delete on `users`. |
| Media References | `media_assets`, `media_cleanup_jobs` | Stores environment-prefixed Neon S3 `object_key`, versioned delivery `url` (`/api/v1/media/{id}?v=N`), dimensions, focal points, `status`, plus failed-deletion cleanup retry jobs (`media_cleanup_jobs`). No image binaries in D1. |
| Tour Catalogue | `destinations`, `tour_categories`, `tour_packages`, `package_categories` | Normalized SEO slugs, classification (`domestic`/`international`), tour format (`private`/`shared`), independent per-enquiry vs departure minimums, JSON columns for daily itinerary, inclusions, exclusions, traveller rules, gallery refs, and additional info. |
| Promotions | `special_packages` | Scheduled promotional banners (`homepage`) with `revision`, `priority`, `enabled`, `starts_at`, `ends_at`. |
| Enquiries & Delivery | `enquiries`, `enquiry_notes`, `email_outbox`, `email_outbox_events` | Unique `idempotency_key` + `payload_hash`, `retention_expires_at`, atomic `DB.batch` insert, outbox lease recovery columns (`processing_started_at`, `lease_until`, `attempt_count`, `next_attempt_at`), and immutable `email_outbox_events` attempt history. WhatsApp drafts do not persist personal enquiry rows. |
| Governance & Telemetry | `analytics_events`, `audit_logs`, `rate_limit_buckets`, `site_settings` | Non-PII traffic events, append-only immutable staff/security audit log (`actor_role`, `result`, `ip_hash`, `request_id`), distributed D1 rate-limit counters, and public/private runtime settings (`whatsapp_number`, etc.). |
