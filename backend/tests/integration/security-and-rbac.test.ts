import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { clearRateLimitBucketsForTests } from "../../src/middleware/rate-limit";
import {
  createTestBindings,
  issueStaffToken,
  makeSyntheticPng,
} from "../helpers/d1-sqlite";

describe("security controls, RBAC, media lifecycle, and audit logs", () => {
  const s3Objects = new Map<
    string,
    { body: Uint8Array; contentType: string }
  >();

  beforeEach(() => {
    s3Objects.clear();
    clearRateLimitBucketsForTests();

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
          Body: {
            transformToByteArray: async () => stored.body,
          },
        } as never;
      }

      if (command instanceof HeadObjectCommand) {
        if (!s3Objects.has(key)) {
          const err = new Error("NotFound");
          err.name = "NotFound";
          throw err;
        }
        return {} as never;
      }

      if (command instanceof DeleteObjectCommand) {
        s3Objects.delete(key);
        return {} as never;
      }

      throw new Error("Unexpected S3 command");
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("denies unauthenticated access to protected endpoints by default", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();

    const paths = [
      ["GET", "/api/v1/admin/me"],
      ["GET", "/api/v1/admin/users"],
      ["GET", "/api/v1/admin/tours"],
      ["GET", "/api/v1/admin/enquiries"],
      ["GET", "/api/v1/admin/audit-logs"],
      ["PUT", "/api/v1/admin/settings/whatsapp_number"],
    ] as const;

    for (const [method, path] of paths) {
      const res = await app.fetch(
        new Request(`http://localhost${path}`, { method }),
        bindings,
      );
      expect(res.status).toBe(401);
    }
  });

  it("blocks development token minting when ENVIRONMENT is production", async () => {
    const app = createApp();
    const { bindings } = createTestBindings({ ENVIRONMENT: "production" });

    const res = await app.fetch(
      new Request("http://localhost/api/v1/admin/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@solace.test",
          secret: bindings.ADMIN_JWT_SECRET,
        }),
      }),
      bindings,
    );
    expect(res.status).toBe(403);
  });

  it("enforces role permissions across enquiry_agent, editor, and admin", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const agentToken = await issueStaffToken("agent");
    const editorToken = await issueStaffToken("editor");

    // Enquiry agent can view enquiries, but cannot manage users, tours, settings, or audit logs
    const agentEnquiries = await app.fetch(
      new Request("http://localhost/api/v1/admin/enquiries", {
        headers: { Authorization: `Bearer ${agentToken}` },
      }),
      bindings,
    );
    expect(agentEnquiries.status).toBe(200);

    const agentCreateTour = await app.fetch(
      new Request("http://localhost/api/v1/admin/tours", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${agentToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      }),
      bindings,
    );
    expect(agentCreateTour.status).toBe(403);

    const agentAudit = await app.fetch(
      new Request("http://localhost/api/v1/admin/audit-logs", {
        headers: { Authorization: `Bearer ${agentToken}` },
      }),
      bindings,
    );
    expect(agentAudit.status).toBe(403);

    // Editor cannot view users or delete media assets
    const editorUsers = await app.fetch(
      new Request("http://localhost/api/v1/admin/users", {
        headers: { Authorization: `Bearer ${editorToken}` },
      }),
      bindings,
    );
    expect(editorUsers.status).toBe(403);

    const editorDeleteMedia = await app.fetch(
      new Request(
        "http://localhost/api/v1/admin/media/44444444-4444-4444-8444-444444444401",
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${editorToken}` },
        },
      ),
      bindings,
    );
    expect(editorDeleteMedia.status).toBe(403);
  });

  it("manages media upload, draft visibility gating, tour optimistic locking, shared-media delete guard, and audit trail", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const editorToken = await issueStaffToken("editor");
    const adminToken = await issueStaffToken("admin");

    // 1. Editor uploads draft image
    const pngBytes = makeSyntheticPng(20, 20);
    const form = new FormData();
    form.append(
      "file",
      new Blob([pngBytes.slice().buffer], { type: "image/png" }),
      "cover.png",
    );
    form.append("folder", "tours");
    form.append("kind", "cover");
    form.append("alt", "Alpine meadow ridge");
    form.append("status", "draft");

    const uploadRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/media", {
        method: "POST",
        headers: { Authorization: `Bearer ${editorToken}` },
        body: form,
      }),
      bindings,
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as {
      data: { id: string; objectKey: string; url: string; version: number };
    };
    expect(s3Objects.has(uploaded.data.objectKey)).toBe(true);
    expect(uploaded.data.url).toBe(
      `/api/v1/media/${uploaded.data.id}?v=${uploaded.data.version}`,
    );

    // Draft image must not be publicly served
    const publicDraftRes = await app.fetch(
      new Request(`http://localhost${uploaded.data.url}`),
      bindings,
    );
    expect(publicDraftRes.status).toBe(404);

    // 2. Editor publishes image via replacement metadata PUT
    const replaceForm = new FormData();
    replaceForm.append("version", String(uploaded.data.version));
    replaceForm.append("status", "published");
    replaceForm.append("alt", "Published alpine meadow");

    const publishMediaRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/media/${uploaded.data.id}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${editorToken}` },
        body: replaceForm,
      }),
      bindings,
    );
    expect(publishMediaRes.status).toBe(200);

    // Now public delivery returns bytes + nosniff header
    const publicLiveRes = await app.fetch(
      new Request(`http://localhost${uploaded.data.url}`),
      bindings,
    );
    expect(publicLiveRes.status).toBe(200);
    expect(publicLiveRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(publicLiveRes.headers.get("Content-Type")).toBe("image/png");

    // 3. Editor creates a tour referencing the uploaded media
    const createTourRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/tours", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${editorToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "sikkim-alpine-trail-3-days",
          title: "Sikkim Alpine Trail",
          destinationId: "55555555-5555-4555-8555-555555555502",
          classification: "domestic",
          format: "private",
          categoryIds: ["33333333-3333-4333-8333-333333333301"],
          summary: "Quiet mountain ridge itinerary.",
          description: "Three calm days exploring alpine passes in Sikkim.",
          days: 3,
          nights: 2,
          itinerary: [
            { day: 1, title: "Arrive", description: "Arrive and settle." },
            { day: 2, title: "Ridge", description: "Scenic drive and walk." },
            { day: 3, title: "Depart", description: "Return transfer." },
          ],
          inclusions: ["Private car"],
          exclusions: ["Flights"],
          coverImageId: uploaded.data.id,
          themeKey: "alpine",
          status: "published",
        }),
      }),
      bindings,
    );
    expect(createTourRes.status).toBe(201);
    const createdTour = (await createTourRes.json()) as {
      data: { id: string; version: number };
    };

    // 4. Optimistic locking: valid update bumps version, stale update triggers 409
    const firstPatch = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/tours/${createdTour.data.id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${editorToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            version: createdTour.data.version,
            summary: "Updated calm alpine ridge itinerary.",
          }),
        },
      ),
      bindings,
    );
    expect(firstPatch.status).toBe(200);

    const stalePatch = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/tours/${createdTour.data.id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${editorToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            version: createdTour.data.version,
            summary: "Stale concurrent write.",
          }),
        },
      ),
      bindings,
    );
    expect(stalePatch.status).toBe(409);

    // 5. Admin cannot delete referenced media (409 guard)
    const guardedDeleteRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/media/${uploaded.data.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(guardedDeleteRes.status).toBe(409);

    // Soft-delete package, then delete unreferenced media cleanly
    const delTourRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/tours/${createdTour.data.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      ),
      bindings,
    );
    expect(delTourRes.status).toBe(200);

    const delMediaRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/media/${uploaded.data.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(delMediaRes.status).toBe(200);
    expect(s3Objects.has(uploaded.data.objectKey)).toBe(false);

    // 6. Verify audit logs recorded all mutations
    const auditRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/audit-logs", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as {
      data: Array<{ action: string }>;
    };
    const actions = auditJson.data.map((a) => a.action);
    expect(actions).toContain("media.upload");
    expect(actions).toContain("tour_package.create");
    expect(actions).toContain("media.delete");
  });

  it("blocks disallowed cross-origin state-changing requests and rate limits abuse", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();

    const evilCors = await app.fetch(
      new Request("http://localhost/api/v1/analytics/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil-attacker.example",
        },
        body: JSON.stringify({ eventType: "page_view", path: "/" }),
      }),
      bindings,
    );
    expect(evilCors.status).toBe(403);

    // Exhaust email enquiry limit (10 requests per 60s window)
    const body = JSON.stringify({
      service: "hotel",
      destination: "Jaipur",
      checkIn: "2027-07-01",
      checkOut: "2027-07-03",
      guests: 2,
      rooms: 1,
      contactWhatsapp: "+91 98765 43210",
      contactEmail: "test@example.com",
    });

    for (let i = 0; i < 10; i += 1) {
      const res = await app.fetch(
        new Request("http://localhost/api/v1/enquiries/email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "CF-Connecting-IP": "203.0.113.77",
            "Idempotency-Key": `rate-limit-test-key-${String(i).padStart(6, "0")}`,
          },
          body,
        }),
        bindings,
      );
      expect(res.status).toBe(202);
    }

    const blockedRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "203.0.113.77",
          "Idempotency-Key": "rate-limit-test-key-000011",
        },
        body,
      }),
      bindings,
    );
    expect(blockedRes.status).toBe(429);
  });

  it("returns tourCount per destination and filters admin tours by destinationId", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const adminToken = await issueStaffToken("admin");

    const destRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/destinations?limit=50", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(destRes.status).toBe(200);
    const destJson = (await destRes.json()) as {
      data: Array<{ id: string; slug: string; tourCount?: number }>;
    };
    const sikkim = destJson.data.find((d) => d.slug === "sikkim");
    expect(sikkim).toBeTruthy();
    expect(typeof sikkim?.tourCount).toBe("number");
    expect(sikkim!.tourCount).toBeGreaterThanOrEqual(1);

    const sikkimToursRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/admin/tours?destinationId=${sikkim!.id}&limit=50`,
        { headers: { Authorization: `Bearer ${adminToken}` } },
      ),
      bindings,
    );
    expect(sikkimToursRes.status).toBe(200);
    const sikkimToursJson = (await sikkimToursRes.json()) as {
      data: Array<{ id: string; destinationId: string }>;
    };
    expect(sikkimToursJson.data.length).toBe(sikkim!.tourCount);
    expect(
      sikkimToursJson.data.every((t) => t.destinationId === sikkim!.id),
    ).toBe(true);
  });
});
