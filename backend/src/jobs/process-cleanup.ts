import { and, asc, eq, lte } from "drizzle-orm";
import { createDb } from "../database/client";
import { mediaCleanupJobs } from "../database/schema";
import { deleteImageObject } from "../services/storage/delete";
import type { AppBindings } from "../types/env";

const CLEANUP_BATCH_LIMIT = 20;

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
  const now = Math.floor(Date.now() / 1000);

  const due = await db
    .select()
    .from(mediaCleanupJobs)
    .where(
      and(
        eq(mediaCleanupJobs.state, "pending"),
        lte(mediaCleanupJobs.nextAttemptAt, now),
      ),
    )
    .orderBy(asc(mediaCleanupJobs.nextAttemptAt))
    .limit(CLEANUP_BATCH_LIMIT);

  let completed = 0;
  let retried = 0;
  let failed = 0;

  for (const job of due) {
    try {
      if (!job.objectKey.startsWith("seed/")) {
        await deleteImageObject(bindings, job.objectKey);
      }
      const doneAt = Math.floor(Date.now() / 1000);
      await db
        .update(mediaCleanupJobs)
        .set({
          state: "completed",
          attemptCount: job.attemptCount + 1,
          lastError: null,
          updatedAt: doneAt,
        })
        .where(eq(mediaCleanupJobs.id, job.id));
      completed += 1;
    } catch (err) {
      const nextAttempts = job.attemptCount + 1;
      const exhausted = nextAttempts >= job.maxAttempts;
      const failAt = Math.floor(Date.now() / 1000);
      const backoff = Math.min(3600, 60 * 2 ** nextAttempts);
      await db
        .update(mediaCleanupJobs)
        .set({
          state: exhausted ? "failed" : "pending",
          attemptCount: nextAttempts,
          nextAttemptAt: exhausted ? failAt : failAt + backoff,
          lastError: err instanceof Error ? err.name : "DELETE_FAILED",
          updatedAt: failAt,
        })
        .where(eq(mediaCleanupJobs.id, job.id));

      if (exhausted) {
        failed += 1;
      } else {
        retried += 1;
      }
    }
  }

  return { processed: due.length, completed, retried, failed };
}
