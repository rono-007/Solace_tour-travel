-- Store revision-scoped title, slug, and redirect intent so drafts never mutate live URLs/titles,
-- and separate draft vs published CMS media references so drafts cannot strip live image protection.

ALTER TABLE `cms_revisions` ADD `title` text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE `cms_revisions` ADD `slug` text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE `cms_revisions` ADD `create_redirect_on_slug_change` integer NOT NULL DEFAULT 0;--> statement-breakpoint

-- Migrate any legacy 'document' media references into draft and published scopes without losing protection
INSERT OR IGNORE INTO `cms_media_references` (`media_id`, `source_type`, `source_id`, `field_path`, `created_at`)
SELECT r.media_id, 'document_draft', r.source_id, r.field_path, r.created_at
FROM `cms_media_references` r
WHERE r.source_type = 'document';--> statement-breakpoint

INSERT OR IGNORE INTO `cms_media_references` (`media_id`, `source_type`, `source_id`, `field_path`, `created_at`)
SELECT r.media_id, 'document_published', r.source_id, r.field_path, r.created_at
FROM `cms_media_references` r
INNER JOIN `cms_documents` d ON d.id = r.source_id
WHERE r.source_type = 'document'
  AND d.status = 'published'
  AND d.deleted_at IS NULL;--> statement-breakpoint

DELETE FROM `cms_media_references` WHERE `source_type` = 'document';
