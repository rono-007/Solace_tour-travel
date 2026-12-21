export const DEFAULT_SITE_ORIGIN = "https://solacetour.in";

export function normalizeSiteOrigin(siteUrl) {
  const raw = typeof siteUrl === "string" ? siteUrl.trim() : "";
  if (!raw) return DEFAULT_SITE_ORIGIN;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    /* ignore malformed siteUrl and fall back cleanly */
  }
  return DEFAULT_SITE_ORIGIN;
}

export function formatSlugLabel(value) {
  return String(value || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function resolveCanonicalDetails(
  canonicalInput,
  fallbackPath = "/",
  siteUrl = DEFAULT_SITE_ORIGIN,
) {
  const origin = normalizeSiteOrigin(siteUrl);
  const cleanFallback = fallbackPath
    ? fallbackPath.startsWith("/")
      ? fallbackPath
      : `/${fallbackPath}`
    : "/";
  const raw = typeof canonicalInput === "string" ? canonicalInput.trim() : "";

  if (!raw) {
    return {
      isCustom: false,
      isAbsolute: false,
      rawInput: "",
      pathOrUrl: cleanFallback,
      resolvedUrl: `${origin}${cleanFallback}`,
    };
  }

  if (/^https?:\/\//i.test(raw)) {
    return {
      isCustom: true,
      isAbsolute: true,
      rawInput: raw,
      pathOrUrl: raw,
      resolvedUrl: raw,
    };
  }

  if (raw.startsWith("/") && !raw.startsWith("//")) {
    return {
      isCustom: true,
      isAbsolute: false,
      rawInput: raw,
      pathOrUrl: raw,
      resolvedUrl: `${origin}${raw}`,
    };
  }

  return {
    isCustom: true,
    isAbsolute: false,
    rawInput: raw,
    pathOrUrl: raw,
    resolvedUrl: raw,
  };
}

export function resolveOgImageDetails(
  ogImageUrlInput,
  fallbackImageUrl = "/assets/alpine-lake.webp",
  siteUrl = DEFAULT_SITE_ORIGIN,
) {
  const origin = normalizeSiteOrigin(siteUrl);
  const raw = typeof ogImageUrlInput === "string" ? ogImageUrlInput.trim() : "";
  const fallback =
    (typeof fallbackImageUrl === "string" ? fallbackImageUrl.trim() : "") ||
    "/assets/alpine-lake.webp";
  const effective = raw || fallback;

  const isAbsolute = /^https?:\/\//i.test(effective);
  const resolvedUrl = isAbsolute
    ? effective
    : `${origin}${effective.startsWith("/") ? "" : "/"}${effective}`;

  return {
    isCustom: Boolean(raw),
    rawInput: raw,
    effectiveUrl: effective,
    previewSrc: effective,
    resolvedUrl,
  };
}

export function buildPublicPageFallback(doc) {
  const source = doc?.draft || doc?.published || {};
  const slug = doc?.draftSlug || doc?.slug || "home";
  const pageTitle = doc?.draftTitle || doc?.title || "Solace Tours and Travels";
  const sections = Array.isArray(source?.content?.sections)
    ? source.content.sections
    : [];
  const heroSec =
    sections.find((s) => s.type === "hero" && !s.hidden) ||
    sections.find((s) => s.type === "hero");

  const heroImageUrl = heroSec?.props?.backgroundImage?.url || "";
  const visibleH1 =
    heroSec?.props?.heading ||
    (slug === "flights"
      ? "Flights for Your Next Journey"
      : slug === "hotels"
        ? "Stays & Boutique Retreats"
        : pageTitle);

  if (slug === "home") {
    return {
      title: "Solace Tours and Travels | Find Your Peace",
      description: "Explore tours and plan flight and hotel enquiries with Solace.",
      canonical: "/",
      path: "/",
      ogImageUrl: "/assets/alpine-lake.webp",
      visibleH1,
    };
  }

  if (slug === "flights") {
    return {
      title: "Flight enquiries | Solace",
      description:
        "Share your route, dates and cabin preferences for tailored flight options with Solace.",
      canonical: "/flights",
      path: "/flights",
      ogImageUrl: "/assets/flight.webp",
      visibleH1,
    };
  }

  if (slug === "hotels") {
    return {
      title: "Handpicked stays & hotels | Solace",
      description:
        "Discover lagoon villas, hillside sanctuaries, mountain lodges, and heritage palaces curated by Solace.",
      canonical: "/hotels",
      path: "/hotels",
      ogImageUrl: "/assets/stay.webp",
      visibleH1,
    };
  }

  const canonical = `/${slug}`;
  return {
    title: pageTitle,
    description:
      "Thoughtfully paced journeys, stays, and flights tailored by Solace Tours and Travels.",
    canonical,
    path: canonical,
    ogImageUrl: heroImageUrl || "/assets/alpine-lake.webp",
    visibleH1,
  };
}

export function buildPublicTourFallback(
  tour,
  { destinations = [], categories = [] } = {},
) {
  const source = tour?.draft ? { ...tour, ...tour.draft } : tour || {};
  const dest = destinations.find((d) => d.id === source.destinationId) || null;
  const catIds = Array.isArray(source.categoryIds) ? source.categoryIds : [];
  const catIdSet = new Set(catIds);
  const matchedCats = categories
    .filter((c) => catIdSet.has(c.id))
    .sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        String(a.slug || "").localeCompare(String(b.slug || "")),
    );

  const primaryType =
    matchedCats[0]?.slug ||
    (source.classification === "domestic" ? "domestic" : "international");
  const destinationSlug = dest?.slug || source.destination || "";
  const destinationName =
    dest?.name || source.destinationName || formatSlugLabel(destinationSlug);
  const styleLabel = source.format === "shared" ? "group" : "private";
  const days = source.days ?? 1;
  const nights = source.nights ?? 0;
  const tourTitle = source.title || "Tour Package";
  const summary = source.summary || "";

  const slug = source.slug || "";
  const canonical =
    primaryType && destinationSlug && slug
      ? `/tours/${primaryType}/${destinationSlug}/${slug}`
      : slug
        ? `/tours/.../${slug}`
        : "/tours";

  const ogImageUrl =
    source.coverImage?.url ||
    tour?.coverImage?.url ||
    (source.coverImageId ? `/api/v1/media/${source.coverImageId}` : "") ||
    dest?.coverImage?.url ||
    (dest?.coverImageId ? `/api/v1/media/${dest.coverImageId}` : "") ||
    "/assets/alpine-lake.webp";

  const description = `${days}-day / ${nights}-night ${styleLabel} ${destinationName || "Solace"} itinerary: ${summary} Customise dates, stays, and pace with Solace.`;

  return {
    title: `${tourTitle} (${days} Days) | Solace`,
    description,
    canonical,
    path: canonical,
    ogImageUrl,
    visibleH1: tourTitle,
    primaryType,
    destinationSlug,
    destinationName,
  };
}

export function buildCmsMetadata(seo = {}, fallback = {}) {
  const title = seo.seoTitle || fallback.title || "Solace Tours and Travels";
  const description =
    seo.metaDescription ||
    fallback.description ||
    "Thoughtfully paced journeys, stays, and flights tailored by Solace Tours and Travels.";
  const canonical = seo.canonicalUrl || fallback.canonical || undefined;
  const ogTitle = seo.ogTitle || title;
  const ogDescription = seo.ogDescription || description;
  const ogImageUrl =
    seo.ogImageUrl || fallback.ogImageUrl || "/assets/alpine-lake.webp";
  const noindex = Boolean(seo.noindex || fallback.forceNoindex);
  const nofollow = Boolean(seo.nofollow || fallback.forceNoindex);

  return {
    title,
    description,
    ...(canonical ? { alternates: { canonical } } : {}),
    robots: {
      index: !noindex,
      follow: !nofollow,
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      ...(ogImageUrl ? { images: [{ url: ogImageUrl }] } : {}),
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      ...(ogImageUrl ? { images: [ogImageUrl] } : {}),
    },
  };
}

export function resolveEffectiveMetadata({
  seo = {},
  fallback = {},
  siteUrl = DEFAULT_SITE_ORIGIN,
  isDraft = false,
  status = "published",
} = {}) {
  const origin = normalizeSiteOrigin(siteUrl);
  const metadata = buildCmsMetadata(seo, fallback);
  const canonicalDetails = resolveCanonicalDetails(
    seo?.canonicalUrl,
    fallback?.canonical || fallback?.path || "/",
    origin,
  );
  const ogImageDetails = resolveOgImageDetails(
    seo?.ogImageUrl,
    fallback?.ogImageUrl || "/assets/alpine-lake.webp",
    origin,
  );

  const noindex = Boolean(seo?.noindex);
  const nofollow = Boolean(seo?.nofollow);
  const includeInSitemap = seo?.includeInSitemap !== false;
  const inSitemap = status === "published" && !noindex && includeInSitemap;

  return {
    origin,
    metadata,
    title: metadata.title,
    titleInherited: !seo?.seoTitle,
    description: metadata.description,
    descriptionInherited: !seo?.metaDescription,
    canonicalPathOrUrl: canonicalDetails.pathOrUrl,
    canonicalResolvedUrl: canonicalDetails.resolvedUrl,
    canonicalInherited: !canonicalDetails.isCustom,
    canonicalIsAbsolute: canonicalDetails.isAbsolute,
    ogTitle: metadata.openGraph.title,
    ogTitleInherited: !seo?.ogTitle,
    ogTitleFallbackSource: seo?.seoTitle ? "SEO Title" : "Page/Tour Title",
    ogDescription: metadata.openGraph.description,
    ogDescriptionInherited: !seo?.ogDescription,
    ogDescriptionFallbackSource: seo?.metaDescription
      ? "Meta Description"
      : "Generated Description",
    ogImageUrl: ogImageDetails.effectiveUrl,
    ogImagePreviewSrc: ogImageDetails.previewSrc,
    ogImageResolvedUrl: ogImageDetails.resolvedUrl,
    ogImageInherited: !ogImageDetails.isCustom,
    noindex,
    nofollow,
    includeInSitemap,
    inSitemap,
    sitemapNote: noindex
      ? "Excluded from sitemap.xml because Search visibility is set to Hide from search (noindex)."
      : includeInSitemap === false
        ? "Excluded from sitemap.xml manually."
        : status !== "published"
          ? "Excluded from sitemap.xml until published live."
          : "Included in /sitemap.xml when published.",
    isDraftPreview: Boolean(isDraft),
    visibleH1: fallback?.visibleH1 || "",
    h1Override: seo?.h1 || "",
  };
}
