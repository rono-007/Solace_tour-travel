CREATE TABLE `permissions` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `permissions_code_unique` ON `permissions` (`code`);--> statement-breakpoint
CREATE TABLE `role_permissions` (
	`role_id` text NOT NULL,
	`permission_id` text NOT NULL,
	PRIMARY KEY(`role_id`, `permission_id`),
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_role_permissions_role` ON `role_permissions` (`role_id`);--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_slug_unique` ON `roles` (`slug`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role_id` text NOT NULL,
	`cf_subject` text,
	`is_active` integer DEFAULT 1 NOT NULL,
	`last_login_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `idx_users_role` ON `users` (`role_id`);--> statement-breakpoint
CREATE INDEX `idx_users_active` ON `users` (`is_active`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`object_key` text NOT NULL,
	`url` text NOT NULL,
	`alt` text DEFAULT '' NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`focal_x` real DEFAULT 0.5 NOT NULL,
	`focal_y` real DEFAULT 0.5 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`uploaded_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_assets_object_key_unique` ON `media_assets` (`object_key`);--> statement-breakpoint
CREATE INDEX `idx_media_status` ON `media_assets` (`status`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `idx_media_uploader` ON `media_assets` (`uploaded_by`);--> statement-breakpoint
CREATE TABLE `destinations` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`country` text DEFAULT '' NOT NULL,
	`region` text DEFAULT '' NOT NULL,
	`classification` text DEFAULT 'international' NOT NULL,
	`summary` text NOT NULL,
	`description` text NOT NULL,
	`cover_image_id` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`cover_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `destinations_slug_unique` ON `destinations` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_destinations_status` ON `destinations` (`status`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `idx_destinations_classification` ON `destinations` (`classification`,`status`);--> statement-breakpoint
CREATE TABLE `package_categories` (
	`package_id` text NOT NULL,
	`category_id` text NOT NULL,
	PRIMARY KEY(`package_id`, `category_id`),
	FOREIGN KEY (`package_id`) REFERENCES `tour_packages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `tour_categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_package_categories_category` ON `package_categories` (`category_id`,`package_id`);--> statement-breakpoint
CREATE TABLE `special_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`package_id` text NOT NULL,
	`category_id` text NOT NULL,
	`banner_image_id` text,
	`headline` text NOT NULL,
	`message` text NOT NULL,
	`placement` text DEFAULT 'homepage' NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`package_id`) REFERENCES `tour_packages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `tour_categories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`banner_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_special_packages_active` ON `special_packages` (`placement`,`enabled`,`starts_at`,`ends_at`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `tour_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`icon` text DEFAULT 'compass' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tour_categories_slug_unique` ON `tour_categories` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_tour_categories_status_order` ON `tour_categories` (`status`,`deleted_at`,`sort_order`);--> statement-breakpoint
CREATE TABLE `tour_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`destination_id` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`classification` text DEFAULT 'international' NOT NULL,
	`format` text DEFAULT 'private' NOT NULL,
	`summary` text NOT NULL,
	`description` text NOT NULL,
	`days` integer NOT NULL,
	`nights` integer NOT NULL,
	`min_travellers` integer DEFAULT 1 NOT NULL,
	`max_travellers` integer DEFAULT 50 NOT NULL,
	`min_departure_travellers` integer DEFAULT 1 NOT NULL,
	`traveller_rules_json` text DEFAULT '{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}' NOT NULL,
	`itinerary_json` text DEFAULT '[]' NOT NULL,
	`inclusions_json` text DEFAULT '[]' NOT NULL,
	`exclusions_json` text DEFAULT '[]' NOT NULL,
	`gallery_json` text DEFAULT '[]' NOT NULL,
	`additional_info_json` text DEFAULT '{}' NOT NULL,
	`cover_image_id` text,
	`theme_key` text DEFAULT 'solace' NOT NULL,
	`is_sample` integer DEFAULT 1 NOT NULL,
	`is_featured` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`destination_id`) REFERENCES `destinations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cover_image_id`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_tour_packages_dest_slug` ON `tour_packages` (`destination_id`,`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_tour_packages_slug` ON `tour_packages` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_tour_packages_filter` ON `tour_packages` (`destination_id`,`status`,`deleted_at`,`days`);--> statement-breakpoint
CREATE INDEX `idx_tour_packages_featured` ON `tour_packages` (`is_featured`,`status`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`enquiry_id` text NOT NULL,
	`recipient` text NOT NULL,
	`reply_to` text NOT NULL,
	`subject` text NOT NULL,
	`body_text` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 5 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`lease_until` integer,
	`lease_token` text,
	`provider_message_id` text,
	`last_error_code` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`enquiry_id`) REFERENCES `enquiries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_outbox_enquiry_id_unique` ON `email_outbox` (`enquiry_id`);--> statement-breakpoint
CREATE INDEX `idx_email_outbox_due` ON `email_outbox` (`state`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `enquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`service` text NOT NULL,
	`channel` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`package_id` text,
	`package_slug` text,
	`category_slug` text,
	`destination_slug` text,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`assigned_to` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`package_id`) REFERENCES `tour_packages`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`assigned_to`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `enquiries_idempotency_key_unique` ON `enquiries` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_enquiries_status` ON `enquiries` (`status`,`deleted_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_enquiries_assigned` ON `enquiries` (`assigned_to`,`status`);--> statement-breakpoint
CREATE INDEX `idx_enquiries_service` ON `enquiries` (`service`,`created_at`);--> statement-breakpoint
CREATE TABLE `enquiry_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`enquiry_id` text NOT NULL,
	`author_id` text NOT NULL,
	`note` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`enquiry_id`) REFERENCES `enquiries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_enquiry_notes_enquiry` ON `enquiry_notes` (`enquiry_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `analytics_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`path` text DEFAULT '' NOT NULL,
	`category_slug` text,
	`destination_slug` text,
	`package_slug` text,
	`service` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_analytics_type_time` ON `analytics_events` (`event_type`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_analytics_package` ON `analytics_events` (`package_slug`,`created_at`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`actor_email` text DEFAULT 'system' NOT NULL,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`changes_json` text DEFAULT '{}' NOT NULL,
	`request_id` text NOT NULL,
	`ip_hash` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_resource` ON `audit_logs` (`resource_type`,`resource_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_actor_time` ON `audit_logs` (`actor_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `site_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`is_public` integer DEFAULT 0 NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
