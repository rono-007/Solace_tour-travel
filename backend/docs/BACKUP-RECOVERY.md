# Backup, Recovery & Retention Runbook

This runbook documents D1 point-in-time recovery, migration rollback discipline, soft-delete restoration, email outbox recovery, and orphaned media cleanup.

## 1. Cloudflare D1 Time Travel & Backups

Cloudflare D1 maintains automatic Time Travel bookmarks/snapshots per database (`solace-db` in production).

### Pre-Migration Snapshot Procedure

Always capture an explicit D1 bookmark and logical export **before** applying migrations to staging or production:

```powershell
# Inspect current D1 bookmark timestamp
wrangler d1 time-travel info solace-db --env production

# Export a SQL backup prior to schema changes (store in secure offline backup vault, never commit)
wrangler d1 export solace-db --remote --env production --output solace-prod-backup.sql
```

### Restoring to a Bookmark

If a deployment introduces corrupt state:

```powershell
wrangler d1 time-travel restore solace-db --timestamp "<RFC3339-TIMESTAMP>" --env production
```

## 2. Migration Rules

- **Never modify applied production migrations** (`0000_sleepy_bill_hollister.sql`).
- New schema changes must use additive migrations or shadow-table swaps reviewed on `solace-db-staging` first.
- Verify migration behavior on local D1 before remote execution:
  ```powershell
  npm run db:migrate:local
  ```

## 3. Application-Level Soft-Delete Restoration

Destructive deletes on `tour_packages`, `destinations`, and `special_packages` are soft-deletes setting `deleted_at` and moving status to `archived` (or `enabled = 0`). Staff holding `tours:restore` / `destinations:write` / `promotions:write` can recover records without raw SQL:

- `POST /api/v1/admin/tours/:id/restore`
- `POST /api/v1/admin/destinations/:id/restore`
- `POST /api/v1/admin/promotions/:id/restore`

Restored items return to `draft` (or disabled promotion) so reviewers can verify media links before re-publishing.

## 4. Email Outbox Recovery

- Every Resend delivery attempt logs an immutable row to `email_outbox_events`.
- Crashed workers leave `processing` rows whose `lease_until` eventually expires; scheduled cron (`*/2 * * * *`) automatically recovers and retries expired leases using an attempt-scoped Resend `Idempotency-Key` (`${job.id}-attempt-${nextAttempt}`).
- Permanently failed jobs (`state = 'failed'`) can be inspected via `GET /api/v1/admin/enquiries/outbox/failed` and manually requeued via `POST /api/v1/admin/enquiries/outbox/:jobId/retry` (restricted to `enquiries:retry` permission and strictly `state = 'failed'`).

## 5. Orphaned Media Cleanup & Customer Retention

- Failed S3 object deletions after media replacement are persisted in `media_cleanup_jobs` and automatically retried during `scheduled()` (`processMediaCleanupBatch`, up to 5 exponential-backoff attempts).
- Enquiry rows store `retention_expires_at` (365 days from creation) so scheduled retention purges or privacy anonymization jobs can query indexed rows safely.
- **Neon Object Storage:** Enable object versioning or periodic snapshot exports on your Neon S3 bucket/branch through Neon console policies (without using Neon CLI from application CI).
