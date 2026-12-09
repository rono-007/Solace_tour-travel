import {
  getTypes,
  getDestinations,
  getPlans,
} from "../features/tours/catalogue.server";
export default async function sitemap() {
  if (!process.env.SITE_URL) return [];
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
    url: new URL(path, process.env.SITE_URL).href,
  }));
}
