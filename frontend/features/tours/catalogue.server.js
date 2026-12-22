import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { apiRequest, getBackendTransport } from "../../lib/api.server";
import { tourTypes, destinations, plans } from "./catalogue.fallback";

const source = process.env.CATALOGUE_SOURCE || "local";
if (!["local", "api"].includes(source))
  throw new Error("CATALOGUE_SOURCE must be local or api.");
export const isLocalCatalogue = source === "local";

export async function isLocalCatalogueRuntime() {
  const transport = await getBackendTransport();
  const runtimeSource = transport.catalogueSource || source;
  if (runtimeSource === "api" && transport.mode !== "none") {
    return false;
  }
  return runtimeSource !== "api";
}

async function read(path) {
  try {
    return await apiRequest(path, { next: { revalidate: 60, tags: ["catalogue"] } });
  } catch (error) {
    if (error.status === 404) notFound();
    throw error;
  }
}
export const getCatalogueBootstrap = cache(async () => {
  if (await isLocalCatalogueRuntime()) return null;
  try {
    return await apiRequest("/catalogue/bootstrap", {
      next: { revalidate: 300, tags: ["catalogue"] },
    });
  } catch {
    return null;
  }
});
function validSlug(value) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) notFound();
}
export const getTypes = cache(async () => {
  if (await isLocalCatalogueRuntime()) return tourTypes;
  const bootstrap = await getCatalogueBootstrap();
  if (Array.isArray(bootstrap?.categories)) return bootstrap.categories;
  return read("/tour-types");
});
export async function getType(type) {
  validSlug(type);
  const record = (await getTypes()).find((item) => item.slug === type);
  if (!record) notFound();
  return record;
}
export const getDestinations = cache(async (type) => {
  await getType(type);
  if (!(await isLocalCatalogueRuntime()))
    return read(`/tour-types/${type}/destinations`);
  return destinations
    .filter((place) =>
      plans.some(
        (plan) => plan.destination === place.slug && plan.types.includes(type),
      ),
    )
    .map((place) => ({
      ...place,
      planCount: plans.filter(
        (plan) => plan.destination === place.slug && plan.types.includes(type),
      ).length,
    }));
});
export const getPlans = cache(async (type, destination) => {
  validSlug(destination);
  const place = (await getDestinations(type)).find(
    (item) => item.slug === destination,
  );
  if (!place) notFound();
  const items = (await isLocalCatalogueRuntime())
    ? plans.filter(
        (plan) => plan.destination === destination && plan.types.includes(type),
      )
    : await read(`/tour-types/${type}/destinations/${destination}/plans`);
  return { destination: place, plans: items };
});
export const getPlan = cache(async (type, destination, slug) => {
  validSlug(slug);
  validSlug(destination);
  await getType(type);
  if (!(await isLocalCatalogueRuntime()))
    return read(
      `/tour-types/${type}/destinations/${destination}/plans/${slug}`,
    );
  const plan = plans.find(
    (item) =>
      item.slug === slug &&
      item.destination === destination &&
      item.types.includes(type),
  );
  if (!plan) notFound();
  return plan;
});
export async function getHomeDestinations() {
  if (!(await isLocalCatalogueRuntime())) {
    const bootstrap = await getCatalogueBootstrap();
    if (Array.isArray(bootstrap?.destinations)) {
      return bootstrap.destinations;
    }
  }
  const types = await getTypes();
  const collections = await Promise.all(
    types.map((type) => getDestinations(type.slug)),
  );
  const unique = new Map();
  collections.forEach((items, index) =>
    items.forEach((item) => {
      if (!unique.has(item.slug))
        unique.set(item.slug, { ...item, type: types[index].slug });
    }),
  );
  return Promise.all([...unique.values()].map(async (place) => {
    const { plans } = await getPlans(place.type, place.slug);
    const durations = [...new Set(plans.map(plan => plan.days).filter(Number.isInteger))].sort((a, b) => a - b);
    return { ...place, planCount: plans.length, durations };
  }));
}
export async function getOffer() {
  if (await isLocalCatalogueRuntime()) return null;
  try {
    const bootstrap = await getCatalogueBootstrap();
    if (bootstrap && "offer" in bootstrap) {
      return bootstrap.offer ?? null;
    }
    return await apiRequest("/special-packages?placement=homepage", {
      next: { revalidate: 60, tags: ["catalogue", "promotions"] },
    });
  } catch {
    return null;
  }
}
