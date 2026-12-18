import app from "./app";
import { processMediaCleanupBatch } from "./jobs/process-cleanup";
import { processEmailOutboxBatch } from "./jobs/process-outbox";
import type { AppBindings } from "./types/env";

export { RateLimiter } from "./durable-objects/rate-limiter";

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: AppBindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(
      Promise.all([
        processEmailOutboxBatch(env),
        processMediaCleanupBatch(env),
      ]).then(([emailSummary, cleanupSummary]) => {
        console.log(
          JSON.stringify({
            level: "info",
            jobs: {
              email_outbox: emailSummary,
              media_cleanup: cleanupSummary,
            },
          }),
        );
      }),
    );
  },
};
