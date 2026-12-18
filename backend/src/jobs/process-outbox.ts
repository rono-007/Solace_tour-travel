import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { requireEmailConfig } from "../config/env";
import { createDb } from "../database/client";
import { auditLogs, emailOutbox, emailOutboxEvents } from "../database/schema";
import { EmailDeliveryError, sendViaResend } from "../services/email/resend";
import type { AppBindings } from "../types/env";

const LEASE_DURATION_SECONDS = 120;
const BATCH_LIMIT = 10;

export function calculateBackoffWithJitter(attemptCount: number): number {
  const baseBackoff = Math.min(3600, 60 * 2 ** attemptCount);
  const jitterFactor = 0.75 + Math.random() * 0.5;
  return Math.max(30, Math.round(baseBackoff * jitterFactor));
}

export async function processEmailOutboxBatch(bindings: AppBindings): Promise<{
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
}> {
  const emailConfig = requireEmailConfig(bindings);
  if (!emailConfig) {
    return { claimed: 0, sent: 0, retried: 0, failed: 0 };
  }

  const db = createDb(bindings.DB);
  const now = Math.floor(Date.now() / 1000);

  const dueJobs = await db
    .select()
    .from(emailOutbox)
    .where(
      and(
        or(eq(emailOutbox.state, "pending"), eq(emailOutbox.state, "processing")),
        lte(emailOutbox.nextAttemptAt, now),
        or(isNull(emailOutbox.leaseUntil), lte(emailOutbox.leaseUntil, now)),
      ),
    )
    .orderBy(asc(emailOutbox.nextAttemptAt))
    .limit(BATCH_LIMIT);

  let claimed = 0;
  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (const job of dueJobs) {
    const leaseToken = crypto.randomUUID();
    const leaseUntil = now + LEASE_DURATION_SECONDS;

    const claimResult = await db
      .update(emailOutbox)
      .set({
        state: "processing",
        processingStartedAt: now,
        leaseToken,
        leaseUntil,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailOutbox.id, job.id),
          or(eq(emailOutbox.state, "pending"), eq(emailOutbox.state, "processing")),
          or(
            isNull(emailOutbox.leaseUntil),
            lte(emailOutbox.leaseUntil, now),
          ),
        ),
      )
      .returning({ id: emailOutbox.id });

    if (!claimResult[0]) continue;
    claimed += 1;

    const attemptNumber = job.attemptCount + 1;

    try {
      const result = await sendViaResend(emailConfig, {
        enquiryId: job.enquiryId,
        attemptNumber,
        replyTo: job.replyTo,
        subject: job.subject,
        bodyText: job.bodyText,
      });

      const finishedAt = Math.floor(Date.now() / 1000);
      await bindings.DB.batch([
        bindings.DB.prepare(
          `UPDATE email_outbox
           SET state = 'sent', provider_message_id = ?, processing_started_at = NULL,
               lease_token = NULL, lease_until = NULL, last_error_code = NULL,
               attempt_count = ?, updated_at = ?
           WHERE id = ? AND lease_token = ?`,
        ).bind(result.providerMessageId, attemptNumber, finishedAt, job.id, leaseToken),
        bindings.DB.prepare(
          `INSERT INTO email_outbox_events (
            id, outbox_id, enquiry_id, event_type, attempt_number, provider_message_id, request_id, created_at
          ) VALUES (?, ?, ?, 'sent', ?, ?, 'cron', ?)`,
        ).bind(
          crypto.randomUUID(),
          job.id,
          job.enquiryId,
          attemptNumber,
          result.providerMessageId,
          finishedAt,
        ),
      ]);
      sent += 1;
    } catch (error) {
      const isRetryable =
        error instanceof EmailDeliveryError ? error.retryable : true;
      const errorCode =
        error instanceof EmailDeliveryError
          ? error.errorCode
          : "RESEND_NETWORK_ERROR";
      const exhausted = !isRetryable || attemptNumber >= job.maxAttempts;
      const delaySeconds = calculateBackoffWithJitter(attemptNumber);
      const finishedAt = Math.floor(Date.now() / 1000);
      const nextState = exhausted ? "failed" : "pending";

      const stmts = [
        bindings.DB.prepare(
          `UPDATE email_outbox
           SET state = ?, attempt_count = ?, next_attempt_at = ?,
               processing_started_at = NULL, lease_token = NULL, lease_until = NULL,
               last_error_code = ?, updated_at = ?
           WHERE id = ? AND lease_token = ?`,
        ).bind(
          nextState,
          attemptNumber,
          exhausted ? finishedAt : finishedAt + delaySeconds,
          errorCode,
          finishedAt,
          job.id,
          leaseToken,
        ),
        bindings.DB.prepare(
          `INSERT INTO email_outbox_events (
            id, outbox_id, enquiry_id, event_type, attempt_number, error_code, request_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'cron', ?)`,
        ).bind(
          crypto.randomUUID(),
          job.id,
          job.enquiryId,
          exhausted ? "failed" : "retried",
          attemptNumber,
          errorCode,
          finishedAt,
        ),
      ];

      if (exhausted) {
        await db.insert(auditLogs).values({
          id: crypto.randomUUID(),
          actorId: null,
          actorEmail: "system",
          actorRole: "system",
          action: "email_outbox.permanent_failure",
          resourceType: "email_outbox",
          resourceId: job.id,
          result: "failure",
          changesJson: JSON.stringify({
            enquiryId: job.enquiryId,
            attemptCount: attemptNumber,
            errorCode,
          }),
          requestId: "cron",
          ipHash: "",
          createdAt: finishedAt,
        });
      }

      await bindings.DB.batch(stmts);

      if (exhausted) {
        failed += 1;
      } else {
        retried += 1;
      }
    }
  }

  return { claimed, sent, retried, failed };
}
