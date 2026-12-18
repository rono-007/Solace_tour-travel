import {
  getTypes,
  getDestinations,
  getPlans,
} from "../features/tours/catalogue.server";
import { getPublicConfig } from "../lib/config.server";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const { siteUrl } = await getPublicConfig();
  if (!siteUrl) return [];
  const paths = new Set(["/", "/flights", "/hotels"]);
  for (const type of await getTypes()) {
    paths.add("/tours/" + type.slug);
    for (const destination of await getDestinations(type.slug)) {
      const base = `/tours/${type.slug}/${destination.slug}`;
      paths.add(base);
      const data = await getPlans(type.slug, destination.slug);
      for (const plan of data.plans)
        paths.add(plan.canonicalPath || base + "/" + plan.slug);
    }
  }
  return [...paths].map((path) => ({
    url: new URL(path, siteUrl).href,
  }));
}
