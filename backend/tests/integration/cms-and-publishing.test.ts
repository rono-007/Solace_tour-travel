import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app";
import { clearRateLimitBucketsForTests } from "../../src/middleware/rate-limit";
import {
  createTestBindings,
  issueStaffToken,
  TEST_USERS,
} from "../helpers/d1-sqlite";

describe("CMS, publishing, revisions, RBAC, and media dependency protection", () => {
  const app = createApp();
  let testEnv: ReturnType<typeof createTestBindings>;

  const validSection = (heading = "Explore Tranquil Journeys") => ({
    id: "hero-sec-1",
    type: "hero",
    hidden: false,
    props: {
      eyebrow: "Editorial",
      heading,
      subheading: "Carefully curated routes across mountains and coasts.",
      handwrittenNote: "",
      primaryCtaLabel: "Plan Journey",
      primaryCtaHref: "/#packages",
      secondaryCtaLabel: "",
      secondaryCtaHref: "",
      backLinkLabel: "",
      backLinkHref: "/",
      backgroundImage: {
        mediaId: null,
        url: "/assets/alpine-lake.webp",
        alt: "Mountain vista",
        focalX: 0.5,
        focalY: 0.5,
      },
      variant: "editorial",
    },
  });

  const validSeo = (h1 = "Custom Guide") => ({
    h1,
    seoTitle: `${h1} | Solace`,
    metaDescription: "Discover unhurried bespoke travel routes.",
    canonicalUrl: "",
    ogTitle: "",
    ogDescription: "",
    ogImageUrl: "",
    ogImageMediaId: null,
    noindex: false,
    nofollow: false,
    includeInSitemap: true,
  });

  beforeEach(() => {
    clearRateLimitBucketsForTests();
    testEnv = createTestBindings();
  });

  it("enforces draft/publish isolation, immutable revision history, optimistic locks, and non-destructive restore", async () => {
    const adminToken = await issueStaffToken("admin");

    // 1. Create a new CMS page as draft
    const createRes = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "kashmir-journal",
          title: "Kashmir Travel Journal",
          content: { schemaVersion: 1, sections: [validSection("Live Draft V1")] },
          seo: validSeo("Kashmir Travel Journal"),
          summary: "Initial draft",
        }),
      },
      testEnv.bindings,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { id: string; version: number; status: string; draftRevisionNumber: number };
    };
    const docId = created.data.id;
    expect(created.data.status).toBe("draft");

    // Draft remains private on public endpoints
    const privPublic = await app.request("/api/v1/cms/pages/kashmir-journal", {}, testEnv.bindings);
    expect(privPublic.status).toBe(404);

    // 2. Publish revision 1
    const pubRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: created.data.version }),
      },
      testEnv.bindings,
    );
    expect(pubRes.status).toBe(200);
    const published = (await pubRes.json()) as { data: { version: number; status: string } };
    expect(published.data.status).toBe("published");

    const liveRes1 = await app.request("/api/v1/cms/pages/kashmir-journal", {}, testEnv.bindings);
    expect(liveRes1.status).toBe(200);
    const liveBody1 = (await liveRes1.json()) as {
      data: { content: { sections: Array<{ props: { heading: string } }> } };
    };
    expect(liveBody1.data.content.sections[0]?.props.heading).toBe("Live Draft V1");

    // 3. Edit published page into a new draft revision (live content must remain V1)
    const draftEditRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: published.data.version,
          title: "Kashmir Journal Updated",
          content: { schemaVersion: 1, sections: [validSection("Staged V2 Draft")] },
          seo: validSeo("Kashmir Journal Updated"),
          summary: "Stage V2",
        }),
      },
      testEnv.bindings,
    );
    expect(draftEditRes.status).toBe(200);
    const edited = (await draftEditRes.json()) as {
      data: { version: number; hasUnpublishedChanges: boolean };
    };
    expect(edited.data.hasUnpublishedChanges).toBe(true);

    // Concurrent edit with stale version returns 409
    const conflictRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: published.data.version,
          title: "Stale Write Title",
          content: { schemaVersion: 1, sections: [validSection("Stale Write")] },
          seo: validSeo("Stale Write"),
        }),
      },
      testEnv.bindings,
    );
    expect(conflictRes.status).toBe(409);

    // Public still sees V1 while V2 is staged
    const liveWhileDraft = await app.request("/api/v1/cms/pages/kashmir-journal", {}, testEnv.bindings);
    const liveWhileDraftJson = (await liveWhileDraft.json()) as {
      data: { content: { sections: Array<{ props: { heading: string } }> } };
    };
    expect(liveWhileDraftJson.data.content.sections[0]?.props.heading).toBe("Live Draft V1");

    // Admin preview shows V2
    const previewRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}/preview`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as {
      data: { revisionNumber: number; content: { sections: Array<{ props: { heading: string } }> } };
    };
    expect(previewJson.data.revisionNumber).toBe(2);
    expect(previewJson.data.content.sections[0]?.props.heading).toBe("Staged V2 Draft");

    // 4. List revisions and restore revision #1 (creates revision #3 without overwriting history)
    const revsRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}/revisions`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(revsRes.status).toBe(200);
    const revsJson = (await revsRes.json()) as {
      data: Array<{ id: string; revisionNumber: number }>;
    };
    expect(revsJson.data).toHaveLength(2);
    const rev1 = revsJson.data.find((r) => r.revisionNumber === 1)!;

    const restoreRes = await app.request(
      `/api/v1/admin/cms/documents/${docId}/restore`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: edited.data.version, revisionId: rev1.id }),
      },
      testEnv.bindings,
    );
    expect(restoreRes.status).toBe(200);

    const revsAfter = await app.request(
      `/api/v1/admin/cms/documents/${docId}/revisions`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    const revsAfterJson = (await revsAfter.json()) as {
      data: Array<{ revisionNumber: number }>;
    };
    expect(revsAfterJson.data.map((r) => r.revisionNumber)).toEqual([3, 2, 1]);
  });

  it("enforces CMS RBAC (contentEditor cannot publish/edit appearance/redirects; enquiryManager blocked)", async () => {
    const contentToken = await issueStaffToken("contentEditor");
    const enquiryToken = await issueStaffToken("enquiryManager");

    // contentEditor can create draft page
    const createRes = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${contentToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "editor-story",
          title: "Editor Story",
          content: { schemaVersion: 1, sections: [validSection("Editor Story")] },
          seo: validSeo("Editor Story"),
        }),
      },
      testEnv.bindings,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: string; version: number } };

    // contentEditor cannot publish
    const publishAttempt = await app.request(
      `/api/v1/admin/cms/documents/${created.data.id}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${contentToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: created.data.version }),
      },
      testEnv.bindings,
    );
    expect(publishAttempt.status).toBe(403);

    // contentEditor cannot edit seeded appearance:global
    const appearanceId = "77777777-7777-4777-8777-777777770007";
    const appDocRes = await app.request(
      `/api/v1/admin/cms/documents/${appearanceId}`,
      { headers: { Authorization: `Bearer ${contentToken}` } },
      testEnv.bindings,
    );
    if (appDocRes.status === 200) {
      const appDoc = (await appDocRes.json()) as { data: { version: number } };
      const editApp = await app.request(
        `/api/v1/admin/cms/documents/${appearanceId}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${contentToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ version: appDoc.data.version, title: "Tamper" }),
        },
        testEnv.bindings,
      );
      expect(editApp.status).toBe(403);
    }

    // contentEditor cannot create redirects
    const redirectAttempt = await app.request(
      "/api/v1/admin/cms/redirects",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${contentToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fromPath: "/old", toPath: "/new", statusCode: 301 }),
      },
      testEnv.bindings,
    );
    expect(redirectAttempt.status).toBe(403);

    // enquiryManager is denied CMS read completely
    const enqCms = await app.request(
      "/api/v1/admin/cms/documents",
      { headers: { Authorization: `Bearer ${enquiryToken}` } },
      testEnv.bindings,
    );
    expect(enqCms.status).toBe(403);
  });

  it("rejects unsafe HTML/JS/CSS, reserved page slugs, and redirect loops, while resolving valid redirects", async () => {
    const adminToken = await issueStaffToken("admin");

    // Reserved slug rejected
    const reservedRes = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "admin",
          title: "Fake Admin",
          content: { schemaVersion: 1, sections: [validSection("Bad")] },
          seo: validSeo("Bad"),
        }),
      },
      testEnv.bindings,
    );
    expect(reservedRes.status).toBe(422);

    // Unsafe script & javascript: href rejected
    const xssRes = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "xss-test",
          title: "XSS Test",
          content: {
            schemaVersion: 1,
            sections: [
              {
                id: "rich-1",
                type: "richText",
                hidden: false,
                props: {
                  eyebrow: "",
                  heading: "Safe <script>alert(1)</script>",
                  blocks: [{ blockType: "paragraph", spans: [{ text: "Hello" }] }],
                },
              },
            ],
          },
          seo: validSeo("XSS Test"),
        }),
      },
      testEnv.bindings,
    );
    expect(xssRes.status).toBe(422);

    // Valid redirect and loop prevention
    const r1 = await app.request(
      "/api/v1/admin/cms/redirects",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fromPath: "/old-sikkim",
          toPath: "/tours/honeymoon/sikkim",
          statusCode: 301,
          isActive: true,
        }),
      },
      testEnv.bindings,
    );
    expect(r1.status).toBe(201);

    const resolveRes = await app.request(
      "/api/v1/cms/resolve?path=/old-sikkim",
      {},
      testEnv.bindings,
    );
    expect(resolveRes.status).toBe(200);
    const resolved = (await resolveRes.json()) as {
      data: { type: string; toPath: string; statusCode: number };
    };
    expect(resolved.data).toEqual({
      type: "redirect",
      toPath: "/tours/honeymoon/sikkim",
      statusCode: 301,
    });

    const rLoop1 = await app.request(
      "/api/v1/admin/cms/redirects",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fromPath: "/a", toPath: "/b", statusCode: 301 }),
      },
      testEnv.bindings,
    );
    expect(rLoop1.status).toBe(201);

    const rLoop2 = await app.request(
      "/api/v1/admin/cms/redirects",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fromPath: "/b", toPath: "/a", statusCode: 301 }),
      },
      testEnv.bindings,
    );
    expect(rLoop2.status).toBe(422);
  });

  it("supports staged draft edits, preview, revisions, and non-leaking public payloads on tour packages, plus media dependency locking", async () => {
    const adminToken = await issueStaffToken("admin");
    const now = Math.floor(Date.now() / 1000);

    // Seed destination, category, and media asset
    const destId = "44444444-4444-4444-8444-444444440001";
    const catId = "33333333-3333-4333-8333-333333330001";
    const mediaId = "55555555-5555-4555-8555-555555550001";

    testEnv.sqlite
      .prepare(
        `INSERT INTO destinations (id, slug, name, country, region, classification, summary, description, status, version, created_at, updated_at)
         VALUES (?, 'spiti-valley', 'Spiti Valley', 'India', 'Himachal', 'domestic', 'High altitude monasteries', 'Rich description', 'published', 1, ?, ?)`,
      )
      .run(destId, now, now);
    testEnv.sqlite
      .prepare(
        `INSERT INTO tour_categories (id, slug, label, caption, icon, sort_order, status, version, created_at, updated_at)
         VALUES (?, 'alpine', 'Alpine', 'Mountain routes', 'compass', 1, 'published', 1, ?, ?)`,
      )
      .run(catId, now, now);
    testEnv.sqlite
      .prepare(
        `INSERT INTO media_assets (id, object_key, url, alt, mime_type, size_bytes, width, height, uploaded_by, created_at)
         VALUES (?, 'tours/media-1/cover.webp', '/api/v1/media/55555555-5555-4555-8555-555555550001', 'Alpine peak', 'image/webp', 1200, 800, 600, ?, ?)`,
      )
      .run(mediaId, TEST_USERS.admin.id, now);

    // Create and publish a tour package
    const createPkgRes = await app.request(
      "/api/v1/admin/tours",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "spiti-alpine-retreat",
          title: "Spiti Live Escape",
          destinationId: destId,
          classification: "domestic",
          format: "private",
          categoryIds: [catId],
          summary: "Live summary",
          description: "Live full description",
          days: 2,
          nights: 1,
          minTravellers: 2,
          maxTravellers: 10,
          minDepartureTravellers: 2,
          travellerRules: {
            adultsMin: 1,
            childrenAllowed: true,
            infantsAllowed: true,
            countChildrenTowardOccupancy: true,
            countInfantsTowardOccupancy: false,
          },
          itinerary: [
            { day: 1, title: "Arrival", description: "Arrive in Kaza." },
            { day: 2, title: "Departure", description: "Return transfer." },
          ],
          inclusions: ["Transfers"],
          exclusions: ["Flights"],
          themeKey: "alpine",
          status: "published",
        }),
      },
      testEnv.bindings,
    );
    expect(createPkgRes.status).toBe(201);
    const createdPkg = (await createPkgRes.json()) as {
      data: { id: string; version: number };
    };
    const pkgId = createdPkg.data.id;

    // Stage a draft edit with mediaId attached while keeping the live package published
    const draftRes = await app.request(
      `/api/v1/admin/tours/${pkgId}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: createdPkg.data.version,
          title: "Spiti Staged Draft Title",
          coverImageId: mediaId,
          saveAsDraft: true,
          revisionSummary: "Staged cover update",
        }),
      },
      testEnv.bindings,
    );
    expect(draftRes.status).toBe(200);
    const draftPkg = (await draftRes.json()) as {
      data: { hasUnpublishedChanges: boolean; version: number };
    };
    expect(draftPkg.data.hasUnpublishedChanges).toBe(true);

    // Public plan endpoint STILL serves live title and NEVER contains internal UUID
    const publicPlanRes = await app.request(
      "/api/v1/tour-types/alpine/destinations/spiti-valley/plans/spiti-alpine-retreat",
      {},
      testEnv.bindings,
    );
    expect(publicPlanRes.status).toBe(200);
    const publicPlanText = await publicPlanRes.text();
    expect(publicPlanText).toContain("Spiti Live Escape");
    expect(publicPlanText).not.toContain("Spiti Staged Draft Title");
    expect(publicPlanText).not.toContain(pkgId);

    // Admin preview shows the staged draft title and omits internal pkgId
    const previewRes = await app.request(
      `/api/v1/admin/tours/${pkgId}/preview`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(previewRes.status).toBe(200);
    const previewText = await previewRes.text();
    expect(previewText).toContain("Spiti Staged Draft Title");
    expect(previewText).not.toContain(pkgId);

    // Deleting mediaId while referenced in tour draftJson is blocked with 409
    const delMediaRes = await app.request(
      `/api/v1/admin/media/${mediaId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      },
      testEnv.bindings,
    );
    expect(delMediaRes.status).toBe(409);

    // Also attach mediaId in a CMS page and verify /references reports it
    await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "media-lock-page",
          title: "Media Lock Page",
          content: {
            schemaVersion: 1,
            sections: [
              {
                ...validSection("Hero"),
                props: {
                  ...validSection("Hero").props,
                  backgroundImage: {
                    mediaId,
                    url: `/api/v1/media/${mediaId}`,
                    alt: "Peak",
                    focalX: 0.5,
                    focalY: 0.5,
                  },
                },
              },
            ],
          },
          seo: validSeo("Media Lock Page"),
        }),
      },
      testEnv.bindings,
    );

    const refsRes = await app.request(
      `/api/v1/admin/media/${mediaId}/references`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(refsRes.status).toBe(200);
    const refsJson = (await refsRes.json()) as {
      data: {
        destinations: number;
        packages: number;
        promotions: number;
        cmsDocuments: number;
      };
    };
    expect(refsJson.data.packages).toBeGreaterThanOrEqual(1);
    expect(refsJson.data.cmsDocuments).toBeGreaterThanOrEqual(1);

    // Publish the staged tour draft and confirm live plan now updates
    const pubTourRes = await app.request(
      `/api/v1/admin/tours/${pkgId}/publish`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      },
      testEnv.bindings,
    );
    expect(pubTourRes.status).toBe(200);

    const publicAfterPub = await app.request(
      "/api/v1/tour-types/alpine/destinations/spiti-valley/plans/spiti-alpine-retreat",
      {},
      testEnv.bindings,
    );
    const publicAfterText = await publicAfterPub.text();
    expect(publicAfterText).toContain("Spiti Staged Draft Title");
    expect(publicAfterText).not.toContain(pkgId);

    // Check tour revisions list and restore revision #1 as a staged draft without altering live tour
    const tourRevsRes = await app.request(
      `/api/v1/admin/tours/${pkgId}/revisions`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(tourRevsRes.status).toBe(200);
    const tourRevsJson = (await tourRevsRes.json()) as {
      data: Array<{ id: string; revisionNumber: number }>;
    };
    const initialRev = tourRevsJson.data.find((r) => r.revisionNumber === 1)!;
    expect(initialRev).toBeTruthy();

    const restoreTourRes = await app.request(
      `/api/v1/admin/tours/${pkgId}/revisions/restore`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ revisionId: initialRev.id }),
      },
      testEnv.bindings,
    );
    expect(restoreTourRes.status).toBe(200);
    const restoredTourJson = (await restoreTourRes.json()) as {
      data: { hasUnpublishedChanges: boolean };
    };
    expect(restoredTourJson.data.hasUnpublishedChanges).toBe(true);
  });
});
