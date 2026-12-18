import { and, asc, desc, eq, gte, inArray, isNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";

export interface CoverImageDto {
  url: string;
  alt: string;
  width?: number;
  height?: number;
  focalX?: number;
  focalY?: number;
}

export interface ItineraryEntry {
  day: number;
  title: string;
  description: string;
}

export interface TravellerRules {
  adultsMin: number;
  childrenAllowed: boolean;
  infantsAllowed: boolean;
  childMaxAge?: number;
  infantMaxAge?: number;
}

export interface GalleryEntry {
  mediaId: string;
  alt: string;
  focalX: number;
  focalY: number;
}

function formatCoverImage(
  media: {
    url: string;
    alt: string;
    width: number;
    height: number;
    focalX: number;
    focalY: number;
    status?: string;
    deletedAt?: number | null;
  } | null | undefined,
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

export async function listPublishedCategories(db: AppDatabase) {
  return db
    .select({
      slug: tourCategories.slug,
      label: tourCategories.label,
      caption: tourCategories.caption,
      icon: tourCategories.icon,
    })
    .from(tourCategories)
    .where(
      and(
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
      ),
    )
    .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));
}

export async function findPublishedCategoryBySlug(
  db: AppDatabase,
  slug: string,
) {
  const rows = await db
    .select()
    .from(tourCategories)
    .where(
      and(
        eq(tourCategories.slug, slug),
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listPublishedDestinationsByCategory(
  db: AppDatabase,
  categorySlug: string,
) {
  const category = await findPublishedCategoryBySlug(db, categorySlug);
  if (!category) return null;

  const rows = await db
    .select({
      dest: destinations,
      cover: mediaAssets,
      packageId: tourPackages.id,
    })
    .from(packageCategories)
    .innerJoin(tourPackages, eq(packageCategories.packageId, tourPackages.id))
    .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
    .leftJoin(mediaAssets, eq(destinations.coverImageId, mediaAssets.id))
    .where(
      and(
        eq(packageCategories.categoryId, category.id),
        eq(tourPackages.status, "published"),
        isNull(tourPackages.deletedAt),
        eq(destinations.status, "published"),
        isNull(destinations.deletedAt),
      ),
    )
    .orderBy(asc(destinations.name));

  const grouped = new Map<
    string,
    {
      slug: string;
      name: string;
      country: string;
      region: string;
      classification: string;
      summary: string;
      description: string;
      coverImage: CoverImageDto | null;
      packageIds: Set<string>;
    }
  >();

  for (const row of rows) {
    const existing = grouped.get(row.dest.slug);
    if (existing) {
      existing.packageIds.add(row.packageId);
      continue;
    }
    grouped.set(row.dest.slug, {
      slug: row.dest.slug,
      name: row.dest.name,
      country: row.dest.country,
      region: row.dest.region,
      classification: row.dest.classification,
      summary: row.dest.summary,
      description: row.dest.description,
      coverImage: formatCoverImage(row.cover, true),
      packageIds: new Set([row.packageId]),
    });
  }

  return Array.from(grouped.values()).map(({ packageIds, ...rest }) => ({
    ...rest,
    planCount: packageIds.size,
  }));
}

export async function listPublishedPlansForDestination(
  db: AppDatabase,
  categorySlug: string,
  destinationSlug: string,
  durationFilter?: number,
) {
  const category = await findPublishedCategoryBySlug(db, categorySlug);
  if (!category) return null;

  const destRows = await db
    .select({
      dest: destinations,
      cover: mediaAssets,
    })
    .from(destinations)
    .leftJoin(mediaAssets, eq(destinations.coverImageId, mediaAssets.id))
    .where(
      and(
        eq(destinations.slug, destinationSlug),
        eq(destinations.status, "published"),
        isNull(destinations.deletedAt),
      ),
    )
    .limit(1);

  const destEntry = destRows[0];
  if (!destEntry) return null;

  // Validate that this category actually has at least one published plan for this destination
  const allCategoryPlans = await db
    .select({
      pkg: tourPackages,
      cover: mediaAssets,
    })
    .from(packageCategories)
    .innerJoin(tourPackages, eq(packageCategories.packageId, tourPackages.id))
    .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
    .where(
      and(
        eq(packageCategories.categoryId, category.id),
        eq(tourPackages.destinationId, destEntry.dest.id),
        eq(tourPackages.status, "published"),
        isNull(tourPackages.deletedAt),
      ),
    )
    .orderBy(asc(tourPackages.days), asc(tourPackages.slug));

  if (allCategoryPlans.length === 0) return null;

  const filtered = durationFilter
    ? allCategoryPlans.filter((row) => row.pkg.days === durationFilter)
    : allCategoryPlans;

  // Fetch canonical (primary) category slug per package
  const pkgIds = filtered.map((r) => r.pkg.id);
  const categoryMap = new Map<string, string[]>();
  if (pkgIds.length > 0) {
    const catRows = await db
      .select({
        packageId: packageCategories.packageId,
        slug: tourCategories.slug,
      })
      .from(packageCategories)
      .innerJoin(
        tourCategories,
        eq(packageCategories.categoryId, tourCategories.id),
      )
      .where(
        and(
          inArray(packageCategories.packageId, pkgIds),
          eq(tourCategories.status, "published"),
          isNull(tourCategories.deletedAt),
        ),
      )
      .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));

    for (const c of catRows) {
      const list = categoryMap.get(c.packageId) || [];
      list.push(c.slug);
      categoryMap.set(c.packageId, list);
    }
  }

  const plans = filtered.map(({ pkg, cover }) => {
    const types = categoryMap.get(pkg.id) || [categorySlug];
    const primaryType = types[0] || categorySlug;
    return {
      slug: pkg.slug,
      title: pkg.title,
      days: pkg.days,
      nights: pkg.nights,
      summary: pkg.summary,
      classification: pkg.classification,
      format: pkg.format,
      sample: pkg.isSample === 1,
      featured: pkg.isFeatured === 1,
      themeKey: pkg.themeKey,
      types,
      canonicalPath: `/tours/${primaryType}/${destEntry.dest.slug}/${pkg.slug}`,
      coverImage:
        formatCoverImage(cover, true) ?? formatCoverImage(destEntry.cover, true),
    };
  });

  return {
    destination: {
      slug: destEntry.dest.slug,
      name: destEntry.dest.name,
      country: destEntry.dest.country,
      region: destEntry.dest.region,
      classification: destEntry.dest.classification,
      summary: destEntry.dest.summary,
      description: destEntry.dest.description,
      coverImage: formatCoverImage(destEntry.cover, true),
    },
    plans,
  };
}

export async function findPublishedPlanDetail(
  db: AppDatabase,
  categorySlug: string,
  destinationSlug: string,
  planSlug: string,
) {
  const rows = await db
    .select({
      pkg: tourPackages,
      dest: destinations,
      pkgCover: mediaAssets,
    })
    .from(tourPackages)
    .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
    .innerJoin(
      packageCategories,
      eq(packageCategories.packageId, tourPackages.id),
    )
    .innerJoin(
      tourCategories,
      eq(packageCategories.categoryId, tourCategories.id),
    )
    .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
    .where(
      and(
        eq(tourCategories.slug, categorySlug),
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
        eq(destinations.slug, destinationSlug),
        eq(destinations.status, "published"),
        isNull(destinations.deletedAt),
        eq(tourPackages.slug, planSlug),
        eq(tourPackages.status, "published"),
        isNull(tourPackages.deletedAt),
      ),
    )
    .limit(1);

  const match = rows[0];
  if (!match) return null;

  const { pkg, dest, pkgCover } = match;

  const [destCoverRows, catRows] = await Promise.all([
    dest.coverImageId
      ? db
          .select()
          .from(mediaAssets)
          .where(eq(mediaAssets.id, dest.coverImageId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({ slug: tourCategories.slug })
      .from(packageCategories)
      .innerJoin(
        tourCategories,
        eq(packageCategories.categoryId, tourCategories.id),
      )
      .where(
        and(
          eq(packageCategories.packageId, pkg.id),
          eq(tourCategories.status, "published"),
          isNull(tourCategories.deletedAt),
        ),
      )
      .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug)),
  ]);

  const galleryMeta = parseJsonSafe<GalleryEntry[]>(pkg.galleryJson, []);
  const galleryIds = galleryMeta.map((g) => g.mediaId).filter(Boolean);
  const galleryMediaRows =
    galleryIds.length > 0
      ? await db
          .select()
          .from(mediaAssets)
          .where(
            and(
              inArray(mediaAssets.id, galleryIds),
              eq(mediaAssets.status, "published"),
              isNull(mediaAssets.deletedAt),
            ),
          )
      : [];

  const galleryMap = new Map(galleryMediaRows.map((m) => [m.id, m]));
  const gallery: CoverImageDto[] = [];
  for (const item of galleryMeta) {
    const asset = galleryMap.get(item.mediaId);
    if (!asset) continue;
    gallery.push({
      url: asset.url,
      alt: item.alt || asset.alt,
      width: asset.width,
      height: asset.height,
      focalX: item.focalX ?? asset.focalX,
      focalY: item.focalY ?? asset.focalY,
    });
  }

  const types = catRows.map((c) => c.slug);
  const primaryType = types[0] || categorySlug;

  // Strictly NO internal UUIDs in public response!
  return {
    slug: pkg.slug,
    destination: dest.slug,
    destinationName: dest.name,
    country: dest.country,
    region: dest.region,
    classification: pkg.classification,
    format: pkg.format,
    title: pkg.title,
    themeKey: pkg.themeKey,
    types,
    days: pkg.days,
    nights: pkg.nights,
    minTravellers: pkg.minTravellers,
    maxTravellers: pkg.maxTravellers,
    minDepartureTravellers: pkg.minDepartureTravellers,
    travellerRules: parseJsonSafe<TravellerRules>(pkg.travellerRulesJson, {
      adultsMin: 1,
      childrenAllowed: true,
      infantsAllowed: true,
    }),
    summary: pkg.summary,
    description: pkg.description,
    coverImage:
      formatCoverImage(pkgCover, true) ??
      formatCoverImage(destCoverRows[0], true),
    gallery,
    sample: pkg.isSample === 1,
    featured: pkg.isFeatured === 1,
    canonicalPath: `/tours/${primaryType}/${dest.slug}/${pkg.slug}`,
    itinerary: parseJsonSafe<ItineraryEntry[]>(pkg.itineraryJson, []),
    inclusions: parseJsonSafe<string[]>(pkg.inclusionsJson, []),
    exclusions: parseJsonSafe<string[]>(pkg.exclusionsJson, []),
    additionalInfo: parseJsonSafe<Record<string, unknown>>(
      pkg.additionalInfoJson,
      {},
    ),
  };
}

export async function searchPublishedPackages(
  db: AppDatabase,
  filters: {
    q?: string;
    type?: string;
    destination?: string;
    classification?: string;
    format?: string;
    minDays?: number;
    maxDays?: number;
    featured?: boolean;
    limit: number;
    offset: number;
  },
) {
  const conditions: SQL[] = [
    eq(tourPackages.status, "published"),
    isNull(tourPackages.deletedAt),
    eq(destinations.status, "published"),
    isNull(destinations.deletedAt),
  ];

  if (filters.q) {
    const pattern = `%${filters.q.trim()}%`;
    conditions.push(
      or(
        like(tourPackages.title, pattern),
        like(tourPackages.summary, pattern),
        like(destinations.name, pattern),
      )!,
    );
  }
  if (filters.destination) {
    conditions.push(eq(destinations.slug, filters.destination));
  }
  if (filters.classification) {
    conditions.push(eq(tourPackages.classification, filters.classification));
  }
  if (filters.format) {
    conditions.push(eq(tourPackages.format, filters.format));
  }
  if (filters.minDays !== undefined) {
    conditions.push(gte(tourPackages.days, filters.minDays));
  }
  if (filters.maxDays !== undefined) {
    conditions.push(lte(tourPackages.days, filters.maxDays));
  }
  if (filters.featured !== undefined) {
    conditions.push(eq(tourPackages.isFeatured, filters.featured ? 1 : 0));
  }

  let pkgIdsFilter: string[] | null = null;
  if (filters.type) {
    const cat = await findPublishedCategoryBySlug(db, filters.type);
    if (!cat) return { items: [], total: 0 };
    const matched = await db
      .select({ packageId: packageCategories.packageId })
      .from(packageCategories)
      .where(eq(packageCategories.categoryId, cat.id));
    pkgIdsFilter = matched.map((m) => m.packageId);
    if (pkgIdsFilter.length === 0) return { items: [], total: 0 };
    conditions.push(inArray(tourPackages.id, pkgIdsFilter));
  }

  const whereClause = and(...conditions);

  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)` })
      .from(tourPackages)
      .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
      .where(whereClause),
    db
      .select({
        pkg: tourPackages,
        dest: destinations,
        cover: mediaAssets,
      })
      .from(tourPackages)
      .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
      .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
      .where(whereClause)
      .orderBy(desc(tourPackages.isFeatured), asc(tourPackages.days), asc(tourPackages.slug))
      .limit(filters.limit)
      .offset(filters.offset),
  ]);

  const total = Number(countRows[0]?.total ?? 0);
  const ids = rows.map((r) => r.pkg.id);
  const catMap = new Map<string, string[]>();
  if (ids.length > 0) {
    const cats = await db
      .select({
        packageId: packageCategories.packageId,
        slug: tourCategories.slug,
      })
      .from(packageCategories)
      .innerJoin(
        tourCategories,
        eq(packageCategories.categoryId, tourCategories.id),
      )
      .where(
        and(
          inArray(packageCategories.packageId, ids),
          eq(tourCategories.status, "published"),
          isNull(tourCategories.deletedAt),
        ),
      )
      .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));
    for (const c of cats) {
      const list = catMap.get(c.packageId) || [];
      list.push(c.slug);
      catMap.set(c.packageId, list);
    }
  }

  const items = rows.map(({ pkg, dest, cover }) => {
    const types = catMap.get(pkg.id) || [];
    const primaryType = types[0] || "international";
    return {
      slug: pkg.slug,
      title: pkg.title,
      destination: dest.slug,
      destinationName: dest.name,
      country: dest.country,
      region: dest.region,
      classification: pkg.classification,
      format: pkg.format,
      days: pkg.days,
      nights: pkg.nights,
      summary: pkg.summary,
      themeKey: pkg.themeKey,
      sample: pkg.isSample === 1,
      featured: pkg.isFeatured === 1,
      types,
      canonicalPath: `/tours/${primaryType}/${dest.slug}/${pkg.slug}`,
      coverImage: formatCoverImage(cover, true),
    };
  });

  return { items, total };
}

export async function findPublishedPackageForEnquiry(
  db: AppDatabase,
  categorySlug: string,
  destinationSlug: string,
  planSlug: string,
) {
  const rows = await db
    .select({
      id: tourPackages.id,
      title: tourPackages.title,
      days: tourPackages.days,
      nights: tourPackages.nights,
      minTravellers: tourPackages.minTravellers,
      maxTravellers: tourPackages.maxTravellers,
      travellerRulesJson: tourPackages.travellerRulesJson,
    })
    .from(tourPackages)
    .innerJoin(destinations, eq(tourPackages.destinationId, destinations.id))
    .innerJoin(
      packageCategories,
      eq(packageCategories.packageId, tourPackages.id),
    )
    .innerJoin(
      tourCategories,
      eq(packageCategories.categoryId, tourCategories.id),
    )
    .where(
      and(
        eq(tourCategories.slug, categorySlug),
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
        eq(destinations.slug, destinationSlug),
        eq(destinations.status, "published"),
        isNull(destinations.deletedAt),
        eq(tourPackages.slug, planSlug),
        eq(tourPackages.status, "published"),
        isNull(tourPackages.deletedAt),
      ),
    )
    .limit(1);

  return rows[0] ?? null;
}
