import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { and, eq, isNull } from "drizzle-orm";
import { importJWK, jwtVerify } from "jose";
import {
  isAdminAuthEnabled,
  isNonDevEnvironment,
  requireAccessConfig,
} from "../config/env";
import { createDb, type AppDatabase } from "../database/client";
import {
  permissions,
  rolePermissions,
  roles,
  users,
} from "../database/schema";
import { normalizeRoleSlug } from "../modules/auth/policy";
import { findActiveStaffSessionByTokenHash } from "../modules/auth/repository";
import { recordAuditSafe } from "../modules/audit/service";
import type { AppBindings, AppEnv, AuthStaff, StaffRoleSlug } from "../types/env";
import { base64UrlDecode, sha256Hex, verifyHs256Jwt } from "../utils/crypto";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

const SESSION_COOKIE_NAME = "solace_session";

interface JwkKey {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const JWKS_MIN_REFRESH_INTERVAL_MS = 5 * 1000;

const jwksCache = new Map<string, { fetchedAt: number; keys: JwkKey[] }>();

export function clearJwksCacheForTests() {
  jwksCache.clear();
}

async function fetchAccessKeys(
  teamDomain: string,
  forceRefresh = false,
): Promise<JwkKey[]> {
  const normalized = teamDomain
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "")
    .toLowerCase();
  const cached = jwksCache.get(normalized);
  const now = Date.now();

  if (cached && !forceRefresh && now - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }

  if (
    cached &&
    forceRefresh &&
    now - cached.fetchedAt < JWKS_MIN_REFRESH_INTERVAL_MS
  ) {
    return cached.keys;
  }

  const res = await fetch(`https://${normalized}/cdn-cgi/access/certs`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new UnauthorizedError(
      "Unable to verify Cloudflare Access certificate.",
    );
  }
  const body = (await res.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(body.keys)
    ? body.keys.filter(
        (k) =>
          typeof k?.kid === "string" &&
          k.kty === "RSA" &&
          typeof k.n === "string" &&
          typeof k.e === "string",
      )
    : [];
  jwksCache.set(normalized, { fetchedAt: now, keys });
  return keys;
}

async function resolveAccessKey(
  teamDomain: string,
  kid: string,
): Promise<JwkKey | null> {
  const keys = await fetchAccessKeys(teamDomain, false);
  const matched = keys.find((k) => k.kid === kid);
  if (matched) return matched;

  // Handle key rotation immediately when an unseen kid arrives
  const refreshed = await fetchAccessKeys(teamDomain, true);
  return refreshed.find((k) => k.kid === kid) ?? null;
}

function decodeJwtEmailHint(token: string): string {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return "unknown";
    const decoded = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(parts[1])),
    ) as { email?: unknown };
    return typeof decoded.email === "string"
      ? decoded.email.toLowerCase()
      : "unknown";
  } catch {
    return "unknown";
  }
}

