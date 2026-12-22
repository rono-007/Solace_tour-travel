import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CMS_SEED_DOCUMENTS } from "../../src/modules/cms/defaults";
import {
  cmsSeoSchema,
  validateContentByKind,
} from "../../src/modules/cms/schemas";

describe("Frontend integration, CMS seed validity & admin domain safety", () => {
  it("validates every baseline seeded CMS document against strict runtime schemas", () => {
    expect(CMS_SEED_DOCUMENTS.length).toBeGreaterThanOrEqual(8);
    for (const seed of CMS_SEED_DOCUMENTS) {
      const validatedContent = validateContentByKind(seed.kind, seed.content);
      const validatedSeo = cmsSeoSchema.parse(seed.seo ?? {});
      expect(validatedContent).toBeTruthy();
      expect(validatedSeo).toBeTruthy();
    }
  });

  it("ensures frontend contains zero .env credential files and uses proxy.js + allowlisted admin API adapter", () => {
    const frontendRoot = resolve(process.cwd(), "../frontend");
    expect(existsSync(resolve(frontendRoot, ".env"))).toBe(false);
    expect(existsSync(resolve(frontendRoot, ".env.local"))).toBe(false);
    expect(existsSync(resolve(frontendRoot, ".dev.vars"))).toBe(false);

    const proxySource = readFileSync(resolve(frontendRoot, "proxy.js"), "utf8");
    expect(proxySource).toContain("admin.solace.in");
    expect(proxySource).toContain("X-Robots-Tag");
    expect(proxySource).toContain("noindex, nofollow");
    expect(proxySource).toContain("cf-access-jwt-assertion");

    const adapterSource = readFileSync(
      resolve(frontendRoot, "app/api/admin/[...path]/route.js"),
      "utf8",
    );
    expect(adapterSource).toContain("ALLOWED_ADMIN_ROUTES");
    expect(adapterSource).toContain("verifySameOriginCsrf");
    expect(adapterSource).toContain("sanitizeSetCookieForHostOnly");
    expect(adapterSource).toContain("analytics\\/(dashboard|summary)");
    expect(adapterSource).toContain("cms\\/reserved-slugs");
    expect(adapterSource).not.toContain("/^overview$/");
    expect(adapterSource).not.toContain("\\/replace$");
    expect(adapterSource).not.toContain("NEXT_PUBLIC_");
  });

  it("enforces role and mutation-scope gating on frontend cache revalidation and diff detection", async () => {
    const frontendRoot = resolve(process.cwd(), "../frontend");
    const revalidateSource = readFileSync(
      resolve(frontendRoot, "app/api/admin/revalidate/route.js"),
      "utf8",
    );
    expect(revalidateSource).toContain("hasRevalidatePermission");
    expect(revalidateSource).toContain("INVALID_SCOPE");
    expect(revalidateSource).toContain("status: 403");

    const { hasRevalidatePermission } = (await import(
      "../../../frontend/lib/revalidate-policy.js"
    )) as {
      hasRevalidatePermission: (permissions: string[], scope: string) => boolean;
    };

    // Viewer / read-only roles must NOT be allowed to refresh caches
    expect(hasRevalidatePermission(["analytics:read", "destinations:read"], "cms_page")).toBe(false);
    expect(hasRevalidatePermission(["analytics:read", "destinations:read"], "catalogue")).toBe(false);
    expect(hasRevalidatePermission(["cms:read"], "cms_page")).toBe(false);
    expect(hasRevalidatePermission(["cms:write"], "cms_page")).toBe(false);
    expect(hasRevalidatePermission(["cms:publish"], "cms_page")).toBe(true);
    expect(hasRevalidatePermission(["cms:publish"], "cms_appearance")).toBe(false);
    expect(hasRevalidatePermission(["cms:appearance"], "cms_appearance")).toBe(true);
    expect(hasRevalidatePermission(["media:write"], "media")).toBe(true);

    // Overview dashboard must never silently fall back to byEventType or call /overview
    const overviewSource = readFileSync(
      resolve(frontendRoot, "features/admin/overview-panel.js"),
      "utf8",
    );
    expect(overviewSource).toContain("/analytics/dashboard");
    expect(overviewSource).toContain("/analytics/summary");
    expect(overviewSource).toContain("eventsByType");
    expect(overviewSource).toContain("Unavailable");
    expect(overviewSource).not.toContain('"/overview"');
    expect(overviewSource).not.toContain("byEventType");

    // Review diff helper identifies unrelated non-SEO changes before SEO publishing
    const { computeCmsRevisionDiff } = (await import(
      "../../../frontend/lib/cms-diff.js"
    )) as {
      computeCmsRevisionDiff: (
        live: Record<string, unknown>,
        draft: Record<string, unknown>,
      ) => {
        slugChanged: boolean;
        hasNonSeoChanges: boolean;
        redirectPreview: { fromPath: string; toPath: string } | null;
      };
    };

    const seoOnlyDiff = computeCmsRevisionDiff(
      {
        exists: true,
        title: "About",
        slug: "about",
        sections: [{ id: "h1", type: "hero", hidden: false, props: { heading: "About Solace" } }],
        seo: { seoTitle: "Old SEO" },
      },
      {
        title: "About",
        slug: "about",
        createRedirectOnSlugChange: true,
        sections: [{ id: "h1", type: "hero", hidden: false, props: { heading: "About Solace" } }],
        seo: { seoTitle: "New SEO" },
      },
    );
    expect(seoOnlyDiff.hasNonSeoChanges).toBe(false);

    const mixedDiff = computeCmsRevisionDiff(
      {
        exists: true,
        title: "About",
        slug: "about",
        sections: [{ id: "h1", type: "hero", hidden: false, props: { heading: "About Solace" } }],
        seo: { seoTitle: "Old SEO" },
      },
      {
        title: "About Us",
        slug: "our-story",
        createRedirectOnSlugChange: true,
        sections: [{ id: "h1", type: "hero", hidden: false, props: { heading: "Edited Hero" } }],
        seo: { seoTitle: "New SEO" },
      },
    );
    expect(mixedDiff.hasNonSeoChanges).toBe(true);
    expect(mixedDiff.slugChanged).toBe(true);
    expect(mixedDiff.redirectPreview).toEqual({
      fromPath: "/about",
      toPath: "/our-story",
    });
  });

  it("enforces Solace Studio admin navigation, sticky editor states, RBAC publish gating, overview queues, and tour thumbnails", () => {
    const frontendRoot = resolve(process.cwd(), "../frontend");

    const shellSource = readFileSync(
      resolve(frontendRoot, "features/admin/admin-shell.js"),
      "utf8",
    );
    expect(shellSource).toContain('label: "Content"');
    expect(shellSource).toContain('label: "Site design"');
    expect(shellSource).toContain('label: "Operations"');
    expect(shellSource).toContain('label: "Header & Footer"');
    expect(shellSource).toContain("<TopBreadcrumb pathname={pathname} />");
    expect(shellSource).toContain("sidebarRolePill");
    expect(shellSource).not.toContain('<span>Solace Studio</span>\n        </div>\n        <div className={styles.btnRow}>');

    const pagesSource = readFileSync(
      resolve(frontendRoot, "features/admin/pages-panel.js"),
      "utf8",
    );
    expect(pagesSource).toContain('"Unsaved changes"');
    expect(pagesSource).toContain('"Draft saved"');
    expect(pagesSource).toContain('"Published"');
    expect(pagesSource).toContain("Review & publish");
    expect(pagesSource).toContain("canPublish");
    expect(pagesSource).toContain("In-Editor Preview (Unsaved)");
    expect(pagesSource).toContain("Saved Draft Site");
    expect(pagesSource).toContain("useAdminBreadcrumb");

    const reviewModalSource = readFileSync(
      resolve(frontendRoot, "features/admin/cms-review-modal.js"),
      "utf8",
    );
    expect(reviewModalSource).toContain("canPublish");
    expect(reviewModalSource).toContain("Publish permission");

    const overviewSource = readFileSync(
      resolve(frontendRoot, "features/admin/overview-panel.js"),
      "utf8",
    );
    expect(overviewSource).toContain("Unpublished Changes");
    expect(overviewSource).toContain("Enquiries Awaiting Attention");
    expect(overviewSource).toContain("Failed Email Deliveries");

    const toursSource = readFileSync(
      resolve(frontendRoot, "features/admin/tours-panel.js"),
      "utf8",
    );
    expect(toursSource).toContain("TourPackageThumbnail");
    expect(toursSource).toContain("tourThumbFallback");
    expect(toursSource).toContain("useAdminBreadcrumb");
  });

  it("aligns SEO Studio, shared SEO fields, tour/page diffing, and public metadata resolution", async () => {
    const frontendRoot = resolve(process.cwd(), "../frontend");

    const {
      buildPublicPageFallback,
      buildPublicTourFallback,
      resolveEffectiveMetadata,
      buildCmsMetadata,
    } = (await import("../../../frontend/lib/seo-metadata.js")) as {
      buildPublicPageFallback: (doc: Record<string, unknown>) => Record<string, unknown>;
      buildPublicTourFallback: (
        tour: Record<string, unknown>,
        lookups: { destinations: Array<Record<string, unknown>>; categories: Array<Record<string, unknown>> },
      ) => Record<string, unknown>;
      resolveEffectiveMetadata: (opts: Record<string, unknown>) => Record<string, unknown>;
      buildCmsMetadata: (seo: Record<string, unknown>, fallback: Record<string, unknown>) => Record<string, unknown>;
    };

    const pageFallback = buildPublicPageFallback({
      slug: "home",
      title: "Home Page",
      draft: { content: { sections: [{ type: "hero", props: { heading: "Find Your Peace" } }] } },
    });
    expect(pageFallback.title).toBe("Solace Tours and Travels | Find Your Peace");
    expect(pageFallback.visibleH1).toBe("Find Your Peace");

    const tourFallback = buildPublicTourFallback(
      {
        title: "Sikkim Escape",
        slug: "sikkim-escape",
        destinationId: "dest-1",
        categoryIds: ["cat-2", "cat-1"],
        days: 5,
        nights: 4,
        format: "private",
        summary: "Monasteries and tea gardens.",
      },
      {
        destinations: [{ id: "dest-1", slug: "sikkim", name: "Sikkim" }],
        categories: [
          { id: "cat-1", slug: "domestic", sortOrder: 1 },
          { id: "cat-2", slug: "honeymoon", sortOrder: 2 },
        ],
      },
    );
    expect(tourFallback.path).toBe("/tours/domestic/sikkim/sikkim-escape");
    expect(String(tourFallback.description)).toContain("5-day / 4-night private Sikkim itinerary");

    // Absolute canonical & noindex parity check against buildCmsMetadata
    const resolvedTour = resolveEffectiveMetadata({
      seo: {
        seoTitle: "",
        metaDescription: "",
        canonicalUrl: "https://partner.solacetour.in/special/sikkim",
        noindex: true,
      },
      fallback: tourFallback,
      siteUrl: "https://solacetour.in",
      status: "published",
    });
    const nextMeta = buildCmsMetadata(
      {
        seoTitle: "",
        metaDescription: "",
        canonicalUrl: "https://partner.solacetour.in/special/sikkim",
        noindex: true,
      },
      tourFallback,
    );
    expect(resolvedTour.title).toBe(nextMeta.title);
    expect(resolvedTour.description).toBe(nextMeta.description);
    expect(resolvedTour.canonicalResolvedUrl).toBe("https://partner.solacetour.in/special/sikkim");
    expect(resolvedTour.inSitemap).toBe(false);

    // UI structural contract checks
    const seoPanelSource = readFileSync(
      resolve(frontendRoot, "features/admin/seo-panel.js"),
      "utf8",
    );
    expect(seoPanelSource).toContain("Quick Edit");
    expect(seoPanelSource).toContain("Save draft");
    expect(seoPanelSource).toContain("Discard");
    expect(seoPanelSource).toContain("Keep editing");
    expect(seoPanelSource).toContain("useAdminUnsavedGuard");
    expect(seoPanelSource).toContain("Review &amp; publish");

    const seoFieldsSource = readFileSync(
      resolve(frontendRoot, "features/admin/seo-fields.js"),
      "utf8",
    );
    expect(seoFieldsSource).toContain("Search appearance");
    expect(seoFieldsSource).toContain("Social sharing");
    expect(seoFieldsSource).toContain("Advanced");
    expect(seoFieldsSource).toContain("Search visibility");
    expect(seoFieldsSource).toContain("Restore default");

    const { computeTourRevisionDiff } = (await import("../../../frontend/lib/cms-diff.js")) as {
      computeTourRevisionDiff: (
        live: Record<string, unknown>,
        draft: Record<string, unknown>,
      ) => {
        hasNonSeoChanges: boolean;
        hasSeoChanges: boolean;
        sectionChanges: Array<{ label: string }>;
        seoChanges: Array<{ field: string }>;
      };
    };
    const tDiff = computeTourRevisionDiff(
      {
        id: "t1",
        status: "published",
        title: "Old Tour",
        slug: "old-tour",
        itinerary: [{ day: 1, title: "A", description: "B" }],
        seo: { metaDescription: "Old" },
      },
      {
        title: "Old Tour",
        slug: "old-tour",
        itinerary: [
          { day: 1, title: "A", description: "B" },
          { day: 2, title: "C", description: "D" },
        ],
        seo: { metaDescription: "New" },
      },
    );
    expect(tDiff.hasNonSeoChanges).toBe(true);
    expect(tDiff.hasSeoChanges).toBe(true);
    expect(tDiff.sectionChanges.some((c) => c.label.includes("Itinerary"))).toBe(true);
    expect(tDiff.seoChanges.some((c) => c.field === "metaDescription")).toBe(true);
  });

  it("merges Tours and Destinations into destination-first Tour catalogue while preserving existing bookmarks", () => {
    const frontendRoot = resolve(process.cwd(), "../frontend");
    const shellSource = readFileSync(
      resolve(frontendRoot, "features/admin/admin-shell.js"),
      "utf8",
    );
    expect(shellSource).toContain('label: "Tour catalogue"');
    expect(shellSource).toContain('href: "/admin/catalogue"');
    expect(shellSource).toContain('perms: ["tours:read", "destinations:read"]');
    expect(shellSource).toContain('matchPrefixes: ["/admin/catalogue", "/admin/tours", "/admin/destinations"]');
    expect(shellSource).not.toContain('label: "Tours"');
    expect(shellSource).not.toContain('label: "Destinations"');

    const catalogueSource = readFileSync(
      resolve(frontendRoot, "features/admin/tour-catalogue-panel.js"),
      "utf8",
    );
    expect(catalogueSource).toContain("Add destination");
    expect(catalogueSource).toContain("Edit destination");
    expect(catalogueSource).toContain("Add tour to ");
    expect(catalogueSource).toContain("Add the first tour");
    expect(catalogueSource).toContain("Trip details");
    expect(catalogueSource).toContain("Day-by-day itinerary");
    expect(catalogueSource).toContain("Photos &amp; inclusions");
    expect(catalogueSource).toContain("Tour name");
    expect(catalogueSource).toContain("Number of nights");
    expect(catalogueSource).toContain("Cover photo");
    expect(catalogueSource).toContain("Save draft");
    expect(catalogueSource).toContain("Review &amp; publish");
    expect(catalogueSource).toContain("Unsaved changes");
    expect(catalogueSource).toContain("canWriteDestinations");
    expect(catalogueSource).toContain("canPublishTours");

    const catalogueRoute = readFileSync(
      resolve(frontendRoot, "app/admin/(dashboard)/catalogue/page.js"),
      "utf8",
    );
    const legacyToursRoute = readFileSync(
      resolve(frontendRoot, "app/admin/(dashboard)/tours/page.js"),
      "utf8",
    );
    const legacyDestsRoute = readFileSync(
      resolve(frontendRoot, "app/admin/(dashboard)/destinations/page.js"),
      "utf8",
    );
    expect(catalogueRoute).toContain("TourCataloguePanel");
    expect(legacyToursRoute).toContain("ToursPanel");
    expect(legacyDestsRoute).toContain("DestinationsPanel");
  });
});
