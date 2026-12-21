import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { createDb } from "../database/client";
import { mediaCleanupJobs } from "../database/schema";
import { deleteImageObject } from "../services/storage/delete";
import type { AppBindings } from "../types/env";

const CLEANUP_BATCH_LIMIT = 20;
const CLEANUP_LEASE_SECONDS = 120;

export async function enqueueMediaCleanupJob(
  bindings: AppBindings,
  params: {
    objectKey: string;
    mediaId?: string | null;
    reason: string;
    errorMessage?: string;
  },
) {
  const db = createDb(bindings.DB);
  const now = Math.floor(Date.now() / 1000);
  await db.insert(mediaCleanupJobs).values({
    id: crypto.randomUUID(),
    objectKey: params.objectKey,
    mediaId: params.mediaId ?? null,
    reason: params.reason,
    state: "pending",
    attemptCount: 0,
    maxAttempts: 5,
    nextAttemptAt: now + 60,
    leaseToken: null,
    leaseUntil: null,
    lastError: params.errorMessage?.slice(0, 120) ?? null,
    createdAt: now,
    updatedAt: now,
  });
}

export async function processMediaCleanupBatch(bindings: AppBindings): Promise<{
  processed: number;
  completed: number;
  retried: number;
  failed: number;
}> {
  const db = createDb(bindings.DB);
  const scanNow = Math.floor(Date.now() / 1000);

  const due = await db
    .select()
    .from(mediaCleanupJobs)
    .where(
      or(
        and(
          eq(mediaCleanupJobs.state, "pending"),
          lte(mediaCleanupJobs.nextAttemptAt, scanNow),
        ),
        and(
          eq(mediaCleanupJobs.state, "processing"),
          or(
            isNull(mediaCleanupJobs.leaseUntil),
            lte(mediaCleanupJobs.leaseUntil, scanNow),
          ),
        ),
      ),
    )
    .orderBy(asc(mediaCleanupJobs.nextAttemptAt))
    .limit(CLEANUP_BATCH_LIMIT);

  let processed = 0;
  let completed = 0;
  let retried = 0;
  let failed = 0;

  for (const job of due) {
    const claimNow = Math.floor(Date.now() / 1000);
    const leaseToken = crypto.randomUUID();
    const leaseUntil = claimNow + CLEANUP_LEASE_SECONDS;

    const claimResult = await db
      .update(mediaCleanupJobs)
      .set({
        state: "processing",
        leaseToken,
        leaseUntil,
        updatedAt: claimNow,
      })
      .where(
        and(
          eq(mediaCleanupJobs.id, job.id),
          or(
            and(
              eq(mediaCleanupJobs.state, "pending"),
              lte(mediaCleanupJobs.nextAttemptAt, claimNow),
            ),
            and(
              eq(mediaCleanupJobs.state, "processing"),
              or(
                isNull(mediaCleanupJobs.leaseUntil),
                lte(mediaCleanupJobs.leaseUntil, claimNow),
              ),
            ),
          ),
        ),
      )
      .returning({ id: mediaCleanupJobs.id });

    if (!claimResult[0]) continue;
    processed += 1;

    try {
      if (!job.objectKey.startsWith("seed/")) {
        await deleteImageObject(bindings, job.objectKey);
      }
      const doneAt = Math.floor(Date.now() / 1000);
      const completedRows = await db
        .update(mediaCleanupJobs)
        .set({
          state: "completed",
          attemptCount: job.attemptCount + 1,
          leaseToken: null,
          leaseUntil: null,
          lastError: null,
          updatedAt: doneAt,
        })
        .where(
          and(
            eq(mediaCleanupJobs.id, job.id),
            eq(mediaCleanupJobs.leaseToken, leaseToken),
          ),
        )
        .returning({ id: mediaCleanupJobs.id });

      if (completedRows[0]) {
        completed += 1;
      }
    } catch (err) {
      const nextAttempts = job.attemptCount + 1;
      const exhausted = nextAttempts >= job.maxAttempts;
      const failAt = Math.floor(Date.now() / 1000);
      const backoff = Math.min(3600, 60 * 2 ** nextAttempts);
      const updatedRows = await db
        .update(mediaCleanupJobs)
        .set({
          state: exhausted ? "failed" : "pending",
          attemptCount: nextAttempts,
          nextAttemptAt: exhausted ? failAt : failAt + backoff,
          leaseToken: null,
          leaseUntil: null,
          lastError: err instanceof Error ? err.name : "DELETE_FAILED",
          updatedAt: failAt,
        })
        .where(
          and(
            eq(mediaCleanupJobs.id, job.id),
            eq(mediaCleanupJobs.leaseToken, leaseToken),
          ),
        )
        .returning({ id: mediaCleanupJobs.id });

      if (updatedRows[0]) {
        if (exhausted) {
          failed += 1;
        } else {
          retried += 1;
        }
      }
    }
  }

  return { processed, completed, retried, failed };
}
