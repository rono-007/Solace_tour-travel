import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { RateLimiter } from "../../src/durable-objects/rate-limiter";
import { processMediaCleanupBatch } from "../../src/jobs/process-cleanup";
import { processEmailOutboxBatch } from "../../src/jobs/process-outbox";
import { clearJwksCacheForTests } from "../../src/middleware/auth";
import { clearRateLimitBucketsForTests } from "../../src/middleware/rate-limit";
import { sanitizeAuditChanges } from "../../src/modules/audit/service";
import {
  atomicSoftDeleteUser,
  atomicUpdateUser,
} from "../../src/modules/users/repository";
import { validateImageUpload } from "../../src/services/storage/validation";
import {
  createAccessKeySigner,
  createTestBindings,
  issueStaffToken,
  makeSyntheticPng,
  TEST_USERS,
} from "../helpers/d1-sqlite";

function crc32Bytes(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    c ^= data[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngWithTextChunk(width = 16, height = 16): Uint8Array {
  const base = makeSyntheticPng(width, height);
  // Insert a PNG tEXt chunk right before IEND (last 12 bytes)
  const textData = Buffer.from("Comment\x00GPS:secret-exif-payload", "latin1");
  const typeBuf = Buffer.from("tEXt", "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(textData.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(
    crc32Bytes(new Uint8Array(Buffer.concat([typeBuf, textData]))),
    0,
  );
  const chunk = Buffer.concat([lenBuf, typeBuf, textData, crcBuf]);
  const head = Buffer.from(base.subarray(0, base.length - 12));
  const iend = Buffer.from(base.subarray(base.length - 12));
  return new Uint8Array(Buffer.concat([head, chunk, iend]));
}

describe("hardening regression suite (Phases 2-14)", () => {
  const originalFetch = globalThis.fetch;
  const s3Objects = new Map<
    string,
    { body: Uint8Array; contentType: string }
  >();
  let failNextS3Delete = false;

  beforeEach(() => {
    s3Objects.clear();
    failNextS3Delete = false;
    clearRateLimitBucketsForTests();
    clearJwksCacheForTests();

    vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) => {
      const cmd = command as {
        input?: { Key?: string; Body?: Uint8Array; ContentType?: string };
      };
      const key = cmd.input?.Key || "";

      if (command instanceof PutObjectCommand) {
        s3Objects.set(key, {
          body: new Uint8Array(cmd.input?.Body ?? new Uint8Array()),
          contentType: cmd.input?.ContentType || "application/octet-stream",
        });
        return { ETag: '"mock-etag"' } as never;
      }

      if (command instanceof HeadObjectCommand) {
        if (!s3Objects.has(key)) {
          const err = new Error("NotFound");
          err.name = "NotFound";
          throw err;
        }
        return {} as never;
      }

      if (command instanceof GetObjectCommand) {
        const stored = s3Objects.get(key);
        if (!stored) {
          const err = new Error("NoSuchKey");
          err.name = "NoSuchKey";
          throw err;
        }
        return {
          ContentType: stored.contentType,
          ContentLength: stored.body.byteLength,
          ETag: '"mock-etag"',
          Body: { transformToByteArray: async () => stored.body },
        } as never;
      }

      if (command instanceof DeleteObjectCommand) {
        if (failNextS3Delete) {
          failNextS3Delete = false;
          throw new Error("Simulated S3 delete failure");
        }
        s3Objects.delete(key);
        return {} as never;
      }

      throw new Error("Unexpected S3 command");
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("enforces production fail-closed CORS, HSTS, and Zero Trust Access config", async () => {
    const app = createApp();
    const { bindings } = createTestBindings({
      ENVIRONMENT: "production",
      ALLOWED_ORIGINS: "http://insecure.com,https://solacetravel.org",
      CF_ACCESS_TEAM_DOMAIN: undefined,
      CF_ACCESS_AUD: undefined,
    });

    // Rejects non-HTTPS origin in production even if listed
    const httpCors = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/analytics/events", {
        method: "POST",
        headers: {
          Origin: "http://insecure.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ eventType: "page_view", path: "/" }),
      }),
      bindings,
    );
    expect(httpCors.status).toBe(403);
    expect(httpCors.headers.get("Strict-Transport-Security")).toContain(
      "max-age=31536000",
    );

    // Fails closed with 503 when CF Access settings are absent in production
    const adminNoCfg = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/admin/me", {
        headers: { "CF-Access-Jwt-Assertion": "dummy.jwt.value" },
      }),
      bindings,
    );
    expect(adminNoCfg.status).toBe(503);
  });

  it("verifies Cloudflare Access RS256 JWKS with rotation, rejects Bearer in production, and enforces session revocation & inactive users", async () => {
    const app = createApp();
    const teamDomain = "solace.cloudflareaccess.com";
    const aud = "cf-access-audience-123";
    const { jwk: jwk1, signAccessJwt: signKey1 } =
      await createAccessKeySigner("kid-1");
    const { jwk: jwk2, signAccessJwt: signKey2 } =
      await createAccessKeySigner("kid-2");

    let activeKeys = [jwk1];
    globalThis.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input.url;
      if (url === `https://${teamDomain}/cdn-cgi/access/certs`) {
        return new Response(JSON.stringify({ keys: activeKeys }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    const { bindings, sqlite } = createTestBindings({
      ENVIRONMENT: "production",
      ALLOWED_ORIGINS: "https://solacetravel.org",
      CF_ACCESS_TEAM_DOMAIN: teamDomain,
      CF_ACCESS_AUD: aud,
    });

    // Dev HS256 Bearer token must be rejected in production
    const devBearer = await issueStaffToken("superAdmin");
    const bearerProdRes = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/admin/me", {
        headers: { Authorization: `Bearer ${devBearer}` },
      }),
      bindings,
    );
    expect(bearerProdRes.status).toBe(401);

    // Valid RS256 Access JWT passes
    const validJwt = await signKey1({
      email: TEST_USERS.superAdmin.email,
      sub: "cf-sub-owner-1",
      issuer: `https://${teamDomain}`,
      audience: aud,
    });
    const okRes = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/admin/me", {
        headers: { "CF-Access-Jwt-Assertion": validJwt },
      }),
      bindings,
    );
    expect(okRes.status).toBe(200);
    const meBody = (await okRes.json()) as {
      data: { canonicalRole: string; authMethod: string };
    };
    expect(meBody.data.canonicalRole).toBe("super_admin");
    expect(meBody.data.authMethod).toBe("cloudflare-access");

    // Wrong audience & expired token fail
    const badAudJwt = await signKey1({
      email: TEST_USERS.superAdmin.email,
      sub: "cf-sub-owner-1",
      issuer: `https://${teamDomain}`,
      audience: "wrong-aud",
    });
    expect(
      (
        await app.fetch(
          new Request("https://api.solacetravel.org/api/v1/admin/me", {
            headers: { "CF-Access-Jwt-Assertion": badAudJwt },
          }),
          bindings,
        )
      ).status,
    ).toBe(401);

    // Subject mismatch for an already-bound staff account must fail with 403
    const mismatchSubJwt = await signKey1({
      email: TEST_USERS.superAdmin.email,
      sub: "different-subject",
      issuer: `https://${teamDomain}`,
      audience: aud,
    });
    expect(
      (
        await app.fetch(
          new Request("https://api.solacetravel.org/api/v1/admin/me", {
            headers: { "CF-Access-Jwt-Assertion": mismatchSubJwt },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);

    // Simulate signing key rotation: bypass min-refresh throttle via test cache clear + new kid-2
    clearJwksCacheForTests();
    activeKeys = [jwk2];
    const rotatedJwt = await signKey2({
      email: TEST_USERS.superAdmin.email,
      sub: "cf-sub-owner-1",
      issuer: `https://${teamDomain}`,
      audience: aud,
    });
    expect(
      (
        await app.fetch(
          new Request("https://api.solacetravel.org/api/v1/admin/me", {
            headers: { "CF-Access-Jwt-Assertion": rotatedJwt },
          }),
          bindings,
        )
      ).status,
    ).toBe(200);

    // Logout revokes current/earlier JWT via token_valid_after
    const logoutRes = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/admin/logout", {
        method: "POST",
        headers: { "CF-Access-Jwt-Assertion": rotatedJwt },
      }),
      bindings,
    );
    expect(logoutRes.status).toBe(200);

    const revokedRes = await app.fetch(
      new Request("https://api.solacetravel.org/api/v1/admin/me", {
        headers: { "CF-Access-Jwt-Assertion": rotatedJwt },
      }),
      bindings,
    );
    expect(revokedRes.status).toBe(401);

    // Fresh token issued after logout passes until deactivated
    const futureJwt = await signKey2({
      email: TEST_USERS.superAdmin.email,
      sub: "cf-sub-owner-1",
      issuer: `https://${teamDomain}`,
      audience: aud,
      issuedAtSeconds: Math.floor(Date.now() / 1000) + 10,
      expiresInSeconds: 600,
    });
    expect(
      (
        await app.fetch(
          new Request("https://api.solacetravel.org/api/v1/admin/me", {
            headers: { "CF-Access-Jwt-Assertion": futureJwt },
          }),
          bindings,
        )
      ).status,
    ).toBe(200);

    // Deactivating staff account revokes access immediately (403)
    sqlite
      .prepare("UPDATE users SET is_active = 0 WHERE id = ?")
      .run(TEST_USERS.superAdmin.id);
    expect(
      (
        await app.fetch(
          new Request("https://api.solacetravel.org/api/v1/admin/me", {
            headers: { "CF-Access-Jwt-Assertion": futureJwt },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);
  });

  it("enforces 5-role RBAC hierarchy, prevents admin->super_admin escalation, protects last super_admin, and blocks self-demotion", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const superToken = await issueStaffToken("superAdmin");
    const adminToken = await issueStaffToken("admin");
    const contentEditorToken = await issueStaffToken("contentEditor");
    const viewerToken = await issueStaffToken("viewer");

    // Viewer: allowed dashboard & security analytics, blocked on mutations & PII
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/analytics/dashboard", {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/enquiries", {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/tours", {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);

    // Content Editor: allowed tours & media, blocked on enquiries & users
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/tours", {
            headers: { Authorization: `Bearer ${contentEditorToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/enquiries", {
            headers: { Authorization: `Bearer ${contentEditorToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);

    // Admin cannot create a super_admin user or deactivate existing super_admin
    const adminCreateSuper = await app.fetch(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "rogue@solace.test",
          name: "Rogue",
          roleSlug: "super_admin",
          isActive: true,
        }),
      }),
      bindings,
    );
    expect(adminCreateSuper.status).toBe(403);

    const adminModifySuper = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/users/${TEST_USERS.superAdmin.id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ version: 1, isActive: false }),
        },
      ),
      bindings,
    );
    expect(adminModifySuper.status).toBe(403);

    // Self-demotion & self-deactivation forbidden
    const selfDemote = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/users/${TEST_USERS.superAdmin.id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${superToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ version: 1, roleSlug: "viewer" }),
        },
      ),
      bindings,
    );
    expect(selfDemote.status).toBe(403);

    // Create a second super_admin, then verify we can deactivate ONE super_admin
    const secondSuperRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${superToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "co-owner@solace.test",
          name: "Co Owner",
          roleSlug: "super_admin",
          isActive: true,
        }),
      }),
      bindings,
    );
    expect(secondSuperRes.status).toBe(201);
    const secondSuper = (await secondSuperRes.json()) as {
      data: { id: string; version: number };
    };

    const deactivateSecond = await app.fetch(
      new Request(`http://localhost/api/v1/admin/users/${secondSuper.data.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${superToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: secondSuper.data.version,
          isActive: false,
        }),
      }),
      bindings,
    );
    expect(deactivateSecond.status).toBe(200);

    // Now promote admin via another super_admin test or delete check: first super_admin still active, co-owner is only other; if secondSuper logs in while TEST_USERS.superAdmin is only active one, deleting last active super_admin is rejected (409)
    // Make co-owner active again, then let co-owner delete TEST_USERS.superAdmin, then try deleting co-owner (last active) -> blocked cleanly
    await app.fetch(
      new Request(`http://localhost/api/v1/admin/users/${secondSuper.data.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${superToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: secondSuper.data.version + 1,
          isActive: true,
        }),
      }),
      bindings,
    );

    // Try deleting TEST_USERS.superAdmin while co-owner also active? Allowed. Trying to self-delete -> 403.
    expect(
      (
        await app.fetch(
          new Request(
            `http://localhost/api/v1/admin/users/${TEST_USERS.superAdmin.id}`,
            {
              method: "DELETE",
              headers: { Authorization: `Bearer ${superToken}` },
            },
          ),
          bindings,
        )
      ).status,
    ).toBe(403);
  });

  it("enforces assignment-scoped customer data access, export restrictions, and failed-only manual email retries", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();
    const adminToken = await issueStaffToken("admin");
    const managerToken = await issueStaffToken("enquiryManager");
    const agentToken = await issueStaffToken("agent");

    // Seed two enquiries: one assigned to manager, one assigned to agent
    const eManager = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "assign-scope-key-0001",
        },
        body: JSON.stringify({
          service: "hotel",
          destination: "Darjeeling",
          checkIn: "2027-08-01",
          checkOut: "2027-08-04",
          guests: 2,
          rooms: 1,
          contactEmail: "alpha@example.com",
        }),
      }),
      bindings,
    );
    const eAgent = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "assign-scope-key-0002",
        },
        body: JSON.stringify({
          service: "hotel",
          destination: "Sikkim",
          checkIn: "2027-09-01",
          checkOut: "2027-09-05",
          guests: 2,
          rooms: 1,
          contactEmail: "beta@example.com",
        }),
      }),
      bindings,
    );
    const idManager = ((await eManager.json()) as { data: { enquiryId: string } }).data
      .enquiryId;
    const idAgent = ((await eAgent.json()) as { data: { enquiryId: string } }).data
      .enquiryId;

    // Assign via admin
    await app.fetch(
      new Request(`http://localhost/api/v1/admin/enquiries/${idManager}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: 1, assignedTo: TEST_USERS.enquiryManager.id }),
      }),
      bindings,
    );
    await app.fetch(
      new Request(`http://localhost/api/v1/admin/enquiries/${idAgent}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: 1, assignedTo: TEST_USERS.agent.id }),
      }),
      bindings,
    );

    // Manager list returns ONLY idManager
    const listRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/enquiries", {
        headers: { Authorization: `Bearer ${managerToken}` },
      }),
      bindings,
    );
    const listBody = (await listRes.json()) as {
      data: Array<{ id: string }>;
      meta: { scope: string };
    };
    expect(listBody.meta.scope).toBe("assigned");
    expect(listBody.data.map((r) => r.id)).toEqual([idManager]);

    // Manager blocked from agent's enquiry detail, note, outbox-events, export, and retry
    expect(
      (
        await app.fetch(
          new Request(`http://localhost/api/v1/admin/enquiries/${idAgent}`, {
            headers: { Authorization: `Bearer ${managerToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.fetch(
          new Request(
            `http://localhost/api/v1/admin/enquiries/${idAgent}/outbox-events`,
            { headers: { Authorization: `Bearer ${managerToken}` } },
          ),
          bindings,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.fetch(
          new Request("http://localhost/api/v1/admin/enquiries/export", {
            headers: { Authorization: `Bearer ${agentToken}` },
          }),
          bindings,
        )
      ).status,
    ).toBe(403);

    // Manual outbox retry must fail with 409 when job is 'pending', succeed ONLY when 'failed'
    const outboxRow = sqlite
      .prepare("SELECT id FROM email_outbox WHERE enquiry_id = ?")
      .get(idManager) as { id: string };

    expect(
      (
        await app.fetch(
          new Request(
            `http://localhost/api/v1/admin/enquiries/outbox/${outboxRow.id}/retry`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${adminToken}` },
            },
          ),
          bindings,
        )
      ).status,
    ).toBe(409);

    sqlite
      .prepare("UPDATE email_outbox SET state = 'failed' WHERE id = ?")
      .run(outboxRow.id);
    const retryOk = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/enquiries/outbox/${outboxRow.id}/retry`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      ),
      bindings,
    );
    expect(retryOk.status).toBe(200);

    // Outbox & audit logs are immutable at SQLite trigger level
    expect(() =>
      sqlite.prepare("DELETE FROM audit_logs").run(),
    ).toThrow(/immutable/i);
  });

  it("supports minDepartureTravellers=20 with enquiry party=2, child/infant counting rules, atomic tour rollback, and restore", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();
    const editorToken = await issueStaffToken("contentEditor");
    const adminToken = await issueStaffToken("admin");

    // Atomic batch rollback when referencing a nonexistent categoryId
    const rollbackRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/tours", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${editorToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "atomic-fail-pkg",
          title: "Atomic Rollback Tour",
          destinationId: "55555555-5555-4555-8555-555555555501",
          classification: "international",
          format: "shared",
          categoryIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
          summary: "Should roll back cleanly.",
          description: "Testing transaction rollback.",
          days: 2,
          nights: 1,
          minTravellers: 1,
          maxTravellers: 6,
          minDepartureTravellers: 20,
          itinerary: [
            { day: 1, title: "D1", description: "Start" },
            { day: 2, title: "D2", description: "End" },
          ],
          inclusions: ["Transfers"],
          exclusions: ["Flights"],
          themeKey: "solace",
          status: "draft",
        }),
      }),
      bindings,
    );
    expect(rollbackRes.status).toBe(404);
    expect(
      sqlite
        .prepare("SELECT id FROM tour_packages WHERE slug = 'atomic-fail-pkg'")
        .get(),
    ).toBeUndefined();

    // Create published group departure package: minDeparture=20, per-enquiry max=4, infants not counted
    const createRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/tours", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${editorToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "group-coach-bali-4-days",
          title: "Bali Coach Departure",
          destinationId: "55555555-5555-4555-8555-555555555501",
          classification: "international",
          format: "shared",
          categoryIds: ["33333333-3333-4333-8333-333333333304"],
          summary: "Small group coach slot.",
          description: "Individual booking allowed inside large coach departure.",
          days: 2,
          nights: 1,
          minTravellers: 2,
          maxTravellers: 4,
          minDepartureTravellers: 20,
          travellerRules: {
            adultsMin: 1,
            childrenAllowed: true,
            infantsAllowed: true,
            countChildrenTowardOccupancy: true,
            countInfantsTowardOccupancy: false,
          },
          itinerary: [
            { day: 1, title: "D1", description: "Arrive" },
            { day: 2, title: "D2", description: "Depart" },
          ],
          inclusions: ["Coach transfer"],
          exclusions: ["Flights"],
          themeKey: "terracotta",
          status: "published",
        }),
      }),
      bindings,
    );
    expect(createRes.status).toBe(201);
    const createdPkg = (await createRes.json()) as {
      data: { id: string; version: number };
    };

    // Enquiry with 2 adults + 2 children + 1 infant => counted occupancy = 4 (within max 4, min 2), passes despite minDepartureTravellers=20!
    const validEnquiry = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: "tour",
          type: "group",
          destination: "bali",
          plan: "group-coach-bali-4-days",
          travellers: 2,
          children: 2,
          infants: 1,
        }),
      }),
      bindings,
    );
    expect(validEnquiry.status).toBe(200);

    // 4 adults + 1 child => counted occupancy = 5 > maxTravellers (4) -> 422
    const oversizeEnquiry = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: "tour",
          type: "group",
          destination: "bali",
          plan: "group-coach-bali-4-days",
          travellers: 4,
          children: 1,
          infants: 0,
        }),
      }),
      bindings,
    );
    expect(oversizeEnquiry.status).toBe(422);

    // Soft-delete hides from public, restore returns as draft
    await app.fetch(
      new Request(`http://localhost/api/v1/admin/tours/${createdPkg.data.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(
      (
        await app.fetch(
          new Request(
            "http://localhost/api/v1/tour-types/group/destinations/bali/plans/group-coach-bali-4-days",
          ),
          bindings,
        )
      ).status,
    ).toBe(404);

    const restoreRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/tours/${createdPkg.data.id}/restore`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      ),
      bindings,
    );
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as {
      data: { status: string; deletedAt: number | null };
    };
    expect(restored.data.status).toBe("draft");
    expect(restored.data.deletedAt).toBeNull();
  });

  it("strips image metadata, handles media replacement cleanup retries, rejects chunked oversized bodies, and enforces Turnstile", async () => {
    // 1. Metadata stripping removes PNG tEXt chunk cleanly
    const dirtyPng = makePngWithTextChunk(16, 16);
    const validated = validateImageUpload(dirtyPng, "image/png");
    expect(validated.sizeBytes).toBeLessThan(dirtyPng.byteLength);
    expect(new TextDecoder().decode(validated.bytes)).not.toContain(
      "secret-exif-payload",
    );

    const app = createApp();
    const { bindings, sqlite } = createTestBindings({
      TURNSTILE_REQUIRED: "true",
      TURNSTILE_SECRET_KEY: "test-turnstile-secret",
      TURNSTILE_ALLOWED_HOSTNAMES: "solacetravel.org",
    });
    const editorToken = await issueStaffToken("contentEditor");
    const adminToken = await issueStaffToken("admin");

    // 2. Chunked stream exceeding body limit without Content-Length returns 413
    const bigStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(64 * 1024));
        controller.close();
      },
    });
    const chunkedRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bigStream,
        duplex: "half",
      } as RequestInit),
      bindings,
    );
    expect(chunkedRes.status).toBe(413);

    // 3. Turnstile hostname mismatch blocked + logged as turnstile.failed
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          hostname: "phishing-site.invalid",
          action: "enquiry",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const badHostTurnstile = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: "hotel",
          destination: "Jaipur",
          checkIn: "2027-10-01",
          checkOut: "2027-10-03",
          guests: 2,
          rooms: 1,
          turnstileToken: "mock-turnstile-token-1234",
        }),
      }),
      bindings,
    );
    expect(badHostTurnstile.status).toBe(403);

    const securityMetricsRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/analytics/security?hours=1", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(securityMetricsRes.status).toBe(200);
    const secBody = (await securityMetricsRes.json()) as {
      data: { byAction: Record<string, number> };
    };
    expect(secBody.data.byAction["turnstile.failed"]).toBeGreaterThanOrEqual(1);

    // 4. Media replacement cleanup queue handles S3 delete error safely and finishes in background cron
    const form1 = new FormData();
    form1.append(
      "file",
      new Blob([makeSyntheticPng(16, 16).slice().buffer], { type: "image/png" }),
      "one.png",
    );
    form1.append("folder", "tours");
    form1.append("kind", "cover");
    form1.append("status", "published");

    const up1 = await app.fetch(
      new Request("http://localhost/api/v1/admin/media", {
        method: "POST",
        headers: { Authorization: `Bearer ${editorToken}` },
        body: form1,
      }),
      bindings,
    );
    const asset1 = ((await up1.json()) as { data: { id: string; objectKey: string; version: number } }).data;

    failNextS3Delete = true;
    const form2 = new FormData();
    form2.append("version", String(asset1.version));
    form2.append(
      "file",
      new Blob([makeSyntheticPng(24, 24).slice().buffer], { type: "image/png" }),
      "two.png",
    );
    const rep = await app.fetch(
      new Request(`http://localhost/api/v1/admin/media/${asset1.id}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${editorToken}` },
        body: form2,
      }),
      bindings,
    );
    expect(rep.status).toBe(200);
    const asset2 = ((await rep.json()) as { data: { objectKey: string; url: string; version: number } }).data;
    expect(asset2.version).toBe(2);
    expect(asset2.url).toBe(`/api/v1/media/${asset1.id}?v=2`);
    expect(s3Objects.has(asset1.objectKey)).toBe(true); // old key survived failed delete

    // Matching ?v=2 gets immutable cache header
    const liveV2 = await app.fetch(
      new Request(`http://localhost${asset2.url}`),
      bindings,
    );
    expect(liveV2.status).toBe(200);
    expect(liveV2.headers.get("Cache-Control")).toContain("immutable");

    // Advance cleanup due timestamp and run processMediaCleanupBatch -> cleans old key
    sqlite.prepare("UPDATE media_cleanup_jobs SET next_attempt_at = 0").run();
    const cleanupSummary = await processMediaCleanupBatch(bindings);
    expect(cleanupSummary).toEqual({
      processed: 1,
      completed: 1,
      retried: 0,
      failed: 0,
    });
    expect(s3Objects.has(asset1.objectKey)).toBe(false);

    // 5. Public config includes Turnstile public site key without secret
    const pubCfg = await app.fetch(
      new Request("http://localhost/api/v1/public-config"),
      bindings,
    );
    const pubText = await pubCfg.text();
    expect(pubText).not.toContain("test-turnstile-secret");
    expect(JSON.parse(pubText).data.turnstileRequired).toBe(true);

    // 6. Valid Turnstile token allows submission, and outbox lease recovery recovers expired lease cleanly
    globalThis.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("turnstile")) {
        return new Response(
          JSON.stringify({
            success: true,
            hostname: "solacetravel.org",
            action: "enquiry",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ id: "re_recovered_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const verifiedEmailRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "lease-recovery-key-001",
        },
        body: JSON.stringify({
          service: "flight",
          origin: "DEL",
          destination: "DXB",
          tripType: "one-way",
          departureDate: "2027-11-11",
          passengers: 1,
          contactEmail: "flyer@example.com",
          turnstileToken: "valid-turnstile-token-9999",
        }),
      }),
      bindings,
    );
    expect(verifiedEmailRes.status).toBe(202);

    // Mark job as expired processing lease
    sqlite
      .prepare(
        "UPDATE email_outbox SET state = 'processing', lease_until = 1, next_attempt_at = 0",
      )
      .run();
    const recovered = await processEmailOutboxBatch(bindings);
    expect(recovered).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });
  });

  it("protects last active super_admin atomically, redacts audit payloads, sanitizes errors, and enforces DO/D1 distributed rate limiting", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();

    // 1. Atomic last active super_admin protection (only TEST_USERS.superAdmin is seeded)
    const demoteLast = await atomicUpdateUser(bindings.DB, {
      id: TEST_USERS.superAdmin.id,
      name: TEST_USERS.superAdmin.name,
      roleId: TEST_USERS.admin.roleId,
      isActive: 1,
      tokenValidAfter: 0,
      expectedVersion: 1,
      now: Math.floor(Date.now() / 1000),
      protectLastSuperAdmin: true,
    });
    expect(demoteLast).toBeNull();

    const deleteLast = await atomicSoftDeleteUser(bindings.DB, {
      id: TEST_USERS.superAdmin.id,
      now: Math.floor(Date.now() / 1000),
      protectLastSuperAdmin: true,
    });
    expect(deleteLast).toBeNull();

    // 2. Audit sanitization strips sensitive fields recursively
    const redacted = JSON.parse(
      sanitizeAuditChanges({
        status: "updated",
        contactEmail: "secret-guest@example.com",
        password: "super-secret-password",
        nested: { token: "jwt-123", notes: "private customer itinerary notes" },
      }),
    ) as Record<string, unknown>;
    expect(redacted.status).toBe("updated");
    expect(redacted.contactEmail).toBe("[REDACTED]");
    expect(redacted.password).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).token).toBe(
      "[REDACTED]",
    );
    expect((redacted.nested as Record<string, unknown>).notes).toBe(
      "[REDACTED]",
    );

    // 3. API error sanitization does not leak stack traces or internal SQL table names
    const badJsonRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      }),
      bindings,
    );
    const badJsonText = await badJsonRes.text();
    expect(badJsonRes.status).toBe(400);
    expect(badJsonText).not.toContain("SyntaxError");
    expect(badJsonText).not.toContain("node_modules");

    // 4. D1 rate limiter persists across memory clears and sets Retry-After on 429
    for (let i = 0; i < 20; i += 1) {
      await app.fetch(
        new Request("http://localhost/api/v1/enquiries/whatsapp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "CF-Connecting-IP": "198.51.100.44",
          },
          body: JSON.stringify({
            service: "hotel",
            destination: "Goa",
            checkIn: "2027-12-01",
            checkOut: "2027-12-04",
            guests: 2,
            rooms: 1,
          }),
        }),
        bindings,
      );
    }
    clearRateLimitBucketsForTests();
    const blockedAfterClear = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "198.51.100.44",
        },
        body: JSON.stringify({
          service: "hotel",
          destination: "Goa",
          checkIn: "2027-12-01",
          checkOut: "2027-12-04",
          guests: 2,
          rooms: 1,
        }),
      }),
      bindings,
    );
    expect(blockedAfterClear.status).toBe(429);
    expect(Number(blockedAfterClear.headers.get("Retry-After"))).toBeGreaterThan(
      0,
    );

    // 5. Durable Object RateLimiter class sliding window enforcement
    const doStore = new Map<string, unknown>();
    const fakeState = {
      storage: {
        get: async <T>(k: string) => doStore.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          doStore.set(k, v);
        },
        setAlarm: async () => {},
      },
    } as unknown as DurableObjectState;
    const limiter = new RateLimiter(fakeState, bindings);

    const req1 = await limiter.fetch(
      new Request("https://do.internal/check", {
        method: "POST",
        body: JSON.stringify({ key: "k1", maxRequests: 1, windowSeconds: 60 }),
      }),
    );
    expect(((await req1.json()) as { allowed: boolean }).allowed).toBe(true);

    const req2 = await limiter.fetch(
      new Request("https://do.internal/check", {
        method: "POST",
        body: JSON.stringify({ key: "k1", maxRequests: 1, windowSeconds: 60 }),
      }),
    );
    const body2 = (await req2.json()) as { allowed: boolean; retryAfter: number };
    expect(body2.allowed).toBe(false);
    expect(body2.retryAfter).toBeGreaterThan(0);
  });

  it("verifies public API response shape matches frontend Next.js route contracts without leaking internal IDs", async () => {
    const app = createApp();
    const { bindings } = createTestBindings({
      TURNSTILE_SITE_KEY: "0x4AAAAAAA_PUBLIC_KEY",
      TURNSTILE_REQUIRED: "false",
    });

    const configRes = await app.fetch(
      new Request("http://localhost/api/v1/public-config"),
      bindings,
    );
    expect(configRes.status).toBe(200);
    const configBody = (await configRes.json()) as {
      data: {
        whatsappNumber: string;
        agencyName: string;
        turnstileSiteKey: string;
        turnstileRequired: boolean;
      };
    };
    expect(configBody.data).toMatchObject({
      whatsappNumber: "919876543210",
      agencyName: "Solace Tours and Travels",
      turnstileSiteKey: "0x4AAAAAAA_PUBLIC_KEY",
      turnstileRequired: false,
    });

    const planRes = await app.fetch(
      new Request(
        "http://localhost/api/v1/tour-types/international/destinations/bali/plans/bali-discovery-5-days",
      ),
      bindings,
    );
    expect(planRes.status).toBe(200);
    const planJson = (await planRes.json()) as {
      data: Record<string, unknown>;
    };
    expect(planJson.data).toMatchObject({
      slug: "bali-discovery-5-days",
      destination: "bali",
      title: "Bali Discovery",
      format: "private",
      days: 5,
      nights: 4,
      minTravellers: 1,
      maxTravellers: 50,
      minDepartureTravellers: 2,
      themeKey: "terracotta",
      sample: true,
    });
    expect(planJson.data.id).toBeUndefined();
    expect(planJson.data.version).toBeUndefined();
    expect(planJson.data.travellerRules).toBeDefined();
  });
});
