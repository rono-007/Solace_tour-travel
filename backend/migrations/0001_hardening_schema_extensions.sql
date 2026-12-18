CREATE TABLE `media_cleanup_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`object_key` text NOT NULL,
	`media_id` text,
	`reason` text DEFAULT 'replacement' NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 5 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_media_cleanup_due` ON `media_cleanup_jobs` (`state`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `email_outbox_events` (
	`id` text PRIMARY KEY NOT NULL,
	`outbox_id` text NOT NULL,
	`enquiry_id` text NOT NULL,
	`event_type` text NOT NULL,
	`attempt_number` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`provider_message_id` text,
	`actor_id` text,
	`request_id` text DEFAULT 'system' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`outbox_id`) REFERENCES `email_outbox`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`enquiry_id`) REFERENCES `enquiries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_outbox_events_outbox` ON `email_outbox_events` (`outbox_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `rate_limit_buckets` (
	`bucket_key` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `users` ADD `token_valid_after` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_users_cf_subject` ON `users` (`cf_subject`);--> statement-breakpoint
ALTER TABLE `email_outbox` ADD `processing_started_at` integer;--> statement-breakpoint
CREATE INDEX `idx_email_outbox_lease` ON `email_outbox` (`state`,`lease_until`);--> statement-breakpoint
ALTER TABLE `enquiries` ADD `retention_expires_at` integer;--> statement-breakpoint
CREATE INDEX `idx_enquiries_retention` ON `enquiries` (`retention_expires_at`);--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `actor_role` text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD `result` text DEFAULT 'success' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_audit_action_time` ON `audit_logs` (`action`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_result_time` ON `audit_logs` (`result`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_analytics_created_at` ON `analytics_events` (`created_at`);