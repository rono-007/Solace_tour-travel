import { and, asc, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  destinations,
  mediaAssets,
  packageCategories,
  tourCategories,
  tourPackages,
} from "../../database/schema";
import { readSyncVersions } from "../../services/cache/sync-state";
import { parseJsonSafe } from "../../utils/slug";
import { mapPublicPromotion } from "../promotions/mapper";
import { findActivePublicPromotion } from "../promotions/repository";
import { formatCoverImage } from "../tours/mapper";

function formatPublicSeoAllowlist(seoJson: string | null | undefined) {
  const parsed = parseJsonSafe<Record<string, unknown>>(seoJson ?? "{}", {});
  return {
    ...(typeof parsed.seoTitle === "string" && parsed.seoTitle
      ? { seoTitle: parsed.seoTitle }
      : {}),
    ...(typeof parsed.metaDescription === "string" && parsed.metaDescription
      ? { metaDescription: parsed.metaDescription }
      : {}),
    ...(typeof parsed.canonicalUrl === "string" && parsed.canonicalUrl
      ? { canonicalUrl: parsed.canonicalUrl }
      : {}),
    ...(typeof parsed.ogTitle === "string" && parsed.ogTitle
      ? { ogTitle: parsed.ogTitle }
      : {}),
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

export async function queryBootstrapSnapshot(db: AppDatabase, now: number) {
  const [versions, categoryRows, destRows, packageRows, linkRows, promoHit] =
    await Promise.all([
      readSyncVersions(db),
      db
        .select({
          id: tourCategories.id,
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
        .orderBy(asc(tourCategories.sortOrder), asc(tourCategories.slug)),
      db
        .select({
          dest: destinations,
          cover: mediaAssets,
        })
        .from(destinations)
        .leftJoin(mediaAssets, eq(destinations.coverImageId, mediaAssets.id))
        .where(
          and(
            eq(destinations.status, "published"),
            isNull(destinations.deletedAt),
          ),
        )
        .orderBy(asc(destinations.slug)),
      db
        .select({
          pkg: tourPackages,
          cover: mediaAssets,
        })
        .from(tourPackages)
        .leftJoin(mediaAssets, eq(tourPackages.coverImageId, mediaAssets.id))
        .where(
          and(
            eq(tourPackages.status, "published"),
            isNull(tourPackages.deletedAt),
          ),
        )
        .orderBy(asc(tourPackages.days), asc(tourPackages.slug)),
      db
        .select({
          packageId: packageCategories.packageId,
          categoryId: packageCategories.categoryId,
        })
        .from(packageCategories),
      findActivePublicPromotion(db, "homepage", now),
    ]);

  const categoryById = new Map(categoryRows.map((c, idx) => [c.id, { ...c, idx }]));
  const destById = new Map(destRows.map((d) => [d.dest.id, d]));

  const pkgCategorySlugs = new Map<string, { slug: string; idx: number }[]>();
  for (const link of linkRows) {
    const cat = categoryById.get(link.categoryId);
    if (!cat) continue;
    const list = pkgCategorySlugs.get(link.packageId) || [];
    list.push({ slug: cat.slug, idx: cat.idx });
    pkgCategorySlugs.set(link.packageId, list);
  }

  const tours = [];
  const destStats = new Map<
    string,
    {
      count: number;
      durations: Set<number>;
      types: Map<string, number>;
    }
  >();

  for (const { pkg, cover } of packageRows) {
    const destEntry = destById.get(pkg.destinationId);
    if (!destEntry) continue;

    const rawCats = pkgCategorySlugs.get(pkg.id) || [];
    if (rawCats.length === 0) continue;

    rawCats.sort((a, b) => a.idx - b.idx);
    const types = rawCats.map((c) => c.slug);
    const primaryType = types[0]!;
    const canonicalPath = `/tours/${primaryType}/${destEntry.dest.slug}/${pkg.slug}`;

    tours.push({
      slug: pkg.slug,
      title: pkg.title,
      destination: destEntry.dest.slug,
      destinationName: destEntry.dest.name,
      classification: pkg.classification,
      format: pkg.format,
      days: pkg.days,
      nights: pkg.nights,
      minTravellers: pkg.minTravellers,
      maxTravellers: pkg.maxTravellers,
      minDepartureTravellers: pkg.minDepartureTravellers,
      summary: pkg.summary,
      sample: pkg.isSample === 1,
      featured: pkg.isFeatured === 1,
      themeKey: pkg.themeKey,
      types,
      canonicalPath,
      coverImage:
        formatCoverImage(cover, true) ??
        formatCoverImage(destEntry.cover, true),
      seo: formatPublicSeoAllowlist(pkg.seoJson),
      version: pkg.version,
      publishedAt: pkg.publishedAt,
      updatedAt: pkg.updatedAt,
    });

    const stat = destStats.get(destEntry.dest.id) || {
      count: 0,
      durations: new Set<number>(),
      types: new Map<string, number>(),
    };
    stat.count += 1;
    if (Number.isInteger(pkg.days)) stat.durations.add(pkg.days);
    for (const c of rawCats) {
      if (!stat.types.has(c.slug)) stat.types.set(c.slug, c.idx);
    }
    destStats.set(destEntry.dest.id, stat);
  }

  const destList = [];
  for (const { dest, cover } of destRows) {
    const stat = destStats.get(dest.id);
    if (!stat || stat.count === 0) continue;
    const orderedTypes = [...stat.types.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([slug]) => slug);
    const primaryType = orderedTypes[0]!;
    destList.push({
      slug: dest.slug,
      name: dest.name,
      country: dest.country,
      region: dest.region,
      classification: dest.classification,
      summary: dest.summary,
      description: dest.description,
      coverImage: formatCoverImage(cover, true),
      seo: formatPublicSeoAllowlist(dest.seoJson),
      updatedAt: dest.updatedAt,
      type: primaryType,
      types: orderedTypes,
      planCount: stat.count,
      durations: [...stat.durations].sort((a, b) => a - b),
      _order: stat.types.get(primaryType) ?? 999,
    });
  }

  destList.sort(
    (a, b) => a._order - b._order || a.slug.localeCompare(b.slug),
  );

  const mappedDestinations = destList.map(({ _order: _, ...rest }) => rest);
  const categories = categoryRows.map((row) => ({
    slug: row.slug,
    label: row.label,
    caption: row.caption,
    icon: row.icon,
    seo: formatPublicSeoAllowlist(row.seoJson),
    updatedAt: row.updatedAt,
  }));

  const offer = promoHit ? mapPublicPromotion(promoHit) : null;

  return {
    versions,
    categories,
    destinations: mappedDestinations,
    tours,
    offer,
  };
}
