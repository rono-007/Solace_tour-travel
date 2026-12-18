interface StoredWindow {
  count: number;
  resetAt: number;
}

export class RateLimiter implements DurableObject {
  constructor(
    private readonly state: DurableObjectState,
    _env: unknown,
  ) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const body = (await request.json()) as {
      maxRequests: number;
      windowSeconds: number;
    };
    const now = Math.floor(Date.now() / 1000);

    const existing = await this.state.storage.get<StoredWindow>("window");
    if (!existing || existing.resetAt <= now) {
      const nextWindow: StoredWindow = {
        count: 1,
        resetAt: now + body.windowSeconds,
      };
      await this.state.storage.put("window", nextWindow);
      await this.state.storage.setAlarm(nextWindow.resetAt * 1000);
      return Response.json({
        allowed: true,
        count: 1,
        retryAfter: 0,
      });
    }

    if (existing.count >= body.maxRequests) {
      const retryAfter = Math.max(1, existing.resetAt - now);
      return Response.json({
        allowed: false,
        count: existing.count,
        retryAfter,
      });
    }

    const nextWindow: StoredWindow = {
      count: existing.count + 1,
      resetAt: existing.resetAt,
    };
    await this.state.storage.put("window", nextWindow);
    return Response.json({
      allowed: true,
      count: nextWindow.count,
      retryAfter: 0,
    });
  }

  async alarm(): Promise<void> {
    const existing = await this.state.storage.get<StoredWindow>("window");
    const now = Math.floor(Date.now() / 1000);
    if (!existing || existing.resetAt <= now) {
      await this.state.storage.delete("window");
    }
  }
}
