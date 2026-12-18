import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { requireEmailConfig } from "../config/env";
import { createDb } from "../database/client";
import { emailOutbox } from "../database/schema";
import { EmailDeliveryError, sendViaResend } from "../services/email/resend";
import type { AppBindings } from "../types/env";

const LEASE_DURATION_SECONDS = 120;
const BATCH_LIMIT = 10;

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

    // Atomic lease acquisition guarded by previous state & expired/null lease
    const claimResult = await db
      .update(emailOutbox)
      .set({
        state: "processing",
        leaseToken,
        leaseUntil,
        updatedAt: now,
      })
      .where(
        and(
          eq(emailOutbox.id, job.id),
          or(
            isNull(emailOutbox.leaseUntil),
            lte(emailOutbox.leaseUntil, now),
          ),
        ),
      )
      .returning({ id: emailOutbox.id });

    if (!claimResult[0]) continue;
    claimed += 1;

    try {
      const result = await sendViaResend(emailConfig, {
        enquiryId: job.enquiryId,
        replyTo: job.replyTo,
        subject: job.subject,
        bodyText: job.bodyText,
      });

      const finishedAt = Math.floor(Date.now() / 1000);
      await db
        .update(emailOutbox)
        .set({
          state: "sent",
          providerMessageId: result.providerMessageId,
          leaseToken: null,
          leaseUntil: null,
          lastErrorCode: null,
          updatedAt: finishedAt,
        })
        .where(
          and(
            eq(emailOutbox.id, job.id),
            eq(emailOutbox.leaseToken, leaseToken),
          ),
        );
      sent += 1;
    } catch (error) {
      const nextAttempts = job.attemptCount + 1;
      const isRetryable =
        error instanceof EmailDeliveryError ? error.retryable : true;
      const errorCode =
        error instanceof EmailDeliveryError
          ? error.errorCode
          : "RESEND_NETWORK_ERROR";
      const exhausted = !isRetryable || nextAttempts >= job.maxAttempts;
      const backoffSeconds = Math.min(3600, 60 * 2 ** nextAttempts);
      const finishedAt = Math.floor(Date.now() / 1000);

      await db
        .update(emailOutbox)
        .set({
          state: exhausted ? "failed" : "pending",
          attemptCount: nextAttempts,
          nextAttemptAt: exhausted ? finishedAt : finishedAt + backoffSeconds,
          leaseToken: null,
          leaseUntil: null,
          lastErrorCode: errorCode,
          updatedAt: finishedAt,
        })
        .where(
          and(
            eq(emailOutbox.id, job.id),
            eq(emailOutbox.leaseToken, leaseToken),
          ),
        );

      if (exhausted) {
        failed += 1;
      } else {
        retried += 1;
      }
    }
  }

  return { claimed, sent, retried, failed };
}
