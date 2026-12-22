import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  tourCategories,
  tourPackages,
  tourRevisions,
} from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";
import { formatCoverImage, parseTravellerRules } from "./mapper";
import type { CoverImageDto, GalleryEntry, ItineraryEntry } from "./types";

function escapeSqlLikePattern(raw: string): string {
  return `%${raw.trim().replace(/[\\%_]/g, "\\$&")}%`;
}

function chunkIds(ids: string[], size = 80): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function formatPublicSeoAllowlist(seoJson: string | null | undefined) {
  const parsed = parseJsonSafe<Record<string, unknown>>(seoJson ?? "{}", {});
  return {
    ...(typeof parsed.seoTitle === "string" && parsed.seoTitle ? { seoTitle: parsed.seoTitle } : {}),
    ...(typeof parsed.metaDescription === "string" && parsed.metaDescription
      ? { metaDescription: parsed.metaDescription }
      : {}),
    ...(typeof parsed.canonicalUrl === "string" && parsed.canonicalUrl
      ? { canonicalUrl: parsed.canonicalUrl }
      : {}),
    ...(typeof parsed.ogTitle === "string" && parsed.ogTitle ? { ogTitle: parsed.ogTitle } : {}),
    ...(typeof parsed.ogDescription === "string" && parsed.ogDescription
      ? { ogDescription: parsed.ogDescription }
      : {}),
    ...(typeof parsed.ogImageUrl === "string" && parsed.ogImageUrl
      ? { ogImageUrl: parsed.ogImageUrl }
      : {}),
    noindex: Boolean(parsed.noindex),
    nofollow: Boolean(parsed.nofollow),
    includeInSitemap: parsed.includeInSitemap !== false,
  };
}

