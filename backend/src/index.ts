import app from "./app";
import { processEmailOutboxBatch } from "./jobs/process-outbox";
import type { AppBindings } from "./types/env";

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: AppBindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(
      processEmailOutboxBatch(env).then((summary) => {
        console.log(
          JSON.stringify({
            level: "info",
            job: "email_outbox",
            ...summary,
          }),
        );
      }),
    );
  },
};
