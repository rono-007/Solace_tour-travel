import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { clearRateLimitBucketsForTests } from "../../src/middleware/rate-limit";
import { hashPassword } from "../../src/utils/crypto";
import { createTestBindings } from "../helpers/d1-sqlite";

describe("email/password HttpOnly session authentication (no Zero Trust required)", () => {
  const app = createApp();
  let testEnv: ReturnType<typeof createTestBindings>;

  beforeEach(async () => {
    clearRateLimitBucketsForTests();
    testEnv = createTestBindings({
      ENVIRONMENT: "production",
      ALLOWED_ORIGINS: "https://admin.solace.travel",
    });

    const passwordHash = await hashPassword("SolaceTestPassword!2026");
    testEnv.sqlite
      .prepare(
        `INSERT INTO users (id, email, name, role_id, password_hash, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`,
      )
      .run(
        "88888888-8888-4888-8888-888888888801",
        "internal.dev.solace@gmail.com",
        "Solace Super Admin",
        "11111111-1111-4111-8111-111111111100",
        passwordHash,
      );
  });

  function extractCookie(setCookie: string | null): string {
    expect(setCookie).toBeTruthy();
    return setCookie!.split(";")[0]!;
  }

  it("logs in in production, issues HttpOnly Secure cookie, allows /me, rotates on password change, and revokes on logout", async () => {
    // 1. Rejects wrong password
    const badLogin = await app.request(
      "/api/v1/admin/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://admin.solace.travel",
        },
        body: JSON.stringify({
          email: "internal.dev.solace@gmail.com",
          password: "wrong-password-123",
        }),
      },
      testEnv.bindings,
    );
    expect(badLogin.status).toBe(401);

    // 2. Valid login works in production without Zero Trust
    const loginRes = await app.request(
      "/api/v1/admin/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://admin.solace.travel",
        },
        body: JSON.stringify({
          email: "internal.dev.solace@gmail.com",
          password: "SolaceTestPassword!2026",
        }),
      },
      testEnv.bindings,
    );
    expect(loginRes.status).toBe(200);
    const setCookieHeader = loginRes.headers.get("set-cookie");
    expect(setCookieHeader).toContain("solace_session=");
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("Secure");
    expect(setCookieHeader).toContain("SameSite=Lax");

    const sessionCookie = extractCookie(setCookieHeader);

    // 3. /me authenticates with session cookie
    const meRes = await app.request(
      "/api/v1/admin/me",
      {
        headers: { Cookie: sessionCookie },
      },
      testEnv.bindings,
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      data: { email: string; canonicalRole: string; authMethod: string };
    };
    expect(meBody.data.email).toBe("internal.dev.solace@gmail.com");
    expect(meBody.data.canonicalRole).toBe("super_admin");
    expect(meBody.data.authMethod).toBe("session-cookie");

    // 4. Change password rotates session and revokes the old cookie
    const changeRes = await app.request(
      "/api/v1/admin/change-password",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: sessionCookie,
          Origin: "https://admin.solace.travel",
        },
        body: JSON.stringify({
          currentPassword: "SolaceTestPassword!2026",
          newPassword: "NewSolacePassword!2027",
        }),
      },
      testEnv.bindings,
    );
    expect(changeRes.status).toBe(200);
    const rotatedCookie = extractCookie(changeRes.headers.get("set-cookie"));
    expect(rotatedCookie).not.toBe(sessionCookie);

    const oldCookieMe = await app.request(
      "/api/v1/admin/me",
      { headers: { Cookie: sessionCookie } },
      testEnv.bindings,
    );
    expect(oldCookieMe.status).toBe(401);

    // 5. Logout revokes the rotated session immediately
    const logoutRes = await app.request(
      "/api/v1/admin/logout",
      {
        method: "POST",
        headers: {
          Cookie: rotatedCookie,
          Origin: "https://admin.solace.travel",
        },
      },
      testEnv.bindings,
    );
    expect(logoutRes.status).toBe(200);

    const afterLogout = await app.request(
      "/api/v1/admin/me",
      { headers: { Cookie: rotatedCookie } },
      testEnv.bindings,
    );
    expect(afterLogout.status).toBe(401);
  });

  it("serves HTML sign-in page on GET /login, allows same-origin POST login, and rejects unknown origins", async () => {
    const htmlRes = await app.request(
      "https://api.solace.travel/api/v1/admin/login",
      {
        method: "GET",
        headers: { Accept: "text/html" },
      },
      testEnv.bindings,
    );
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-type")).toContain("text/html");
    expect(htmlRes.headers.get("cache-control")).toBe("no-store");
    expect(await htmlRes.text()).toContain("Staff Sign In");

    const jsonGetRes = await app.request(
      "https://api.solace.travel/api/v1/admin/login",
      {
        method: "GET",
        headers: { Accept: "application/json" },
      },
      testEnv.bindings,
    );
    expect(jsonGetRes.status).toBe(405);

    const sameOriginLogin = await app.request(
      "https://api.solace.travel/api/v1/admin/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://api.solace.travel",
        },
        body: JSON.stringify({
          email: "internal.dev.solace@gmail.com",
          password: "SolaceTestPassword!2026",
        }),
      },
      testEnv.bindings,
    );
    expect(sameOriginLogin.status).toBe(200);

    const evilOriginLogin = await app.request(
      "https://api.solace.travel/api/v1/admin/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
        },
        body: JSON.stringify({
          email: "internal.dev.solace@gmail.com",
          password: "SolaceTestPassword!2026",
        }),
      },
      testEnv.bindings,
    );
    expect(evilOriginLogin.status).toBe(403);
  });

  it("allows unauthenticated admin requests only when ADMIN_AUTH_ENABLED is toggled to false", async () => {
    // Still enforced by default when omitted or "true"
    const enforcedRes = await app.request(
      "/api/v1/admin/me",
      {},
      testEnv.bindings,
    );
    expect(enforcedRes.status).toBe(401);

    // Toggled off -> falls back to active super_admin context without blocking
    const bypassEnv = {
      ...testEnv.bindings,
      ADMIN_AUTH_ENABLED: "false",
    };
    const bypassRes = await app.request("/api/v1/admin/me", {}, bypassEnv);
    expect(bypassRes.status).toBe(200);
    const body = (await bypassRes.json()) as {
      data: { email: string; canonicalRole: string; authMethod: string };
    };
    expect(body.data.email).toBe("owner@solace.test");
    expect(body.data.canonicalRole).toBe("super_admin");
    expect(body.data.authMethod).toBe("auth-bypass");
  });
});
