import { tourPackages } from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";
import type {
  CoverImageDto,
  ItineraryEntry,
  TravellerRules,
} from "./types";

export function parseTravellerRules(rawJson: string): TravellerRules {
  const parsed = parseJsonSafe<Partial<TravellerRules>>(rawJson, {});
  return {
    adultsMin: typeof parsed.adultsMin === "number" ? parsed.adultsMin : 1,
    childrenAllowed: parsed.childrenAllowed ?? true,
    infantsAllowed: parsed.infantsAllowed ?? true,
    countChildrenTowardOccupancy:
      parsed.countChildrenTowardOccupancy ?? true,
    countInfantsTowardOccupancy:
      parsed.countInfantsTowardOccupancy ?? false,
    ...(parsed.childMaxAge !== undefined
      ? { childMaxAge: parsed.childMaxAge }
      : {}),
    ...(parsed.infantMaxAge !== undefined
      ? { infantMaxAge: parsed.infantMaxAge }
      : {}),
  };
}

export function formatCoverImage(
  media:
    | {
        url: string;
        alt: string;
        width: number;
        height: number;
        focalX: number;
        focalY: number;
        status?: string;
        deletedAt?: number | null;
      }
    | null
    | undefined,
  requirePublished = true,
): CoverImageDto | null {
  if (!media) return null;
  if (requirePublished && (media.status !== "published" || media.deletedAt)) {
    return null;
  }
  return {
    url: media.url,
    alt: media.alt,
    width: media.width,
    height: media.height,
    focalX: media.focalX,
    focalY: media.focalY,
  };
}

export function formatAdminPackage(
  pkg: typeof tourPackages.$inferSelect,
  categoryIds: string[],
  coverMedia?: { url: string; alt: string } | null,
) {
  return {
    id: pkg.id,
    slug: pkg.slug,
    title: pkg.title,
    destinationId: pkg.destinationId,
    classification: pkg.classification,
    format: pkg.format,
    categoryIds,
    summary: pkg.summary,
    description: pkg.description,
    days: pkg.days,
    nights: pkg.nights,
    minTravellers: pkg.minTravellers,
    maxTravellers: pkg.maxTravellers,
    minDepartureTravellers: pkg.minDepartureTravellers,
    travellerRules: parseTravellerRules(pkg.travellerRulesJson),
    itinerary: parseJsonSafe<ItineraryEntry[]>(pkg.itineraryJson, []),
    inclusions: parseJsonSafe<string[]>(pkg.inclusionsJson, []),
    exclusions: parseJsonSafe<string[]>(pkg.exclusionsJson, []),
    gallery: parseJsonSafe(pkg.galleryJson, []),
    additionalInfo: parseJsonSafe<Record<string, unknown>>(
      pkg.additionalInfoJson,
      {},
    ),
    coverImageId: pkg.coverImageId,
    ...(coverMedia !== undefined ? { coverImage: coverMedia } : {}),
    themeKey: pkg.themeKey,
    seo: parseJsonSafe<Record<string, unknown>>(pkg.seoJson, {}),
    draft: pkg.draftJson
      ? parseJsonSafe<Record<string, unknown> | null>(pkg.draftJson, null)
      : null,
    hasUnpublishedChanges: Boolean(pkg.draftJson),
    isSample: pkg.isSample === 1,
    isFeatured: pkg.isFeatured === 1,
    status: pkg.status,
    publishedAt: pkg.publishedAt,
    deletedAt: pkg.deletedAt,
    version: pkg.version,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}
