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
  TEST_USERS,
} from "../helpers/d1-sqlite";

describe("CMS, publishing, revisions, RBAC, and media dependency protection", () => {
  const app = createApp();
  let testEnv: ReturnType<typeof createTestBindings>;
  const s3Objects = new Map<string, { body: Uint8Array; contentType: string }>();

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
    s3Objects.clear();
    testEnv = createTestBindings();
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
          Body: { transformToByteArray: async () => stored.body },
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

  it("preserves live page URL, title, redirect state, and live image deletion lock until draft rename + hero replacement is published", async () => {
    const adminToken = await issueStaffToken("admin");

    const uploadHero = async (alt: string) => {
      const fd = new FormData();
      fd.append(
        "file",
        new Blob([makeSyntheticPng().slice().buffer], { type: "image/png" }),
        `${alt}.png`,
      );
      fd.append("folder", "tours");
      fd.append("kind", "cover");
      fd.append("alt", alt);
      fd.append("status", "published");
      const res = await app.request(
        "/api/v1/admin/media",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${adminToken}` },
          body: fd,
        },
        testEnv.bindings,
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { data: { id: string; version: number; url: string } };
      return body.data;
    };

    const heroA = await uploadHero("darjeeling-hero-a");
    const heroB = await uploadHero("darjeeling-hero-b");

    const pageWithHero = (heading: string, hero: { id: string; url: string }) => ({
      schemaVersion: 1,
      sections: [
        {
          ...validSection(heading),
          props: {
            ...validSection(heading).props,
            backgroundImage: {
              mediaId: hero.id,
              url: hero.url,
              alt: heading,
              focalX: 0.5,
              focalY: 0.5,
            },
          },
        },
      ],
    });

    // 1. Create and publish page at /darjeeling-guide with heroA
    const createRes = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "darjeeling-guide",
          title: "Darjeeling Travel Guide",
          content: pageWithHero("Darjeeling Original Hero", heroA),
          seo: validSeo("Darjeeling Travel Guide"),
          summary: "Initial live page",
        }),
      },
      testEnv.bindings,
    );
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as { data: { id: string; version: number } }).data;

    const pub1Res = await app.request(
      `/api/v1/admin/cms/documents/${created.id}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: created.version }),
      },
      testEnv.bindings,
    );
    expect(pub1Res.status).toBe(200);
    const published1 = ((await pub1Res.json()) as { data: { version: number } }).data;

    // 2. Stage a draft renaming slug, title, and replacing heroA -> heroB
    const draftSaveRes = await app.request(
      `/api/v1/admin/cms/documents/${created.id}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: published1.version,
          slug: "darjeeling-tea-trails",
          title: "Darjeeling Tea Trails",
          createRedirectOnSlugChange: true,
          content: pageWithHero("Darjeeling New Hero", heroB),
          seo: validSeo("Darjeeling Tea Trails"),
          summary: "Draft rename + hero replacement",
        }),
      },
      testEnv.bindings,
    );
    expect(draftSaveRes.status).toBe(200);
    const draftSaved = ((await draftSaveRes.json()) as {
      data: { version: number; slug: string; title: string; draftSlug: string; draftTitle: string };
    }).data;
    expect(draftSaved.slug).toBe("darjeeling-guide");
    expect(draftSaved.title).toBe("Darjeeling Travel Guide");
    expect(draftSaved.draftSlug).toBe("darjeeling-tea-trails");
    expect(draftSaved.draftTitle).toBe("Darjeeling Tea Trails");

    // Public endpoints STILL serve original URL/title/hero and NO premature redirect
    const liveBefore = await app.request("/api/v1/cms/pages/darjeeling-guide", {}, testEnv.bindings);
    expect(liveBefore.status).toBe(200);
    const liveBeforeText = await liveBefore.text();
    expect(liveBeforeText).toContain("Darjeeling Travel Guide");
    expect(liveBeforeText).toContain(heroA.url);
    expect(liveBeforeText).not.toContain("Darjeeling Tea Trails");

    const draftUrlBefore = await app.request(
      "/api/v1/cms/pages/darjeeling-tea-trails",
      {},
      testEnv.bindings,
    );
    expect(draftUrlBefore.status).toBe(404);

    const resolveBefore = await app.request(
      "/api/v1/cms/resolve?path=/darjeeling-guide",
      {},
      testEnv.bindings,
    );
    expect(resolveBefore.status).toBe(200);
    const resolveBeforeJson = (await resolveBefore.json()) as {
      data: { type: string; page?: { slug: string } };
    };
    expect(resolveBeforeJson.data.type).toBe("page");
    expect(resolveBeforeJson.data.page?.slug).toBe("darjeeling-guide");

    // Both heroA (live revision) and heroB (draft revision) must be protected from deletion
    const delHeroABefore = await app.request(
      `/api/v1/admin/media/${heroA.id}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(delHeroABefore.status).toBe(409);

    const delHeroBBefore = await app.request(
      `/api/v1/admin/media/${heroB.id}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(delHeroBBefore.status).toBe(409);

    const refsHeroABefore = await app.request(
      `/api/v1/admin/media/${heroA.id}/references`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    const refsHeroAJson = (await refsHeroABefore.json()) as {
      data: { inUse: boolean; items: Array<{ ownerType: string; scope: string; slug: string | null }> };
    };
    expect(refsHeroAJson.data.inUse).toBe(true);
    expect(refsHeroAJson.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ownerType: "cms_page", scope: "live", slug: "darjeeling-guide" }),
      ]),
    );

    const refsHeroBBefore = await app.request(
      `/api/v1/admin/media/${heroB.id}/references`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    const refsHeroBJson = (await refsHeroBBefore.json()) as {
      data: { inUse: boolean; items: Array<{ ownerType: string; scope: string; slug: string | null }> };
    };
    expect(refsHeroBJson.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ownerType: "cms_page", scope: "draft" }),
      ]),
    );

    // 3. Publish the staged revision
    const pub2Res = await app.request(
      `/api/v1/admin/cms/documents/${created.id}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: draftSaved.version }),
      },
      testEnv.bindings,
    );
    expect(pub2Res.status).toBe(200);

    // New public URL is active with heroB; old URL redirects with 301
    const liveAfterNew = await app.request(
      "/api/v1/cms/pages/darjeeling-tea-trails",
      {},
      testEnv.bindings,
    );
    expect(liveAfterNew.status).toBe(200);
    const liveAfterNewText = await liveAfterNew.text();
    expect(liveAfterNewText).toContain("Darjeeling Tea Trails");
    expect(liveAfterNewText).toContain(heroB.url);

    const resolveOldAfter = await app.request(
      "/api/v1/cms/resolve?path=/darjeeling-guide",
      {},
      testEnv.bindings,
    );
    expect(resolveOldAfter.status).toBe(200);
    expect(((await resolveOldAfter.json()) as { data: unknown }).data).toEqual({
      type: "redirect",
      toPath: "/darjeeling-tea-trails",
      statusCode: 301,
    });

    // heroA is no longer referenced by either live or draft and can now be deleted cleanly
    const delHeroAAfter = await app.request(
      `/api/v1/admin/media/${heroA.id}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(delHeroAAfter.status).toBe(200);

    // heroB remains locked because it is now live
    const delHeroBAfter = await app.request(
      `/api/v1/admin/media/${heroB.id}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(delHeroBAfter.status).toBe(409);
  });

  it("reserves travel-guides, enforces optimistic version checks on PUT /media/:id, and serves dashboard + eventsByType analytics", async () => {
    const adminToken = await issueStaffToken("admin");

    const reservedListRes = await app.request(
      "/api/v1/admin/cms/reserved-slugs",
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(reservedListRes.status).toBe(200);
    const reservedBody = (await reservedListRes.json()) as {
      data: { reservedSlugs: string[] };
    };
    expect(reservedBody.data.reservedSlugs).toContain("travel-guides");

    const createReserved = await app.request(
      "/api/v1/admin/cms/pages",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "travel-guides",
          title: "Guides Conflict",
          content: { schemaVersion: 1, sections: [validSection("Guides")] },
          seo: validSeo("Guides"),
        }),
      },
      testEnv.bindings,
    );
    expect(createReserved.status).toBe(422);

    // Media upload -> replace via PUT /media/:id -> stale version 409 check
    const fd1 = new FormData();
    fd1.append(
      "file",
      new Blob([makeSyntheticPng().slice().buffer], { type: "image/png" }),
      "v1.png",
    );
    fd1.append("folder", "tours");
    fd1.append("kind", "cover");
    fd1.append("alt", "Versioned Cover");
    const upRes = await app.request(
      "/api/v1/admin/media",
      { method: "POST", headers: { Authorization: `Bearer ${adminToken}` }, body: fd1 },
      testEnv.bindings,
    );
    expect(upRes.status).toBe(201);
    const upMedia = ((await upRes.json()) as { data: { id: string; version: number } }).data;

    const fd2 = new FormData();
    fd2.append(
      "file",
      new Blob([makeSyntheticPng().slice().buffer], { type: "image/png" }),
      "v2.png",
    );
    fd2.append("version", String(upMedia.version));
    const repOk = await app.request(
      `/api/v1/admin/media/${upMedia.id}`,
      { method: "PUT", headers: { Authorization: `Bearer ${adminToken}` }, body: fd2 },
      testEnv.bindings,
    );
    expect(repOk.status).toBe(200);
    const repMedia = ((await repOk.json()) as { data: { version: number } }).data;
    expect(repMedia.version).toBe(upMedia.version + 1);

    const fdStale = new FormData();
    fdStale.append(
      "file",
      new Blob([makeSyntheticPng().slice().buffer], { type: "image/png" }),
      "v3.png",
    );
    fdStale.append("version", String(upMedia.version));
    const repConflict = await app.request(
      `/api/v1/admin/media/${upMedia.id}`,
      { method: "PUT", headers: { Authorization: `Bearer ${adminToken}` }, body: fdStale },
      testEnv.bindings,
    );
    expect(repConflict.status).toBe(409);

    // Analytics dashboard and summary field alignment
    const [dashRes, sumRes] = await Promise.all([
      app.request(
        "/api/v1/admin/analytics/dashboard",
        { headers: { Authorization: `Bearer ${adminToken}` } },
        testEnv.bindings,
      ),
      app.request(
        "/api/v1/admin/analytics/summary",
        { headers: { Authorization: `Bearer ${adminToken}` } },
        testEnv.bindings,
      ),
    ]);
    expect(dashRes.status).toBe(200);
    expect(sumRes.status).toBe(200);
    const dashJson = (await dashRes.json()) as { data: Record<string, number> };
    const sumJson = (await sumRes.json()) as { data: Record<string, unknown> };
    expect(dashJson.data).toHaveProperty("publishedDestinations");
    expect(sumJson.data).toHaveProperty("eventsByType");
    expect(sumJson.data).not.toHaveProperty("byEventType");
  });

  it("supports paginated search beyond 50+ tours, SEO filters, draft-preserving Quick Edit, and publish version checks", async () => {
    const adminToken = await issueStaffToken("admin");
    const now = Math.floor(Date.now() / 1000);
    const seededDestId = "44444444-4444-4444-8444-444444440099";
    const seededCatId = "33333333-3333-4333-8333-333333330099";

    testEnv.sqlite
      .prepare(
        `INSERT INTO destinations (id, slug, name, country, region, classification, summary, description, status, version, created_at, updated_at)
         VALUES (?, 'spiti-valley-seo', 'Spiti Valley', 'India', 'Himachal', 'domestic', 'High altitude monasteries', 'Rich description', 'published', 1, ?, ?)`,
      )
      .run(seededDestId, now, now);
    testEnv.sqlite
      .prepare(
        `INSERT INTO tour_categories (id, slug, label, caption, icon, sort_order, status, version, created_at, updated_at)
         VALUES (?, 'domestic-seo', 'Domestic', 'Domestic routes', 'compass', 1, 'published', 1, ?, ?)`,
      )
      .run(seededCatId, now, now);

    // Create an older target tour with an edited itinerary staged in draft_json, then push >55 newer tours above it
    const olderCreateRes = await app.request(
      "/api/v1/admin/tours",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: "legacy-spiti-expedition-seo",
          title: "Legacy Spiti Expedition",
          destinationId: seededDestId,
          classification: "domestic",
          format: "private",
          categoryIds: [seededCatId],
          summary: "Quiet high-altitude monastery valleys.",
          description: "Live Spiti overview description.",
          days: 2,
          nights: 1,
          minTravellers: 1,
          maxTravellers: 10,
          minDepartureTravellers: 1,
          travellerRules: {
            adultsMin: 1,
            childrenAllowed: true,
            infantsAllowed: true,
            countChildrenTowardOccupancy: true,
            countInfantsTowardOccupancy: false,
          },
          itinerary: [
            { day: 1, title: "Live Arrival", description: "Original arrival" },
            { day: 2, title: "Live Departure", description: "Original departure" },
          ],
          inclusions: ["Breakfast"],
          exclusions: ["Airfare"],
          themeKey: "alpine",
          status: "published",
          seo: {
            seoTitle: "Live Spiti SEO Title",
            metaDescription: "Live Spiti meta description",
            noindex: false,
          },
        }),
      },
      testEnv.bindings,
    );
    expect(olderCreateRes.status).toBe(201);
    const olderPkg = ((await olderCreateRes.json()) as { data: { id: string; version: number } }).data;

    // Stage an itinerary change on the published tour
    const stageItineraryRes = await app.request(
      `/api/v1/admin/tours/${olderPkg.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: olderPkg.version,
          saveAsDraft: true,
          itinerary: [
            { day: 1, title: "Draft Day 1 Arrival", description: "Acclimatize in Shimla" },
            { day: 2, title: "Draft Day 2 Kalpa", description: "Mountain drive" },
          ],
          revisionSummary: "Staged itinerary edit",
        }),
      },
      testEnv.bindings,
    );
    expect(stageItineraryRes.status).toBe(200);
    const stagedVer = ((await stageItineraryRes.json()) as { data: { version: number } }).data.version;

    // Insert 55 newer tours directly in SQLite (simulating older tour sitting on page 3+)
    const nowPlus = Math.floor(Date.now() / 1000) + 1000;
    for (let i = 0; i < 55; i += 1) {
      const id = `99999999-1111-4111-8111-${String(i).padStart(12, "0")}`;
      testEnv.sqlite
        .prepare(
          `INSERT INTO tour_packages (
            id, destination_id, slug, title, classification, format, summary, description,
            days, nights, min_travellers, max_travellers, min_departure_travellers,
            traveller_rules_json, itinerary_json, inclusions_json, exclusions_json,
            gallery_json, additional_info_json, seo_json, theme_key,
            is_sample, is_featured, status, published_at, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'domestic', 'private', 'Bulk tour summary', 'Bulk desc',
            3, 2, 1, 10, 1, '{"adultsMin":1}', '[]', '[]', '[]', '[]', '{}', ?, 'solace',
            0, 0, 'published', ?, 1, ?, ?)`,
        )
        .run(
          id,
          seededDestId,
          `bulk-tour-${i}`,
          `Bulk Tour ${i}`,
          i === 0 ? JSON.stringify({ noindex: true, seoTitle: "" }) : JSON.stringify({}),
          nowPlus + i,
          nowPlus + i,
          nowPlus + i,
        );
    }

    // Page 1 shows newest 25; page 3 includes the older tour
    const page1Res = await app.request(
      "/api/v1/admin/tours?page=1&limit=25",
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(page1Res.status).toBe(200);
    const page1Json = (await page1Res.json()) as {
      data: Array<{ id: string }>;
      meta: { total: number; totalPages: number; page: number };
    };
    expect(page1Json.meta.total).toBeGreaterThanOrEqual(56);
    expect(page1Json.meta.totalPages).toBeGreaterThanOrEqual(3);
    expect(page1Json.data.some((t) => t.id === olderPkg.id)).toBe(false);

    // Search q finds older tour uniquely by title/slug regardless of page offset
    const searchRes = await app.request(
      "/api/v1/admin/tours?q=Expedition&limit=25&page=1",
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as { data: Array<{ id: string }> };
    expect(searchJson.data.some((t) => t.id === olderPkg.id)).toBe(true);

    // Visibility filter finds noindex record
    const noindexRes = await app.request(
      "/api/v1/admin/tours?visibility=noindex&limit=25",
      { headers: { Authorization: `Bearer ${adminToken}` } },
      testEnv.bindings,
    );
    expect(noindexRes.status).toBe(200);
    const noindexJson = (await noindexRes.json()) as { data: Array<{ slug: string }> };
    expect(noindexJson.data.some((t) => t.slug === "bulk-tour-0")).toBe(true);

    // Quick Edit SEO only (with saveAsDraft: true) MUST preserve the staged 2-day itinerary and keep live untouched
    const quickEditRes = await app.request(
      `/api/v1/admin/tours/${olderPkg.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: stagedVer,
          saveAsDraft: true,
          seo: {
            seoTitle: "Quick Edited Spiti Title",
            metaDescription: "Quick edited meta description for Spiti",
          },
        }),
      },
      testEnv.bindings,
    );
    expect(quickEditRes.status).toBe(200);
    const quickEdited = ((await quickEditRes.json()) as {
      data: {
        version: number;
        seo: { metaDescription?: string };
        draft: { itinerary: unknown[]; seo: { metaDescription?: string } };
      };
    }).data;
    expect(quickEdited.seo.metaDescription).toBe("Live Spiti meta description");
    expect(quickEdited.draft.seo.metaDescription).toBe("Quick edited meta description for Spiti");
    expect(quickEdited.draft.itinerary).toHaveLength(2);

    // Stale version on /publish must return 409 Conflict
    const stalePublish = await app.request(
      `/api/v1/admin/tours/${olderPkg.id}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: stagedVer }),
      },
      testEnv.bindings,
    );
    expect(stalePublish.status).toBe(409);

    // Publishing with current version promotes both staged itinerary & quick-edited SEO
    const freshPublish = await app.request(
      `/api/v1/admin/tours/${olderPkg.id}/publish`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: quickEdited.version }),
      },
      testEnv.bindings,
    );
    expect(freshPublish.status).toBe(200);
    const publishedTour = ((await freshPublish.json()) as {
      data: { seo: { metaDescription?: string }; itinerary: unknown[]; hasUnpublishedChanges: boolean };
    }).data;
    expect(publishedTour.seo.metaDescription).toBe("Quick edited meta description for Spiti");
    expect(publishedTour.itinerary).toHaveLength(2);
    expect(publishedTour.hasUnpublishedChanges).toBe(false);
  });
});
