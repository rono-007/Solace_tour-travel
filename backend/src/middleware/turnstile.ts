import {
  isNonDevEnvironment,
  parseAllowedTurnstileHostnames,
  SecurityConfigurationError,
} from "../config/env";
import type { AppBindings } from "../types/env";
import { ForbiddenError } from "../utils/errors";

interface TurnstileVerifyResponse {
  success?: boolean;
  hostname?: string;
  action?: string;
  "error-codes"?: string[];
}

export async function verifyTurnstileIfConfigured(
  bindings: AppBindings,
  token: string | undefined,
  remoteIp: string | undefined,
  expectedAction?: string,
): Promise<void> {
  const secret = bindings.TURNSTILE_SECRET_KEY?.trim();
  const requiredInEnv = bindings.TURNSTILE_REQUIRED === "true";

  if (!secret) {
    if (requiredInEnv && isNonDevEnvironment(bindings)) {
      throw new SecurityConfigurationError(
        "Verification service secret is missing while Turnstile enforcement is enabled.",
      );
    }
    return;
  }

  if (!token || !token.trim()) {
    throw new ForbiddenError("Verification challenge is required.");
  }

  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token.trim());
  form.set("idempotency_key", crypto.randomUUID());
  if (remoteIp && remoteIp !== "unknown") {
    form.set("remoteip", remoteIp);
  }

  let response: Response;
  try {
    response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(5000),
      },
    );
  } catch {
    throw new ForbiddenError("Verification check timed out. Please try again.");
  }

  if (!response.ok) {
    throw new ForbiddenError("Verification check could not be completed.");
  }

  const result = (await response.json()) as TurnstileVerifyResponse;
  if (!result.success) {
    throw new ForbiddenError("Verification check failed.");
  }

  const allowedHosts = parseAllowedTurnstileHostnames(bindings);
  if (allowedHosts.size > 0) {
    const tokenHost = result.hostname?.trim().toLowerCase();
    if (!tokenHost || !allowedHosts.has(tokenHost)) {
      throw new ForbiddenError("Verification token hostname mismatch.");
    }
  }

  if (expectedAction && result.action && result.action !== expectedAction) {
    throw new ForbiddenError("Verification token action mismatch.");
  }
}
