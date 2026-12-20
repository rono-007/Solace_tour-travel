-- CMS Documents, Immutable Revisions, Media References, Redirects, Tour Revisions & Granular CMS Permissions

ALTER TABLE `tour_categories` ADD `seo_json` text NOT NULL DEFAULT '{}';--> statement-breakpoint
ALTER TABLE `destinations` ADD `seo_json` text NOT NULL DEFAULT '{}';--> statement-breakpoint
ALTER TABLE `tour_packages` ADD `seo_json` text NOT NULL DEFAULT '{}';--> statement-breakpoint
ALTER TABLE `tour_packages` ADD `draft_json` text;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `cms_documents` (
  `id` text PRIMARY KEY NOT NULL,
  `kind` text NOT NULL,
  `key` text NOT NULL UNIQUE,
  `slug` text NOT NULL,
  `title` text NOT NULL,
  `status` text NOT NULL DEFAULT 'draft',
  `draft_revision_id` text,
  `published_revision_id` text,
  `version` integer NOT NULL DEFAULT 1,
  `published_at` integer,
  `deleted_at` integer,
  `created_at` integer NOT NULL DEFAULT (unixepoch()),
  `updated_at` integer NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_cms_documents_kind_slug` ON `cms_documents` (`kind`, `slug`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cms_documents_status` ON `cms_documents` (`kind`, `status`, `deleted_at`);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `cms_revisions` (
  `id` text PRIMARY KEY NOT NULL,
  `document_id` text NOT NULL REFERENCES `cms_documents`(`id`) ON DELETE CASCADE,
  `revision_number` integer NOT NULL,
  `schema_version` integer NOT NULL DEFAULT 1,
  `content_json` text NOT NULL,
  `seo_json` text NOT NULL DEFAULT '{}',
  `summary` text NOT NULL DEFAULT '',
  `created_by` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_cms_revisions_doc_rev` ON `cms_revisions` (`document_id`, `revision_number`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cms_revisions_doc_created` ON `cms_revisions` (`document_id`, `created_at`);--> statement-breakpoint

-- Enforce immutability of CMS revisions
CREATE TRIGGER IF NOT EXISTS `trg_cms_revisions_no_update`
BEFORE UPDATE ON `cms_revisions`
BEGIN
  SELECT RAISE(ABORT, 'cms_revisions records are immutable');
END;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `cms_redirects` (
  `id` text PRIMARY KEY NOT NULL,
  `from_path` text NOT NULL UNIQUE,
  `to_path` text NOT NULL,
  `status_code` integer NOT NULL DEFAULT 301,
  `is_active` integer NOT NULL DEFAULT 1,
  `created_by` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL DEFAULT (unixepoch()),
  `updated_at` integer NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cms_redirects_active` ON `cms_redirects` (`is_active`, `from_path`);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `cms_media_references` (
  `media_id` text NOT NULL REFERENCES `media_assets`(`id`) ON DELETE CASCADE,
  `source_type` text NOT NULL,
  `source_id` text NOT NULL,
  `field_path` text NOT NULL,
  `created_at` integer NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (`media_id`, `source_type`, `source_id`, `field_path`)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cms_media_ref_media` ON `cms_media_references` (`media_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cms_media_ref_source` ON `cms_media_references` (`source_type`, `source_id`);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `tour_revisions` (
  `id` text PRIMARY KEY NOT NULL,
  `package_id` text NOT NULL REFERENCES `tour_packages`(`id`) ON DELETE CASCADE,
  `revision_number` integer NOT NULL,
  `snapshot_json` text NOT NULL,
  `summary` text NOT NULL DEFAULT '',
  `created_by` text REFERENCES `users`(`id`) ON DELETE SET NULL,
  `created_at` integer NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_tour_revisions_pkg_rev` ON `tour_revisions` (`package_id`, `revision_number`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tour_revisions_pkg_created` ON `tour_revisions` (`package_id`, `created_at`);--> statement-breakpoint

CREATE TRIGGER IF NOT EXISTS `trg_tour_revisions_no_update`
BEFORE UPDATE ON `tour_revisions`
BEGIN
  SELECT RAISE(ABORT, 'tour_revisions records are immutable');
END;--> statement-breakpoint

-- Granular CMS RBAC Permissions (separate edit, publish, appearance, redirects)
INSERT OR IGNORE INTO permissions (id, code, description) VALUES
  ('22222222-2222-4222-8222-222222222227', 'cms:read', 'View CMS documents, templates, appearance, and revisions'),
  ('22222222-2222-4222-8222-222222222228', 'cms:write', 'Create and edit CMS page and template drafts and upload media references'),
  ('22222222-2222-4222-8222-222222222229', 'cms:publish', 'Publish, archive, and restore CMS page and template revisions'),
  ('22222222-2222-4222-8222-222222222230', 'cms:appearance', 'Edit and publish global header, footer, menus, branding, and shared UI copy'),
  ('22222222-2222-4222-8222-222222222231', 'cms:redirects', 'Manage validated URL redirects');--> statement-breakpoint

-- Super Admin & Admin get all new CMS permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES
  ('11111111-1111-4111-8111-111111111100', '22222222-2222-4222-8222-222222222227'),
  ('11111111-1111-4111-8111-111111111100', '22222222-2222-4222-8222-222222222228'),
  ('11111111-1111-4111-8111-111111111100', '22222222-2222-4222-8222-222222222229'),
  ('11111111-1111-4111-8111-111111111100', '22222222-2222-4222-8222-222222222230'),
  ('11111111-1111-4111-8111-111111111100', '22222222-2222-4222-8222-222222222231'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222227'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222228'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222229'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222230'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222231'),
  -- Content Editor / legacy editor: can read and edit drafts, cannot publish CMS pages or change global appearance
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222227'),
  ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222228'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222227'),
  ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222228'),
  -- Viewer: read-only CMS inspection
  ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222227');
