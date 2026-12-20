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
    expect(adapterSource).not.toContain("NEXT_PUBLIC_");
  });
});
