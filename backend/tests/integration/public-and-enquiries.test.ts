import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { processEmailOutboxBatch } from "../../src/jobs/process-outbox";
import { clearRateLimitBucketsForTests } from "../../src/middleware/rate-limit";
import { createTestBindings, issueStaffToken } from "../helpers/d1-sqlite";

const SEEDED_INTERNAL_IDS = [
  "33333333-3333-4333-8333-333333333301",
  "44444444-4444-4444-8444-444444444401",
  "55555555-5555-4555-8555-555555555501",
  "66666666-6666-4666-8666-666666666601",
];

describe("public API and enquiries pipeline", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearRateLimitBucketsForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns health and public business configuration without secrets", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();

    const rootRes = await app.fetch(new Request("http://localhost/"), bindings);
    expect(rootRes.status).toBe(200);
    const rootJson = (await rootRes.json()) as {
      data: { service: string; endpoints: { health: string; docs: string } };
    };
    expect(rootJson.data.service).toBe("solace-api");
    expect(rootJson.data.endpoints.health).toBe("/api/v1/health");

    const healthRes = await app.fetch(
      new Request("http://localhost/api/v1/health"),
      bindings,
    );
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as {
      data: { status: string; database: string };
    };
    expect(healthBody.data.status).toBe("healthy");
    expect(healthBody.data.database).toBe("connected");

    const cfgRes = await app.fetch(
      new Request("http://localhost/api/v1/public-config"),
      bindings,
    );
    expect(cfgRes.status).toBe(200);
    const cfgText = await cfgRes.text();
    const cfgJson = JSON.parse(cfgText) as {
      data: { whatsappNumber: string; agencyName: string };
    };
    expect(cfgJson.data.whatsappNumber).toBe("919876543210");
    expect(cfgText).not.toContain("AWS_");
    expect(cfgText).not.toContain("RESEND_API_KEY");
    expect(cfgText).not.toContain(bindings.ADMIN_JWT_SECRET!);
  });

  it("lists seeded catalogue routes and never leaks internal UUIDs publicly", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();

    const typesRes = await app.fetch(
      new Request("http://localhost/api/v1/tour-types"),
      bindings,
    );
    expect(typesRes.status).toBe(200);
    const typesJson = (await typesRes.json()) as {
      data: Array<{ slug: string; label: string }>;
    };
    expect(typesJson.data.map((t) => t.slug)).toEqual([
      "domestic",
      "international",
      "honeymoon",
      "group",
      "family",
    ]);

    const destRes = await app.fetch(
      new Request("http://localhost/api/v1/tour-types/international/destinations"),
      bindings,
    );
    expect(destRes.status).toBe(200);
    const destText = await destRes.text();
    for (const internalId of SEEDED_INTERNAL_IDS) {
      expect(destText).not.toContain(internalId);
    }

    const planRes = await app.fetch(
      new Request(
        "http://localhost/api/v1/tour-types/international/destinations/bali/plans/bali-discovery-5-days",
      ),
      bindings,
    );
    expect(planRes.status).toBe(200);
    const planText = await planRes.text();
    for (const internalId of SEEDED_INTERNAL_IDS) {
      expect(planText).not.toContain(internalId);
    }
    const planJson = JSON.parse(planText) as {
      data: {
        slug: string;
        title: string;
        days: number;
        themeKey: string;
        itinerary: Array<{ day: number; title: string }>;
      };
    };
    expect(planJson.data.slug).toBe("bali-discovery-5-days");
    expect(planJson.data.themeKey).toBe("terracotta");
    expect(planJson.data.itinerary).toHaveLength(5);
    expect((planJson.data as Record<string, unknown>).id).toBeUndefined();

    const searchRes = await app.fetch(
      new Request("http://localhost/api/v1/packages?q=Bali&minDays=4&maxDays=6&limit=5"),
      bindings,
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      data: Array<{ slug: string }>;
      meta: { total: number };
    };
    expect(searchJson.meta.total).toBeGreaterThanOrEqual(1);
    expect(searchJson.data.some((p) => p.slug === "bali-discovery-5-days")).toBe(
      true,
    );
  });

  it("returns null when no promotion is active and returns active homepage offers without IDs", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();

    const emptyRes = await app.fetch(
      new Request("http://localhost/api/v1/special-packages?placement=homepage"),
      bindings,
    );
    expect(emptyRes.status).toBe(200);
    const emptyJson = (await emptyRes.json()) as { data: unknown };
    expect(emptyJson.data).toBeNull();

    const now = Math.floor(Date.now() / 1000);
    sqlite
      .prepare(
        `INSERT INTO special_packages (
          id, revision, package_id, category_id, headline, message,
          placement, priority, enabled, starts_at, ends_at
        ) VALUES (?, 1, ?, ?, ?, ?, 'homepage', 10, 1, ?, ?)`,
      )
      .run(
        "77777777-7777-4777-8777-777777777701",
        "66666666-6666-4666-8666-666666666601",
        "33333333-3333-4333-8333-333333333302",
        "Autumn in Bali",
        "Quiet villa season in Ubud.",
        now - 60,
        now + 3600,
      );

    const activeRes = await app.fetch(
      new Request("http://localhost/api/v1/special-packages?placement=homepage"),
      bindings,
    );
    expect(activeRes.status).toBe(200);
    const activeText = await activeRes.text();
    expect(activeText).not.toContain("66666666-6666-4666-8666-666666666601");
    expect(activeText).not.toContain("33333333-3333-4333-8333-333333333302");
    const activeJson = JSON.parse(activeText) as {
      data: { id: string; revision: number; headline: string; planPath: string };
    };
    expect(activeJson.data.id).toBe("77777777-7777-4777-8777-777777777701");
    expect(activeJson.data.revision).toBe(1);
    expect(activeJson.data.headline).toBe("Autumn in Bali");
    expect(activeJson.data.planPath).toBe(
      "/tours/international/bali/bali-discovery-5-days",
    );
  });

  it("serves bootstrap snapshots, 304 manifest checks, and incremental deltas when tours or deals change", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const adminToken = await issueStaffToken("admin");
    const now = Math.floor(Date.now() / 1000);

    // 1. Initial bootstrap
    const bootRes = await app.fetch(
      new Request("http://localhost/api/v1/catalogue/bootstrap"),
      bindings,
    );
    expect(bootRes.status).toBe(200);
    const bootEtag = bootRes.headers.get("ETag");
    expect(bootEtag).toBeTruthy();

    const bootText = await bootRes.text();
    for (const internalId of SEEDED_INTERNAL_IDS) {
      expect(bootText).not.toContain(internalId);
    }

    const bootJson = JSON.parse(bootText) as {
      data: {
        version: number;
        versions: { tours: number; promotions: number };
        offerKey: string;
        categories: unknown[];
        destinations: Array<{ slug: string; planCount: number; durations: number[] }>;
        tours: Array<{ slug: string }>;
        offer: unknown;
      };
    };
    expect(bootJson.data.categories.length).toBeGreaterThanOrEqual(1);
    expect(bootJson.data.destinations.length).toBeGreaterThanOrEqual(1);
    expect(bootJson.data.tours.length).toBeGreaterThanOrEqual(1);
    expect(bootJson.data.offer).toBeNull();

    // 2. Unchanged manifest check -> upToDate + ETag 304
    const upToDateRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/catalogue/manifest?since=${bootJson.data.version}&toursSince=${bootJson.data.versions.tours}&offerKey=${bootJson.data.offerKey}`,
      ),
      bindings,
    );
    expect(upToDateRes.status).toBe(200);
    const manifestEtag = upToDateRes.headers.get("ETag")!;
    const upToDateJson = (await upToDateRes.json()) as {
      data: { upToDate: boolean; offerChanged: boolean; toursChanged: boolean };
    };
    expect(upToDateJson.data.upToDate).toBe(true);
    expect(upToDateJson.data.offerChanged).toBe(false);
    expect(upToDateJson.data.toursChanged).toBe(false);

    const notModRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/catalogue/manifest?since=${bootJson.data.version}&toursSince=${bootJson.data.versions.tours}&offerKey=${bootJson.data.offerKey}`,
        { headers: { "If-None-Match": manifestEtag } },
      ),
      bindings,
    );
    expect(notModRes.status).toBe(304);

    // 3. Admin creates an enabled promotion -> promotions version bumps, only offerChanged is true
    const promoRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/promotions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          packageId: "66666666-6666-4666-8666-666666666601",
          categoryId: "33333333-3333-4333-8333-333333333302",
          headline: "Sync Delta Offer",
          message: "Instant browser delta promo.",
          placement: "homepage",
          priority: 50,
          enabled: true,
          startsAt: now - 60,
          endsAt: now + 3600,
        }),
      }),
      bindings,
    );
    expect(promoRes.status).toBe(201);

    const deltaPromoRes = await app.fetch(
      new Request(
        `http://localhost/api/v1/catalogue/manifest?since=${bootJson.data.version}&toursSince=${bootJson.data.versions.tours}&offerKey=${bootJson.data.offerKey}`,
      ),
      bindings,
    );
    expect(deltaPromoRes.status).toBe(200);
    const deltaPromoJson = (await deltaPromoRes.json()) as {
      data: {
        upToDate: boolean;
        version: number;
        offerChanged: boolean;
        toursChanged: boolean;
        offer: { headline: string } | null;
      };
    };
    expect(deltaPromoJson.data.upToDate).toBe(false);
    expect(deltaPromoJson.data.version).toBeGreaterThan(bootJson.data.version);
    expect(deltaPromoJson.data.offerChanged).toBe(true);
    expect(deltaPromoJson.data.offer?.headline).toBe("Sync Delta Offer");
    expect(deltaPromoJson.data.toursChanged).toBe(false);
  });

  it("validates package-category links and supports admin create, update, public fetch, and delete", async () => {
    const app = createApp();
    const { bindings } = createTestBindings();
    const adminToken = await issueStaffToken("admin");
    const now = Math.floor(Date.now() / 1000);

    // Bali package (..601) is NOT linked to Domestic category (..301)
    const invalidRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/promotions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          packageId: "66666666-6666-4666-8666-666666666601",
          categoryId: "33333333-3333-4333-8333-333333333301",
          headline: "Invalid Pair",
          message: "Should reject unlinked category.",
          placement: "homepage",
          priority: 10,
          enabled: true,
          startsAt: now - 60,
          endsAt: now + 3600,
        }),
      }),
      bindings,
    );
    expect(invalidRes.status).toBe(422);

    // Valid Bali + International link (..302)
    const createRes = await app.fetch(
      new Request("http://localhost/api/v1/admin/promotions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          packageId: "66666666-6666-4666-8666-666666666601",
          categoryId: "33333333-3333-4333-8333-333333333302",
          headline: "Bali Escape Deal",
          message: "Save on boutique villa stays in Ubud.",
          placement: "homepage",
          priority: 25,
          enabled: false,
          startsAt: now - 60,
          endsAt: now + 7200,
        }),
      }),
      bindings,
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      data: { id: string; version: number; revision: number; enabled: boolean };
    };
    expect(createdJson.data.version).toBe(1);
    expect(createdJson.data.enabled).toBe(false);

    // Update & enable -> bumps version and revision
    const patchRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/promotions/${createdJson.data.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: createdJson.data.version,
          headline: "Bali Monsoon Offer",
          enabled: true,
        }),
      }),
      bindings,
    );
    expect(patchRes.status).toBe(200);
    const patchedJson = (await patchRes.json()) as {
      data: { version: number; revision: number; enabled: boolean };
    };
    expect(patchedJson.data.version).toBe(2);
    expect(patchedJson.data.revision).toBe(2);
    expect(patchedJson.data.enabled).toBe(true);

    // Public endpoint now returns active offer
    const publicRes = await app.fetch(
      new Request("http://localhost/api/v1/special-packages?placement=homepage"),
      bindings,
    );
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as {
      data: { id: string; headline: string; revision: number; planPath: string } | null;
    };
    expect(publicJson.data?.headline).toBe("Bali Monsoon Offer");
    expect(publicJson.data?.revision).toBe(2);

    // Soft-delete -> public endpoint returns null again
    const delRes = await app.fetch(
      new Request(`http://localhost/api/v1/admin/promotions/${createdJson.data.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      bindings,
    );
    expect(delRes.status).toBe(200);

    const afterDelRes = await app.fetch(
      new Request("http://localhost/api/v1/special-packages?placement=homepage"),
      bindings,
    );
    const afterDelJson = (await afterDelRes.json()) as { data: unknown };
    expect(afterDelJson.data).toBeNull();
  });

  it("generates validated WhatsApp drafts without persisting personal information", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();

    const waRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: "tour",
          name: "Rohan Sharma",
          type: "international",
          destination: "bali",
          plan: "bali-discovery-5-days",
          checkIn: "2027-06-10",
          checkOut: "2027-06-15",
          travellers: 2,
          children: 1,
          hotelCategory: "4 Star",
          flightNeeded: true,
          flightOrigin: "Mumbai",
          notes: "Prefer Ubud villa",
          contactWhatsapp: "+91 98765 43210",
          contactEmail: "rohan@example.com",
        }),
      }),
      bindings,
    );
    expect(waRes.status).toBe(200);
    const waText = await waRes.text();
    expect(waText).not.toContain("66666666-6666-4666-8666-666666666601");
    const waJson = JSON.parse(waText) as {
      data: { businessNumber: string; message: string; url: string };
    };
    expect(waJson.data.businessNumber).toBe("919876543210");
    expect(waJson.data.message).toContain("Bali Discovery (5 days)");
    expect(waJson.data.message).toContain("WhatsApp: +91 98765 43210");
    expect(waJson.data.message).toContain("Email: rohan@example.com");
    expect(waJson.data.url).toContain("https://wa.me/919876543210?text=");

    // Confirm zero database persistence for WhatsApp drafts
    const countRow = sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM enquiries")
      .get() as { cnt: number };
    expect(countRow.cnt).toBe(0);
  });

  it("enforces idempotency, atomic outbox writes, and retries with Resend", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();
    const payload = {
      service: "hotel",
      destination: "Gangtok",
      checkIn: "2027-05-10",
      checkOut: "2027-05-13",
      guests: 2,
      rooms: 1,
      preference: "Mountain view room",
      contactWhatsapp: "+91 98765 43210",
      contactEmail: "guest@example.com",
    };

    const missingKeyRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      bindings,
    );
    expect(missingKeyRes.status).toBe(400);

    const idemKey = "idempotency-key-hotel-enquiry-001";
    const firstRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify(payload),
      }),
      bindings,
    );
    expect(firstRes.status).toBe(202);
    const firstJson = (await firstRes.json()) as {
      data: { enquiryId: string; status: string };
    };
    expect(firstJson.data.status).toBe("queued");

    // Duplicate retry returns same enquiryId
    const replayRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify(payload),
      }),
      bindings,
    );
    expect(replayRes.status).toBe(202);
    const replayJson = (await replayRes.json()) as {
      data: { enquiryId: string };
    };
    expect(replayJson.data.enquiryId).toBe(firstJson.data.enquiryId);

    // Different payload on same key triggers 409 Conflict
    const conflictRes = await app.fetch(
      new Request("http://localhost/api/v1/enquiries/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({ ...payload, destination: "Pelling" }),
      }),
      bindings,
    );
    expect(conflictRes.status).toBe(409);

    // First outbox attempt fails transiently (503) -> schedules retry
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Upstream unavailable" }), {
          status: 503,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "re_msg_12345" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock;

    const retrySummary = await processEmailOutboxBatch(bindings);
    expect(retrySummary).toEqual({ claimed: 1, sent: 0, retried: 1, failed: 0 });

    const outboxAfterFail = sqlite
      .prepare("SELECT state, attempt_count, last_error_code FROM email_outbox")
      .get() as { state: string; attempt_count: number; last_error_code: string };
    expect(outboxAfterFail.state).toBe("pending");
    expect(outboxAfterFail.attempt_count).toBe(1);
    expect(outboxAfterFail.last_error_code).toBe("RESEND_HTTP_503");

    // Advance next_attempt_at so the scheduled retry is due now
    sqlite.prepare("UPDATE email_outbox SET next_attempt_at = 0").run();

    const sentSummary = await processEmailOutboxBatch(bindings);
    expect(sentSummary).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });

    const outboxAfterSent = sqlite
      .prepare("SELECT state, provider_message_id FROM email_outbox")
      .get() as { state: string; provider_message_id: string };
    expect(outboxAfterSent.state).toBe("sent");
    expect(outboxAfterSent.provider_message_id).toBe("re_msg_12345");
  });

  it("records public analytics events", async () => {
    const app = createApp();
    const { bindings, sqlite } = createTestBindings();

    const res = await app.fetch(
      new Request("http://localhost/api/v1/analytics/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "whatsapp_handoff",
          path: "/tours/international/bali/bali-discovery-5-days",
          categorySlug: "international",
          destinationSlug: "bali",
          packageSlug: "bali-discovery-5-days",
          service: "tour",
        }),
      }),
      bindings,
    );
    expect(res.status).toBe(202);
    const cnt = sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM analytics_events")
      .get() as { cnt: number };
    expect(cnt.cnt).toBe(1);
  });
});