export async function listPublishedCategories(db: AppDatabase) {
  const rows = await db
    .select({
      slug: tourCategories.slug,
      label: tourCategories.label,
      caption: tourCategories.caption,
      icon: tourCategories.icon,
      seoJson: tourCategories.seoJson,
      updatedAt: tourCategories.updatedAt,
    })
    .from(tourCategories)
    .where(
      and(
        eq(tourCategories.status, "published"),
        isNull(tourCategories.deletedAt),
      ),
    )
    .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug));

  return rows.map((row) => ({
    slug: row.slug,
    label: row.label,
    caption: row.caption,
    icon: row.icon,
    seo: formatPublicSeoAllowlist(row.seoJson),
    updatedAt: row.updatedAt,
  }));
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
      seo: ReturnType<typeof formatPublicSeoAllowlist>;
      updatedAt: number;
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
      seo: formatPublicSeoAllowlist(row.dest.seoJson),
      updatedAt: row.dest.updatedAt,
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

  const pkgIds = filtered.map((r) => r.pkg.id);
  const categoryMap = new Map<string, string[]>();
  for (const batch of chunkIds(pkgIds)) {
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
          inArray(packageCategories.packageId, batch),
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
      minTravellers: pkg.minTravellers,
      maxTravellers: pkg.maxTravellers,
      minDepartureTravellers: pkg.minDepartureTravellers,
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
      seo: formatPublicSeoAllowlist(pkg.seoJson),
      publishedAt: pkg.publishedAt,
      updatedAt: pkg.updatedAt,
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
      seo: formatPublicSeoAllowlist(destEntry.dest.seoJson),
      updatedAt: destEntry.dest.updatedAt,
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
    travellerRules: parseTravellerRules(pkg.travellerRulesJson),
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
    seo: parseJsonSafe<Record<string, unknown>>(pkg.seoJson, {}),
    publishedAt: pkg.publishedAt,
    updatedAt: pkg.updatedAt,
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
    const pattern = escapeSqlLikePattern(filters.q);
    conditions.push(
      or(
        sql`${tourPackages.title} LIKE ${pattern} ESCAPE '\\'`,
        sql`${tourPackages.summary} LIKE ${pattern} ESCAPE '\\'`,
        sql`${destinations.name} LIKE ${pattern} ESCAPE '\\'`,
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

  if (filters.type) {
    const cat = await findPublishedCategoryBySlug(db, filters.type);
    if (!cat) return { items: [], total: 0 };
    conditions.push(
      sql`EXISTS (SELECT 1 FROM package_categories pc WHERE pc.package_id = ${tourPackages.id} AND pc.category_id = ${cat.id})`,
    );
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
      .orderBy(
        desc(tourPackages.isFeatured),
        asc(tourPackages.days),
        asc(tourPackages.slug),
      )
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
      minTravellers: pkg.minTravellers,
      maxTravellers: pkg.maxTravellers,
      minDepartureTravellers: pkg.minDepartureTravellers,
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
      minDepartureTravellers: tourPackages.minDepartureTravellers,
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

export async function listAdminPackages(
  db: AppDatabase,
  options: {
    status?: string;
    destinationId?: string;
    includeDeleted: boolean;
    q?: string;
    hasDraft?: boolean;
    visibility?: "noindex" | "inheritedTitle";
    limit: number;
    offset: number;
  },
) {
  const conditions: SQL[] = [];
  if (!options.includeDeleted) {
    conditions.push(isNull(tourPackages.deletedAt));
  }
  if (options.status) {
    conditions.push(eq(tourPackages.status, options.status));
  }
  if (options.destinationId) {
    conditions.push(eq(tourPackages.destinationId, options.destinationId));
  }
  if (options.hasDraft === true) {
    conditions.push(
      or(
        isNotNull(tourPackages.draftJson),
        eq(tourPackages.status, "draft"),
      )!,
    );
  } else if (options.hasDraft === false) {
    conditions.push(
      and(
        isNull(tourPackages.draftJson),
        sql`${tourPackages.status} != 'draft'`,
      )!,
    );
  }
  if (options.q) {
    const pattern = escapeSqlLikePattern(options.q);
    conditions.push(
      or(
        sql`${tourPackages.title} LIKE ${pattern} ESCAPE '\\'`,
        sql`${tourPackages.slug} LIKE ${pattern} ESCAPE '\\'`,
        sql`${tourPackages.summary} LIKE ${pattern} ESCAPE '\\'`,
        sql`${destinations.name} LIKE ${pattern} ESCAPE '\\'`,
        sql`json_extract(${tourPackages.draftJson}, '$.title') LIKE ${pattern} ESCAPE '\\'`,
        sql`json_extract(${tourPackages.draftJson}, '$.seo.seoTitle') LIKE ${pattern} ESCAPE '\\'`,
        sql`json_extract(${tourPackages.seoJson}, '$.seoTitle') LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  }
  if (options.visibility === "noindex") {
    conditions.push(
      sql`CASE WHEN ${tourPackages.draftJson} IS NOT NULL THEN json_extract(${tourPackages.draftJson}, '$.seo.noindex') ELSE json_extract(${tourPackages.seoJson}, '$.noindex') END = 1`,
    );
  } else if (options.visibility === "inheritedTitle") {
    conditions.push(
      sql`COALESCE(NULLIF(TRIM(CAST(CASE WHEN ${tourPackages.draftJson} IS NOT NULL THEN json_extract(${tourPackages.draftJson}, '$.seo.seoTitle') ELSE json_extract(${tourPackages.seoJson}, '$.seoTitle') END AS TEXT)), ''), '') = ''`,
    );
  }

  const whereClause = conditions.length ? and(...conditions) : undefined;

  const [countRows, joinedRows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)` })
      .from(tourPackages)
      .leftJoin(destinations, eq(tourPackages.destinationId, destinations.id))
      .where(whereClause),
    db
      .select({
        pkg: tourPackages,
        cover: mediaAssets,
      })
      .from(tourPackages)
      .leftJoin(destinations, eq(tourPackages.destinationId, destinations.id))
      .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
      .where(whereClause)
      .orderBy(desc(tourPackages.updatedAt), asc(tourPackages.slug))
      .limit(options.limit)
      .offset(options.offset),
  ]);

  const total = Number(countRows[0]?.total ?? 0);
  const rows = joinedRows.map((r) => r.pkg);
  const coverMap = new Map(
    joinedRows.map((r) => [
      r.pkg.id,
      r.cover && !r.cover.deletedAt
        ? { url: r.cover.url, alt: r.cover.alt || "" }
        : null,
    ]),
  );

  const ids = rows.map((r) => r.id);
  const links =
    ids.length > 0
      ? await db
        .select()
        .from(packageCategories)
        .where(inArray(packageCategories.packageId, ids))
      : [];

  return { rows, links, total, coverMap };
}

export async function findAdminPackageById(
  db: AppDatabase,
  id: string,
  includeDeleted = false,
) {
  const conditions: SQL[] = [eq(tourPackages.id, id)];
  if (!includeDeleted) conditions.push(isNull(tourPackages.deletedAt));
  const rows = await db
    .select({ pkg: tourPackages, cover: mediaAssets })
    .from(tourPackages)
    .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
    .where(and(...conditions))
    .limit(1);
  if (!rows[0]) return null;

  const links = await db
    .select({ categoryId: packageCategories.categoryId })
    .from(packageCategories)
    .where(eq(packageCategories.packageId, id));

  const cover = rows[0].cover;
  const coverMedia =
    cover && !cover.deletedAt
      ? { url: cover.url, alt: cover.alt || "" }
      : null;

  return { pkg: rows[0].pkg, categoryIds: links.map((l) => l.categoryId), coverMedia };
}

export async function findPackageBySlugAnyStatus(db: AppDatabase, slug: string) {
  const rows = await db
    .select({ id: tourPackages.id, deletedAt: tourPackages.deletedAt })
    .from(tourPackages)
    .where(eq(tourPackages.slug, slug))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertPackageAtomic(
  d1: D1Database,
  pkg: {
    id: string;
    destinationId: string;
    slug: string;
    title: string;
    classification: string;
    format: string;
    summary: string;
    description: string;
    days: number;
    nights: number;
    minTravellers: number;
    maxTravellers: number;
    minDepartureTravellers: number;
    travellerRulesJson: string;
    itineraryJson: string;
    inclusionsJson: string;
    exclusionsJson: string;
    galleryJson: string;
    additionalInfoJson: string;
    seoJson?: string;
    coverImageId: string | null;
    themeKey: string;
    isSample: number;
    isFeatured: number;
    status: string;
    publishedAt: number | null;
    now: number;
  },
  categoryIds: string[],
): Promise<typeof tourPackages.$inferSelect> {
  const insertPkgStmt = d1
    .prepare(
      `INSERT INTO tour_packages (
        id, destination_id, slug, title, classification, format, summary, description,
        days, nights, min_travellers, max_travellers, min_departure_travellers,
        traveller_rules_json, itinerary_json, inclusions_json, exclusions_json,
        gallery_json, additional_info_json, seo_json, cover_image_id, theme_key,
        is_sample, is_featured, status, published_at, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      RETURNING *`,
    )
    .bind(
      pkg.id,
      pkg.destinationId,
      pkg.slug,
      pkg.title,
      pkg.classification,
      pkg.format,
      pkg.summary,
      pkg.description,
      pkg.days,
      pkg.nights,
      pkg.minTravellers,
      pkg.maxTravellers,
      pkg.minDepartureTravellers,
      pkg.travellerRulesJson,
      pkg.itineraryJson,
      pkg.inclusionsJson,
      pkg.exclusionsJson,
      pkg.galleryJson,
      pkg.additionalInfoJson,
      pkg.seoJson ?? "{}",
      pkg.coverImageId,
      pkg.themeKey,
      pkg.isSample,
      pkg.isFeatured,
      pkg.status,
      pkg.publishedAt,
      pkg.now,
      pkg.now,
    );

  const catStatements = categoryIds.map((catId) =>
    d1
      .prepare(
        `INSERT INTO package_categories (package_id, category_id) VALUES (?, ?)`,
      )
      .bind(pkg.id, catId),
  );

  const results = await d1.batch([insertPkgStmt, ...catStatements]);
  const row = results[0]?.results?.[0] as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    throw new Error("Atomic package creation returned no record.");
  }

  return mapSnakePackageRow(row);
}

export async function updatePackageAtomic(
  d1: D1Database,
  params: {
    id: string;
    expectedVersion: number;
    destinationId: string;
    slug: string;
    title: string;
    classification: string;
    format: string;
    summary: string;
    description: string;
    days: number;
    nights: number;
    minTravellers: number;
    maxTravellers: number;
    minDepartureTravellers: number;
    travellerRulesJson: string;
    itineraryJson: string;
    inclusionsJson: string;
    exclusionsJson: string;
    galleryJson: string;
    additionalInfoJson: string;
    seoJson?: string;
    draftJson?: string | null;
    coverImageId: string | null;
    themeKey: string;
    isSample: number;
    isFeatured: number;
    status: string;
    publishedAt: number | null;
    now: number;
  },
  replaceCategoryIds: string[] | null,
): Promise<typeof tourPackages.$inferSelect | null> {
  const nextVersion = params.expectedVersion + 1;
  const updatePkgStmt = d1
    .prepare(
      `UPDATE tour_packages
       SET destination_id = ?, slug = ?, title = ?, classification = ?, format = ?,
           summary = ?, description = ?, days = ?, nights = ?, min_travellers = ?,
           max_travellers = ?, min_departure_travellers = ?, traveller_rules_json = ?,
           itinerary_json = ?, inclusions_json = ?, exclusions_json = ?,
           gallery_json = ?, additional_info_json = ?, seo_json = ?, draft_json = ?,
           cover_image_id = ?, theme_key = ?, is_sample = ?, is_featured = ?, status = ?,
           published_at = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ? AND deleted_at IS NULL
       RETURNING *`,
    )
    .bind(
      params.destinationId,
      params.slug,
      params.title,
      params.classification,
      params.format,
      params.summary,
      params.description,
      params.days,
      params.nights,
      params.minTravellers,
      params.maxTravellers,
      params.minDepartureTravellers,
      params.travellerRulesJson,
      params.itineraryJson,
      params.inclusionsJson,
      params.exclusionsJson,
      params.galleryJson,
      params.additionalInfoJson,
      params.seoJson ?? "{}",
      params.draftJson === undefined ? null : params.draftJson,
      params.coverImageId,
      params.themeKey,
      params.isSample,
      params.isFeatured,
      params.status,
      params.publishedAt,
      params.now,
      params.id,
      params.expectedVersion,
    );

  if (replaceCategoryIds === null) {
    const res = await d1.batch([updatePkgStmt]);
    const row = res[0]?.results?.[0] as Record<string, unknown> | undefined;
    return row ? mapSnakePackageRow(row) : null;
  }

  const deleteCatsStmt = d1
    .prepare(
      `DELETE FROM package_categories
       WHERE package_id = ?
         AND EXISTS (SELECT 1 FROM tour_packages WHERE id = ? AND version = ?)`,
    )
    .bind(params.id, params.id, nextVersion);

  const insertCatStmts = replaceCategoryIds.map((catId) =>
    d1
      .prepare(
        `INSERT INTO package_categories (package_id, category_id)
         SELECT ?, ?
         WHERE EXISTS (SELECT 1 FROM tour_packages WHERE id = ? AND version = ?)`,
      )
      .bind(params.id, catId, params.id, nextVersion),
  );

  const res = await d1.batch([updatePkgStmt, deleteCatsStmt, ...insertCatStmts]);
  const row = res[0]?.results?.[0] as Record<string, unknown> | undefined;
  return row ? mapSnakePackageRow(row) : null;
}

function mapSnakePackageRow(
  r: Record<string, unknown>,
): typeof tourPackages.$inferSelect {
  return {
    id: r.id as string,
    destinationId: r.destination_id as string,
    slug: r.slug as string,
    title: r.title as string,
    classification: r.classification as string,
    format: r.format as string,
    summary: r.summary as string,
    description: r.description as string,
    days: r.days as number,
    nights: r.nights as number,
    minTravellers: r.min_travellers as number,
    maxTravellers: r.max_travellers as number,
    minDepartureTravellers: r.min_departure_travellers as number,
    travellerRulesJson: r.traveller_rules_json as string,
    itineraryJson: r.itinerary_json as string,
    inclusionsJson: r.inclusions_json as string,
    exclusionsJson: r.exclusions_json as string,
    galleryJson: r.gallery_json as string,
    additionalInfoJson: r.additional_info_json as string,
    seoJson: (r.seo_json as string) ?? "{}",
    draftJson: (r.draft_json as string | null) ?? null,
    coverImageId: (r.cover_image_id as string | null) ?? null,
    themeKey: r.theme_key as string,
    isSample: r.is_sample as number,
    isFeatured: r.is_featured as number,
    status: r.status as string,
    publishedAt: (r.published_at as number | null) ?? null,
    version: r.version as number,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
    deletedAt: (r.deleted_at as number | null) ?? null,
  };
}

export async function listTourRevisions(db: AppDatabase, packageId: string) {
  return db
    .select()
    .from(tourRevisions)
    .where(eq(tourRevisions.packageId, packageId))
    .orderBy(desc(tourRevisions.revisionNumber));
}

export async function findTourRevisionById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(tourRevisions)
    .where(eq(tourRevisions.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertTourRevision(
  db: AppDatabase,
  params: {
    packageId: string;
    snapshotJson: string;
    summary: string;
    createdBy: string | null;
    now: number;
  },
) {
  const maxRow = await db
    .select({
      maxRev: sql<number>`COALESCE(MAX(${tourRevisions.revisionNumber}), 0)`,
    })
    .from(tourRevisions)
    .where(eq(tourRevisions.packageId, params.packageId));
  const nextNumber = Number(maxRow[0]?.maxRev ?? 0) + 1;
  const id = crypto.randomUUID();

  await db.insert(tourRevisions).values({
    id,
    packageId: params.packageId,
    revisionNumber: nextNumber,
    snapshotJson: params.snapshotJson,
    summary: params.summary,
    createdBy: params.createdBy,
    createdAt: params.now,
  });

  return { id, revisionNumber: nextNumber };
}

export async function savePublishedTourDraftSnapshot(
  db: AppDatabase,
  params: {
    id: string;
    expectedVersion: number;
    draftJson: string;
    now: number;
  },
): Promise<typeof tourPackages.$inferSelect | null> {
  const updated = await db
    .update(tourPackages)
    .set({
      draftJson: params.draftJson,
      version: params.expectedVersion + 1,
      updatedAt: params.now,
    })
    .where(
      and(
        eq(tourPackages.id, params.id),
        eq(tourPackages.version, params.expectedVersion),
        isNull(tourPackages.deletedAt),
      ),
    )
    .returning();
  return updated[0] ?? null;
}
