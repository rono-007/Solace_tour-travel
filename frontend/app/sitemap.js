import {
  getTypes,
  getDestinations,
  getPlans,
} from "../features/tours/catalogue.server";
import { getPublicConfig } from "../lib/config.server";
import { guides } from "../features/guides/guides";
import { getPublicSiteCms } from "../features/cms/cms.server";

export const dynamic = "force-dynamic";

export default async function sitemap() {
  const { siteUrl } = await getPublicConfig();
  const baseUrl = siteUrl.replace(/\/$/, "");
  const entries = new Map();

  function addEntry(path, lastModifiedSeconds, priority = 0.7) {
    if (!entries.has(path)) {
      entries.set(path, {
        url: `${baseUrl}${path}`,
        ...(lastModifiedSeconds
          ? { lastModified: new Date(lastModifiedSeconds * 1000) }
          : {}),
        priority,
      });
    }
  }

  addEntry("/tours", null, 0.8);
  addEntry("/travel-guides", null, 0.8);
  for (const guide of guides) addEntry(`/travel-guides/${guide.slug}`, null);

  // Published eligible CMS pages (home -> /, others -> /:slug)
  const cms = await getPublicSiteCms({ requirePages: true });
  for (const p of cms?.pages || []) {
    if (p.seo?.noindex || p.seo?.includeInSitemap === false) continue;
    const path = p.slug === "home" ? "/" : `/${p.slug}`;
    addEntry(
      path,
      p.updatedAt || p.publishedAt || null,
      p.slug === "home" ? 1.0 : 0.8,
    );
  }

  // Published categories, destinations, and deduplicated canonical tour paths
  const types = await getTypes();
  for (const type of types) {
    if (!type.seo?.noindex && type.seo?.includeInSitemap !== false) {
      addEntry(`/tours/${type.slug}`, type.updatedAt || null, 0.8);
    }
    const dests = await getDestinations(type.slug);
    for (const dest of dests) {
      if (!dest.seo?.noindex && dest.seo?.includeInSitemap !== false) {
        addEntry(`/tours/${type.slug}/${dest.slug}`, dest.updatedAt || null, 0.7);
      }
      const { plans } = await getPlans(type.slug, dest.slug);
      for (const plan of plans) {
        if (plan.seo?.noindex || plan.seo?.includeInSitemap === false) continue;
        const canonical =
          plan.canonicalPath ||
          `/tours/${type.slug}/${dest.slug}/${plan.slug}`;
        addEntry(
          canonical,
          plan.updatedAt || plan.publishedAt || null,
          0.9,
        );
      }
    }
  }

  return [...entries.values()];
}
