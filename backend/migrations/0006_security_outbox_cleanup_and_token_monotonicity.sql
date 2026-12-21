-- Monotonic token revocation cutoff, stable email outbox delivery generation, and atomic media cleanup leases.

ALTER TABLE `email_outbox` ADD `delivery_generation` integer NOT NULL DEFAULT 1;--> statement-breakpoint

ALTER TABLE `media_cleanup_jobs` ADD `lease_token` text;--> statement-breakpoint
ALTER TABLE `media_cleanup_jobs` ADD `lease_until` integer;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_media_cleanup_lease` ON `media_cleanup_jobs` (`state`, `lease_until`);--> statement-breakpoint

CREATE TRIGGER IF NOT EXISTS `trg_users_token_valid_after_monotonic`
BEFORE UPDATE OF `token_valid_after` ON `users`
WHEN NEW.`token_valid_after` < OLD.`token_valid_after`
BEGIN
  SELECT RAISE(ABORT, 'token_valid_after cannot move backwards');
END;
