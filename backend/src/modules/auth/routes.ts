import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { isNonDevEnvironment } from "../../config/env";
import { createDb } from "../../database/client";
import { authenticateStaff } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import {
  generateSessionToken,
  hashClientIp,
  hashPassword,
  sha256Hex,
  signHs256Jwt,
  timingSafeEqualStrings,
  verifyPassword,
} from "../../utils/crypto";
import { ForbiddenError, UnauthorizedError } from "../../utils/errors";
import { fail, ok } from "../../utils/response";
import { recordAudit, recordAuditSafe } from "../audit/service";
import {
  createStaffSession,
  findActiveStaffLoginCandidate,
  markLastLoginAndRevokePrior,
  revokeSessionByTokenHash,
  revokeUserSessionsBefore,
  updateUserPasswordHash,
} from "./repository";
import {
  changePasswordRequestSchema,
  devTokenRequestSchema,
  loginRequestSchema,
} from "./schemas";

export const SESSION_COOKIE_NAME = "solace_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSessionCookieOptions(isProdLike: boolean) {
  return {
    httpOnly: true,
    secure: isProdLike,
    sameSite: "Lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function createAuthRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/login", (c) => {
    const accept = c.req.header("Accept") || "";
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      return fail(
        c,
        405,
        "METHOD_NOT_ALLOWED",
        "Use POST /api/v1/admin/login with JSON { email, password } to sign in.",
      );
    }

    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Solace Admin Sign In</title>
    <style>
      :root { color-scheme: light; --ink: #173d32; --paper: #faf9f5; --line: #d7dcd3; --accent: #9c691c; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--paper); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, sans-serif; }
      .card { width: min(420px, 100%); background: #fff; border: 1px solid var(--line); border-radius: 20px; padding: 28px; box-shadow: 0 18px 42px rgba(23, 61, 50, 0.08); }
      .eyebrow { margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--accent); }
      h1 { margin: 0 0 8px; font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
      .sub { margin: 0 0 20px; font-size: 13.5px; opacity: 0.78; }
      label { display: grid; gap: 6px; margin-bottom: 14px; font-size: 13px; font-weight: 500; }
      input { width: 100%; padding: 11px 13px; border: 1px solid var(--line); border-radius: 10px; font: inherit; color: var(--ink); background: var(--paper); }
      input:focus { outline: 2px solid var(--ink); border-color: var(--ink); background: #fff; }
      button { width: 100%; padding: 12px 16px; border: 0; border-radius: 999px; background: var(--ink); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
      button:disabled { opacity: 0.6; cursor: wait; }
      .btn-secondary { margin-top: 10px; background: transparent; color: var(--ink); border: 1px solid var(--line); }
      .status { margin-top: 14px; padding: 10px 12px; border-radius: 10px; font-size: 13px; display: none; }
      .status.error { display: block; background: #fdf2f2; color: #991b1b; border: 1px solid #fecaca; }
      .status.ok { display: block; background: #eef4f0; color: #173d32; border: 1px solid #c6dacd; }
      .links { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); display: grid; gap: 8px; font-size: 13.5px; }
      .links a { color: var(--ink); font-weight: 500; text-decoration: none; }
      .links a:hover { text-decoration: underline; }
      [hidden] { display: none !important; }
    </style>
  </head>
  <body>
    <main class="card">
      <p class="eyebrow">Solace Tours &amp; Travels</p>
      <h1>Staff Sign In</h1>
      <p class="sub" id="subtitle">Sign in to authenticate this browser session for Admin API routes.</p>

      <form id="loginForm">
        <label>
          Staff email
          <input id="email" name="email" type="email" autocomplete="username" required value="internal.dev.solace@gmail.com" />
        </label>
        <label>
          Password
          <input id="password" name="password" type="password" autocomplete="current-password" required />
        </label>
        <button id="submitBtn" type="submit">Sign In</button>
      </form>

      <div id="signedInPanel" hidden>
        <p id="profileText" class="status ok"></p>
        <div class="links">
          <a href="/api/v1/admin/me">View Staff Profile (/api/v1/admin/me)</a>
          <a href="/api/v1/admin/tours">List Tour Packages (/api/v1/admin/tours)</a>
          <a href="/api/v1/admin/enquiries">List Enquiries (/api/v1/admin/enquiries)</a>
          <a href="/api/v1/docs">Open Interactive API Docs (/api/v1/docs)</a>
        </div>
        <button id="logoutBtn" type="button" class="btn-secondary">Sign Out</button>
      </div>

      <div id="statusBox" class="status"></div>
    </main>
    <script>
      const form = document.getElementById("loginForm");
      const statusBox = document.getElementById("statusBox");
      const signedInPanel = document.getElementById("signedInPanel");
      const profileText = document.getElementById("profileText");
      const submitBtn = document.getElementById("submitBtn");
      const logoutBtn = document.getElementById("logoutBtn");

      function showStatus(kind, msg) {
        statusBox.className = "status " + kind;
        statusBox.textContent = msg;
      }

      async function checkSession() {
        try {
          const res = await fetch("/api/v1/admin/me", { credentials: "same-origin" });
          if (!res.ok) return false;
          const body = await res.json();
          if (body && body.data) {
            form.hidden = true;
            signedInPanel.hidden = false;
            profileText.textContent = "Signed in as " + body.data.email + " (" + body.data.canonicalRole + ")";
            statusBox.className = "status";
            return true;
          }
        } catch {}
        return false;
      }

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        submitBtn.disabled = true;
        statusBox.className = "status";
        try {
          const res = await fetch("/api/v1/admin/login", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: document.getElementById("email").value,
              password: document.getElementById("password").value,
            }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            showStatus("error", (body.error && body.error.message) || "Sign in failed.");
          } else {
            await checkSession();
          }
        } catch (err) {
          showStatus("error", "Network error while signing in.");
        } finally {
          submitBtn.disabled = false;
        }
      });

      logoutBtn.addEventListener("click", async () => {
        await fetch("/api/v1/admin/logout", { method: "POST", credentials: "same-origin" });
        signedInPanel.hidden = true;
        form.hidden = false;
        showStatus("ok", "Signed out cleanly.");
      });

      checkSession();
    </script>
  </body>
</html>`;

    c.header("Cache-Control", "no-store");
    return c.html(html);
  });

  router.post(
    "/login",
    bodyLimitMiddleware(4 * 1024),
    rateLimitMiddleware({
      bucket: "auth",
      bindingName: "RL_AUTH",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      const input = loginRequestSchema.parse(await c.req.json());
      const normalizedEmail = input.email.toLowerCase();
      const db = createDb(c.env.DB);
      const user = await findActiveStaffLoginCandidate(db, normalizedEmail);

      if (!user || user.isActive !== 1 || !user.passwordHash) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_session",
          resourceId: user?.id || "/api/v1/admin/login",
          result: "failure",
          actorId: user?.id ?? null,
          actorEmail: normalizedEmail,
          actorRole: "unauthenticated",
          changes: {
            reason: !user
              ? "unknown_user"
              : user.isActive !== 1
                ? "inactive_user"
                : "password_not_set",
            method: "session-cookie",
          },
        });
        throw new UnauthorizedError("Invalid email or password.");
      }

      const validPassword = await verifyPassword(
        input.password,
        user.passwordHash,
      );
      if (!validPassword) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_session",
          resourceId: user.id,
          result: "failure",
          actorId: user.id,
          actorEmail: normalizedEmail,
          actorRole: "unauthenticated",
          changes: { reason: "invalid_password", method: "session-cookie" },
        });
        throw new UnauthorizedError("Invalid email or password.");
      }

      const rawToken = generateSessionToken();
      const tokenHash = await sha256Hex(rawToken);
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = now + SESSION_TTL_SECONDS;
      const ipHash = await hashClientIp(
        c.req.header("CF-Connecting-IP") ?? "",
      );

      await createStaffSession(db, {
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash,
        expiresAt,
        ipHash: ipHash || null,
        userAgent: c.req.header("User-Agent") ?? null,
      });
      await markLastLoginAndRevokePrior(db, user.id, now);

      setCookie(
        c,
        SESSION_COOKIE_NAME,
        rawToken,
        getSessionCookieOptions(isNonDevEnvironment(c.env)),
      );

      await recordAuditSafe(c, db, {
        action: "auth.login",
        resourceType: "auth_session",
        resourceId: user.id,
        result: "success",
        actorId: user.id,
        actorEmail: user.email,
        actorRole: "staff",
        changes: { method: "session-cookie" },
      });

      return ok(
        c,
        {
          authenticated: true,
          email: user.email,
          name: user.name,
          expiresAt,
        },
        200,
        undefined,
        "no-store",
      );
    },
  );

  router.get("/me", authenticateStaff, (c) => {
    const staff = c.get("staff");
    return ok(c, staff, 200, undefined, "no-store");
  });

  router.post("/logout", authenticateStaff, async (c) => {
    const staff = c.get("staff")!;
    const db = createDb(c.env.DB);
    const cookieToken = getCookie(c, SESSION_COOKIE_NAME);

    if (cookieToken) {
      await revokeSessionByTokenHash(db, await sha256Hex(cookieToken));
    }

    const cutoff = Math.floor(Date.now() / 1000) + 1;
    await revokeUserSessionsBefore(db, staff.id, cutoff);

    deleteCookie(c, SESSION_COOKIE_NAME, {
      path: "/",
      secure: isNonDevEnvironment(c.env),
      httpOnly: true,
      sameSite: "Lax",
    });

    await recordAudit(c, db, {
      action: "auth.logout",
      resourceType: "auth_session",
      resourceId: staff.id,
      changes: { method: staff.authMethod },
    });

    const teamDomain = c.env.CF_ACCESS_TEAM_DOMAIN?.replace(
      /^https?:\/\//,
      "",
    ).replace(/\/$/, "");
    return ok(
      c,
      {
        loggedOut: true,
        revokedBefore: cutoff,
        accessLogoutUrl: teamDomain
          ? `https://${teamDomain}/cdn-cgi/access/logout`
          : null,
      },
      200,
      undefined,
      "no-store",
    );
  });

  router.post(
    "/change-password",
    authenticateStaff,
    bodyLimitMiddleware(4 * 1024),
    rateLimitMiddleware({
      bucket: "auth",
      bindingName: "RL_AUTH",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      const staff = c.get("staff")!;
      const input = changePasswordRequestSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);
      const user = await findActiveStaffLoginCandidate(db, staff.email);

      if (!user || !user.passwordHash) {
        throw new UnauthorizedError("Password authentication is not set up for this account.");
      }

      const validCurrent = await verifyPassword(
        input.currentPassword,
        user.passwordHash,
      );
      if (!validCurrent) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_password",
          resourceId: user.id,
          result: "failure",
          changes: { reason: "invalid_current_password" },
        });
        throw new UnauthorizedError("Current password is incorrect.");
      }

      const newHash = await hashPassword(input.newPassword);
      await updateUserPasswordHash(db, user.id, newHash);

      // Re-issue a fresh session cookie for the current device after revoking all old ones
      const rawToken = generateSessionToken();
      const tokenHash = await sha256Hex(rawToken);
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = now + SESSION_TTL_SECONDS;
      const ipHash = await hashClientIp(
        c.req.header("CF-Connecting-IP") ?? "",
      );

      await createStaffSession(db, {
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash,
        expiresAt,
        ipHash: ipHash || null,
        userAgent: c.req.header("User-Agent") ?? null,
      });

      setCookie(
        c,
        SESSION_COOKIE_NAME,
        rawToken,
        getSessionCookieOptions(isNonDevEnvironment(c.env)),
      );

      await recordAudit(c, db, {
        action: "auth.password_changed",
        resourceType: "auth_password",
        resourceId: user.id,
        changes: { rotatedSessions: true },
      });

      return ok(c, { changed: true, expiresAt }, 200, undefined, "no-store");
    },
  );

  // Strictly development-only token minting; blocked in staging and production
  router.post(
    "/token",
    bodyLimitMiddleware(4 * 1024),
    rateLimitMiddleware({
      bucket: "auth",
      bindingName: "RL_AUTH",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      if (isNonDevEnvironment(c.env)) {
        const db = createDb(c.env.DB);
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: "/api/v1/admin/token",
          result: "denied",
          actorEmail: "anonymous",
          actorRole: "unauthenticated",
          changes: { reason: "dev_token_disabled_in_non_dev" },
        });
        throw new ForbiddenError(
          "Local token exchange is disabled outside development. Use POST /api/v1/admin/login.",
        );
      }

      const configuredSecret = c.env.ADMIN_JWT_SECRET?.trim();
      if (!configuredSecret || configuredSecret.length < 32) {
        throw new UnauthorizedError("ADMIN_JWT_SECRET is not configured.");
      }

      const input = devTokenRequestSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);

      if (!timingSafeEqualStrings(input.secret, configuredSecret)) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: "/api/v1/admin/token",
          result: "failure",
          actorEmail: input.email.toLowerCase(),
          actorRole: "unauthenticated",
          changes: { reason: "invalid_dev_secret" },
        });
        throw new UnauthorizedError("Invalid credentials.");
      }

      const user = await findActiveStaffLoginCandidate(db, input.email);
      if (!user || user.isActive !== 1) {
        await recordAuditSafe(c, db, {
          action: "auth.failure",
          resourceType: "auth_token",
          resourceId: user?.id || "/api/v1/admin/token",
          result: "failure",
          actorId: user?.id ?? null,
          actorEmail: input.email.toLowerCase(),
          actorRole: "unauthenticated",
          changes: { reason: user ? "inactive_user" : "unknown_user" },
        });
        throw new ForbiddenError("Staff user not found or inactive.");
      }

      const now = Math.floor(Date.now() / 1000);
      await markLastLoginAndRevokePrior(db, user.id, now);
      const token = await signHs256Jwt(
        { sub: user.id, email: user.email, auth: "dev" },
        configuredSecret,
        60 * 60 * 8,
      );

      await recordAuditSafe(c, db, {
        action: "auth.dev_token_issued",
        resourceType: "auth_token",
        resourceId: user.id,
        result: "success",
        actorId: user.id,
        actorEmail: user.email,
        actorRole: "staff",
        changes: { method: "bearer-token" },
      });

      return ok(
        c,
        {
          token,
          tokenType: "Bearer",
          expiresIn: 60 * 60 * 8,
          environment: "development",
        },
        200,
        undefined,
        "no-store",
      );
    },
  );

  return router;
}
