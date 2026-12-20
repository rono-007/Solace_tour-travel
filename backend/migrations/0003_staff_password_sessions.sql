-- Add email/password credentials and opaque HttpOnly session storage for staff authentication

ALTER TABLE `users` ADD `password_hash` text;--> statement-breakpoint
ALTER TABLE `users` ADD `password_updated_at` integer;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `staff_sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `token_hash` text NOT NULL UNIQUE,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `expires_at` integer NOT NULL,
  `revoked_at` integer,
  `ip_hash` text,
  `user_agent` text
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_staff_sessions_user` ON `staff_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_staff_sessions_expires` ON `staff_sessions` (`expires_at`);
