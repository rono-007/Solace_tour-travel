-- Catalogue sync state table (1-row-per-scope manifest versioning) and composite public lookup indexes.

CREATE TABLE IF NOT EXISTS `catalogue_sync` (
  `scope` text PRIMARY KEY NOT NULL,
  `version` integer NOT NULL DEFAULT 1,
  `updated_at` integer NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint

INSERT OR IGNORE INTO `catalogue_sync` (`scope`, `version`) VALUES
  ('global', 1),
  ('tours', 1),
  ('destinations', 1),
  ('categories', 1),
  ('promotions', 1),
  ('cms', 1);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `idx_tour_packages_pub_dest`
  ON `tour_packages` (`status`, `deleted_at`, `destination_id`, `days`);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `idx_destinations_pub_slug`
  ON `destinations` (`status`, `deleted_at`, `slug`);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `idx_pkg_cats_cat_pkg`
  ON `package_categories` (`category_id`, `package_id`);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `idx_special_packages_active_lookup`
  ON `special_packages` (`placement`, `enabled`, `deleted_at`, `starts_at`, `ends_at`, `priority`);
