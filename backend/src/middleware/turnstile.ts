import type { AppBindings } from "../types/env";
import { ForbiddenError } from "../utils/errors";

export async function verifyTurnstileIfConfigured(
  bindings: AppBindings,
  token: string | undefined,
  remoteIp: string | undefined,
): Promise<void> {
  const secret = bindings.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return;

  if (!token || !token.trim()) {
    throw new ForbiddenError("Verification challenge is required.");
  }

  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token.trim());
  if (remoteIp) form.set("remoteip", remoteIp);

  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000),
    },
  );

  if (!response.ok) {
    throw new ForbiddenError("Verification check could not be completed.");
  }
  const result = (await response.json()) as { success?: boolean };
  if (!result.success) {
    throw new ForbiddenError("Verification check failed.");
  }
}
