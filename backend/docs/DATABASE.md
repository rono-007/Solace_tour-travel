# Cloudflare D1 Database Schema & Migrations

Solace uses **Cloudflare D1** (SQLite) managed with **Drizzle ORM** ([src/database/schema/](../../src/database/schema/)). Relational filtering fields are first-class indexed columns while nested itineraries, inclusions, exclusions, and traveller rules are stored as Zod-validated JSON columns. Neon Object Storage stores binary images exclusively; **no binaries or base64 blobs are stored in D1**, and **PostgreSQL is intentionally unused**.

## 1. Schema Inventory (19 Tables)

### Auth & RBAC (`schema/auth.ts`)
- `roles` (`id`, `slug`, `name`, `description`)
- `permissions` (`id`, `code`, `description`)
- `role_permissions` (composite PK `role_id`, `permission_id`)
- `users` (`id`, `email`, `name`, `role_id`, `is_active`, `cf_subject`, `token_valid_after`, `last_login_at`, `version`, `created_at`, `updated_at`, `deleted_at`)

### Catalogue & Media (`schema/catalogue.ts`, `schema/media.ts`)
- `destinations` (`id`, `slug`, `name`, `country`, `region`, `classification`, `summary`, `description`, `cover_image_id`, `status`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `tour_categories` (`id`, `slug`, `label`, `caption`, `icon`, `sort_order`, `status`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `tour_packages` (`id`, `destination_id`, `slug`, `title`, `classification`, `format`, `summary`, `description`, `days`, `nights`, `min_departure_travellers`, `max_travellers`, `min_travellers`, `traveller_rules_json`, `itinerary_json`, `inclusions_json`, `exclusions_json`, `additional_info_json`, `cover_image_id`, `gallery_json`, `theme_key`, `is_sample`, `is_featured`, `status`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `package_categories` (composite PK `package_id`, `category_id`)
- `special_packages` (`id`, `revision`, `package_id`, `category_id`, `banner_image_id`, `headline`, `message`, `placement`, `priority`, `enabled`, `starts_at`, `ends_at`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `media_assets` (`id`, `object_key`, `url`, `folder`, `kind`, `alt`, `mime_type`, `size_bytes`, `width`, `height`, `focal_x`, `focal_y`, `status`, `uploaded_by`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `media_cleanup_jobs` (`id`, `object_key`, `media_id`, `reason`, `state`, `attempt_count`, `max_attempts`, `next_attempt_at`, `last_error`, `created_at`, `updated_at`)

### Enquiries & Delivery (`schema/enquiries.ts`)
- `enquiries` (`id`, `channel`, `service`, `package_id`, `package_slug`, `category_slug`, `destination_slug`, `contact_email`, `customer_name`, `preferred_date`, `check_in`, `check_out`, `travellers`, `children`, `infants`, `hotel_category`, `flight_needed`, `flight_origin`, `notes`, `payload_json`, `status`, `assigned_to`, `idempotency_key`, `payload_hash`, `retention_expires_at`, `version`, `created_at`, `updated_at`, `deleted_at`)
- `enquiry_notes` (`id`, `enquiry_id`, `author_id`, `note`, `created_at`)
- `email_outbox` (`id`, `enquiry_id`, `recipient_email`, `subject`, `body_text`, `state`, `attempt_count`, `max_attempts`, `next_attempt_at`, `processing_started_at`, `lease_until`, `last_error_code`, `provider_message_id`, `created_at`, `updated_at`)
- `email_outbox_events` (`id`, `outbox_id`, `enquiry_id`, `event_type`, `attempt_number`, `error_code`, `provider_message_id`, `actor_id`, `request_id`, `created_at`)

### Telemetry, Security & Configuration (`schema/operations.ts`)
- `analytics_events`
- `audit_logs` (`actor_id`, `actor_email`, `actor_role`, `action`, `resource_type`, `resource_id`, `result`, `changes_json`, `request_id`, `ip_hash`, `created_at`)
- `rate_limit_buckets` (`bucket_key`, `count`, `reset_at`)
- `site_settings` (`key`, `value_json`, `is_public`, `description`, `updated_by`, `version`, `updated_at`)

See [database-erd.md](./database-erd.md) for relationship cardinality diagrams and [schemas.md](./schemas.md) for JSON column structures.

## 2. Integrity, Concurrency & Immutability

- **Optimistic Locking:** Catalogue resources (`destinations`, `tour_categories`, `tour_packages`, `special_packages`, `media_assets`), `users`, `enquiries`, and `site_settings` carry integer `version` columns validated atomically via `WHERE id = ? AND version = ?`. Concurrent writes return `409 Conflict`.
- **Atomic Batch Writes:** Tour creation and category mapping updates execute inside `DB.batch(...)` transactions ([tours/repository.ts](../../src/modules/tours/repository.ts)) so partial rows never persist on FK or constraint errors.
- **Immutability Triggers (`0002_rbac_roles_and_guards.sql`):**
  - `trg_audit_logs_no_update` & `trg_audit_logs_no_delete`
  - `trg_outbox_events_no_update` & `trg_outbox_events_no_delete`
- **Traveller Limits:** Per-enquiry `min_travellers`..`max_travellers` validate counted party occupancy (`adults + countChildren + countInfants`), remaining independent of `min_departure_travellers` (e.g., an individual booking for 2 can enquire on a shared departure requiring 20 total guests).

## 3. Versioned Migrations

| Migration | Purpose | Safety |
| :--- | :--- | :--- |
| `0000_sleepy_bill_hollister.sql` | Initial baseline schema | Immutable (already applied to prod D1) |
| `0001_hardening_schema_extensions.sql` | Adds `media_cleanup_jobs`, `email_outbox_events`, `rate_limit_buckets`, `token_valid_after`, `processing_started_at`, `retention_expires_at`, `actor_role`, `result`, and supporting indexes | Additive only (`CREATE TABLE` / `ALTER TABLE ADD COLUMN` / `CREATE INDEX`) |
| `0002_rbac_roles_and_guards.sql` | Adds 5-role hierarchy (`super_admin`, `content_editor`, `enquiry_manager`, `viewer`), granular permissions `2219..2226`, `family` category, conditional `package_categories`, and SQLite immutability triggers | Additive & idempotent (`INSERT OR IGNORE`, `WHERE EXISTS`, `CREATE TRIGGER IF NOT EXISTS`) |
