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
});