export async function verifyCloudflareAccessJwt(
  token: string,
  bindings: AppBindings,
): Promise<{ email: string; sub: string; iat: number } | null> {
  const { teamDomain, aud } = requireAccessConfig(bindings);

  try {
    const { payload } = await jwtVerify(
      token,
      async (protectedHeader) => {
        if (protectedHeader.alg !== "RS256" || !protectedHeader.kid) {
          throw new Error("Unsupported Cloudflare Access header.");
        }
        const jwk = await resolveAccessKey(teamDomain, protectedHeader.kid);
        if (!jwk) {
          throw new Error("Signing key not found.");
        }
        return importJWK(
          { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
          "RS256",
        );
      },
      {
        algorithms: ["RS256"],
        issuer: [`https://${teamDomain}`, `https://${teamDomain}/`],
        audience: aud,
        clockTolerance: 30,
        maxTokenAge: "24h",
      },
    );

    if (
      typeof payload.email !== "string" ||
      !payload.email.includes("@") ||
      typeof payload.sub !== "string" ||
      !payload.sub.trim() ||
      typeof payload.iat !== "number"
    ) {
      return null;
    }

    return {
      email: payload.email.trim().toLowerCase(),
      sub: payload.sub.trim(),
      iat: payload.iat,
    };
  } catch {
    return null;
  }
}

async function loadAndVerifyStaffUser(
  bindings: AppBindings,
  identity: {
    email: string;
    sub?: string;
    iat: number;
    authMethod: AuthStaff["authMethod"];
  },
): Promise<{ staff: AuthStaff | null; reason?: string; userId?: string }> {
  const db = createDb(bindings.DB);
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      isActive: users.isActive,
      cfSubject: users.cfSubject,
      tokenValidAfter: users.tokenValidAfter,
      roleId: roles.id,
      roleSlug: roles.slug,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(
      and(eq(users.email, identity.email.toLowerCase()), isNull(users.deletedAt)),
    )
    .limit(1);

  const user = rows[0];
  if (!user) {
    return { staff: null, reason: "user_not_provisioned" };
  }
  if (user.isActive !== 1) {
    return { staff: null, reason: "user_inactive", userId: user.id };
  }
  if (identity.iat < user.tokenValidAfter) {
    return { staff: null, reason: "session_revoked", userId: user.id };
  }

  if (identity.authMethod === "cloudflare-access") {
    if (!identity.sub) {
      return { staff: null, reason: "missing_subject", userId: user.id };
    }
    if (user.cfSubject && user.cfSubject !== identity.sub) {
      return { staff: null, reason: "subject_mismatch", userId: user.id };
    }
    if (!user.cfSubject) {
      await db
        .update(users)
        .set({
          cfSubject: identity.sub,
          lastLoginAt: Math.floor(Date.now() / 1000),
        })
        .where(eq(users.id, user.id));
    }
  }

  const permRows = await db
    .select({ code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, user.roleId));

  const role = user.roleSlug as StaffRoleSlug;
  return {
    staff: {
      id: user.id,
      email: user.email,
      name: user.name,
      role,
      canonicalRole: normalizeRoleSlug(role),
      permissions: permRows.map((p) => p.code),
      authMethod: identity.authMethod,
    },
  };
}

async function loadBypassStaffContext(db: AppDatabase): Promise<AuthStaff> {
  // Prefer an active provisioned super_admin (or any active staff row) so FK references stay valid
  const activeUsers = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      roleId: roles.id,
      roleSlug: roles.slug,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(users.isActive, 1), isNull(users.deletedAt)))
    .limit(10);

  const selected =
    activeUsers.find((u) => normalizeRoleSlug(u.roleSlug) === "super_admin") ??
    activeUsers[0];

  const allPerms = await db.select({ code: permissions.code }).from(permissions);
  const permCodes = allPerms.map((p) => p.code);

  if (selected) {
    const role = selected.roleSlug as StaffRoleSlug;
    return {
      id: selected.id,
      email: selected.email,
      name: selected.name,
      role,
      canonicalRole: normalizeRoleSlug(role),
      permissions: permCodes,
      authMethod: "auth-bypass",
    };
  }

  return {
    id: "00000000-0000-4000-8000-000000000000",
    email: "admin-bypass@solace.local",
    name: "Temporary Admin (Auth Disabled)",
    role: "super_admin",
    canonicalRole: "super_admin",
    permissions: permCodes,
    authMethod: "auth-bypass",
  };
}

