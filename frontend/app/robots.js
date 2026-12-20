import { getPublicConfig } from "../lib/config.server";

export const dynamic = "force-dynamic";

export default async function robots() {
  const { siteUrl } = await getPublicConfig();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/admin/"],
    },
    ...(siteUrl ? { sitemap: new URL("/sitemap.xml", siteUrl).href } : {}),
  };
}
