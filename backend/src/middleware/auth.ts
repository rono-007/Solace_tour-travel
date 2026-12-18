import type { MiddlewareHandler } from "hono";
import { and, eq, isNull } from "drizzle-orm";
import { createDb } from "../database/client";
import {
  permissions,
  rolePermissions,
  roles,
  users,
} from "../database/schema";
import type { AppBindings, AppEnv, AuthStaff, StaffRoleSlug } from "../types/env";
import { base64UrlDecode, verifyHs256Jwt } from "../utils/crypto";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

interface JwkKey {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const jwksCache = new Map<string, { fetchedAt: number; keys: JwkKey[] }>();

async function fetchAccessKeys(teamDomain: string): Promise<JwkKey[]> {
  const normalized = teamDomain
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
  const cached = jwksCache.get(normalized);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 5 * 60 * 1000) {
    return cached.keys;
  }

  const res = await fetch(`https://${normalized}/cdn-cgi/access/certs`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new UnauthorizedError("Unable to verify Cloudflare Access certificate.");
  }
  const body = (await res.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(normalized, { fetchedAt: now, keys });
  return keys;
}

async function verifyCloudflareAccessJwt(
  token: string,
  bindings: AppBindings,
): Promise<{ email: string; sub?: string } | null> {
  const domain = bindings.CF_ACCESS_TEAM_DOMAIN?.trim();
  const aud = bindings.CF_ACCESS_AUD?.trim();
  if (!domain || !aud) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(headerB64)),
    ) as { kid?: string; alg?: string };
    if (header.alg !== "RS256" || !header.kid) return null;

    const keys = await fetchAccessKeys(domain);
    const jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );

    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      base64UrlDecode(sigB64),
      new TextEncoder().encode(`${headerB64}.${payloadB64}`),
    );
    if (!valid) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(payloadB64)),
    ) as {
      email?: string;
      sub?: string;
      aud?: string | string[];
      exp?: number;
      nbf?: number;
    };

    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    if (typeof payload.nbf === "number" && payload.nbf > now) return null;

    const audiences = Array.isArray(payload.aud)
      ? payload.aud
      : payload.aud
        ? [payload.aud]
        : [];
    if (!audiences.includes(aud)) return null;
    if (!payload.email) return null;

    return { email: payload.email.toLowerCase(), sub: payload.sub };
  } catch {
    return null;
  }
}

async function loadStaffByEmail(
  bindings: AppBindings,
  email: string,
  authMethod: AuthStaff["authMethod"],
): Promise<AuthStaff | null> {
  const db = createDb(bindings.DB);
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      isActive: users.isActive,
      roleId: roles.id,
      roleSlug: roles.slug,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
    .limit(1);

  const user = rows[0];
  if (!user || user.isActive !== 1) return null;

  const permRows = await db
    .select({ code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, user.roleId));

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.roleSlug as StaffRoleSlug,
    permissions: permRows.map((p) => p.code),
    authMethod,
  };
}

export const authenticateStaff: MiddlewareHandler<AppEnv> = async (c, next) => {
  const accessToken = c.req.header("CF-Access-Jwt-Assertion");
  if (accessToken) {
    const verified = await verifyCloudflareAccessJwt(accessToken, c.env);
    if (!verified) {
      throw new UnauthorizedError("Invalid Cloudflare Access token.");
    }
    const staff = await loadStaffByEmail(
      c.env,
      verified.email,
      "cloudflare-access",
    );
    if (!staff) {
      throw new ForbiddenError("Staff account is not provisioned or inactive.");
    }
    c.set("staff", staff);
    await next();
    return;
  }

  const authHeader = c.req.header("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const secret = c.env.ADMIN_JWT_SECRET?.trim();
    if (!secret || secret.length < 32) {
      throw new UnauthorizedError("Bearer authentication is not configured.");
    }
    const token = authHeader.slice(7).trim();
    const payload = await verifyHs256Jwt(token, secret);
    if (!payload || typeof payload.email !== "string") {
      throw new UnauthorizedError("Invalid or expired session token.");
    }
    const staff = await loadStaffByEmail(
      c.env,
      payload.email,
      "bearer-token",
    );
    if (!staff) {
      throw new ForbiddenError("Staff account is not provisioned or inactive.");
    }
    c.set("staff", staff);
    await next();
    return;
  }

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
      throw new ForbiddenError(
        `Missing required permission: ${permission}.`,
      );
    }
    await next();
  };
}

export function requireRoles(
  allowedRoles: StaffRoleSlug[],
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const staff = c.get("staff");
    if (!staff) {
      throw new UnauthorizedError("Staff authentication is required.");
    }
    if (!allowedRoles.includes(staff.role)) {
      throw new ForbiddenError("Insufficient role privileges.");
    }
    await next();
  };
}