export const authenticateStaff: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = createDb(c.env.DB);
  const sessionToken = getCookie(c, SESSION_COOKIE_NAME);

  if (sessionToken) {
    const tokenHash = await sha256Hex(sessionToken);
    const session = await findActiveStaffSessionByTokenHash(db, tokenHash);
    if (!session) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: c.req.path,
        result: "failure",
        actorEmail: "session-cookie",
        actorRole: "unauthenticated",
        changes: { reason: "invalid_or_expired_session", method: "session-cookie" },
      });
      throw new UnauthorizedError("Invalid or expired session. Please sign in again.");
    }

    const loaded = await loadAndVerifyStaffUser(c.env, {
      email: session.email,
      iat: session.createdAt,
      authMethod: "session-cookie",
    });

    if (!loaded.staff) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: loaded.userId || c.req.path,
        result: "failure",
        actorId: loaded.userId ?? null,
        actorEmail: session.email,
        actorRole: "unauthenticated",
        changes: { reason: loaded.reason, method: "session-cookie" },
      });
      if (loaded.reason === "session_revoked") {
        throw new UnauthorizedError("Session has been revoked. Please sign in again.");
      }
      throw new ForbiddenError("Staff account is not provisioned or inactive.");
    }

    c.set("staff", loaded.staff);
    await next();
    return;
  }

  const accessToken = c.req.header("CF-Access-Jwt-Assertion");

  if (accessToken) {
    const verified = await verifyCloudflareAccessJwt(accessToken, c.env);
    if (!verified) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: c.req.path,
        result: "failure",
        actorEmail: decodeJwtEmailHint(accessToken),
        actorRole: "unauthenticated",
        changes: { reason: "invalid_access_jwt", method: "cloudflare-access" },
      });
      throw new UnauthorizedError("Invalid or expired Cloudflare Access token.");
    }

    const loaded = await loadAndVerifyStaffUser(c.env, {
      email: verified.email,
      sub: verified.sub,
      iat: verified.iat,
      authMethod: "cloudflare-access",
    });

    if (!loaded.staff) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: loaded.userId || c.req.path,
        result: "failure",
        actorId: loaded.userId ?? null,
        actorEmail: verified.email,
        actorRole: "unauthenticated",
        changes: { reason: loaded.reason, method: "cloudflare-access" },
      });
      if (loaded.reason === "session_revoked") {
        throw new UnauthorizedError("Session has been revoked. Please sign in again.");
      }
      throw new ForbiddenError("Staff account is not provisioned or inactive.");
    }

    c.set("staff", loaded.staff);
    await next();
    return;
  }

  // Strictly forbid development bearer tokens in staging/production, even if leftover secret exists
  const authHeader = c.req.header("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    if (isNonDevEnvironment(c.env)) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: c.req.path,
        result: "failure",
        actorEmail: "bearer-attempt",
        actorRole: "unauthenticated",
        changes: { reason: "bearer_disabled_in_non_dev" },
      });
      throw new UnauthorizedError(
        "Cloudflare Zero Trust Access authentication is required.",
      );
    }

    const secret = c.env.ADMIN_JWT_SECRET?.trim();
    if (!secret || secret.length < 32) {
      throw new UnauthorizedError("Bearer authentication is not configured.");
    }
    const token = authHeader.slice(7).trim();
    const payload = await verifyHs256Jwt(token, secret);
    if (
      !payload ||
      typeof payload.email !== "string" ||
      typeof payload.iat !== "number"
    ) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: c.req.path,
        result: "failure",
        actorEmail: decodeJwtEmailHint(token),
        actorRole: "unauthenticated",
        changes: { reason: "invalid_bearer_jwt", method: "bearer-token" },
      });
      throw new UnauthorizedError("Invalid or expired session token.");
    }

    const loaded = await loadAndVerifyStaffUser(c.env, {
      email: payload.email,
      iat: payload.iat,
      authMethod: "bearer-token",
    });

    if (!loaded.staff) {
      await recordAuditSafe(c, db, {
        action: "auth.failure",
        resourceType: "auth_session",
        resourceId: loaded.userId || c.req.path,
        result: "failure",
        actorId: loaded.userId ?? null,
        actorEmail: payload.email.toLowerCase(),
        actorRole: "unauthenticated",
        changes: { reason: loaded.reason, method: "bearer-token" },
      });
      if (loaded.reason === "session_revoked") {
        throw new UnauthorizedError("Session has been revoked. Please sign in again.");
      }
      throw new ForbiddenError("Staff account is not provisioned or inactive.");
    }

    c.set("staff", loaded.staff);
    await next();
    return;
  }

  if (!isAdminAuthEnabled(c.env)) {
    const bypassStaff = await loadBypassStaffContext(db);
    c.set("staff", bypassStaff);
    await next();
    return;
  }

  await recordAuditSafe(c, db, {
    action: "auth.failure",
    resourceType: "auth_session",
    resourceId: c.req.path,
    result: "failure",
    actorEmail: "anonymous",
    actorRole: "unauthenticated",
    changes: { reason: "missing_credentials" },
  });

  throw new UnauthorizedError("Staff authentication is required.");
};

export function requirePermission(
  permission: string,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const staff = c.get("staff");
    if (!staff) {
      throw new UnauthorizedError("Staff authentication is required.");
    }
    if (!staff.permissions.includes(permission)) {
      const db = createDb(c.env.DB);
      await recordAuditSafe(c, db, {
        action: "authz.denied",
        resourceType: "endpoint",
        resourceId: `${c.req.method} ${c.req.path}`,
        result: "denied",
        changes: { requiredPermission: permission },
      });
      throw new ForbiddenError(
        `Missing required permission: ${permission}.`,
      );
    }
    await next();
  };
}
