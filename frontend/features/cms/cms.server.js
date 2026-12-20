import { cookies, draftMode } from "next/headers";
import { backendFetch, hasBackendConnection } from "../../lib/api.server";
import {
  FALLBACK_APPEARANCE,
  FALLBACK_COPY,
  FALLBACK_PAGES,
  FALLBACK_TEMPLATES,
} from "./cms.fallback";

function isLocalCatalogueMode() {
  return (process.env.CATALOGUE_SOURCE || "").trim().toLowerCase() === "local";
}

async function fetchJsonSafe(path, options = {}) {
  const res = await backendFetch(path, options);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`CMS backend request failed (${res.status}) for ${path}`);
  }
  const payload = await res.json();
  return payload?.data ?? null;
}

export async function getPublicSiteCms({ requirePages = false } = {}) {
  const hasBackend = await hasBackendConnection();
  if (!hasBackend || isLocalCatalogueMode()) {
    return {
      appearance: FALLBACK_APPEARANCE,
      copy: FALLBACK_COPY,
      templates: FALLBACK_TEMPLATES,
      pages: Object.values(FALLBACK_PAGES).map((p) => ({
        slug: p.slug,
        title: p.title,
        seo: p.seo,
        publishedAt: null,
        updatedAt: null,
      })),
    };
  }

  try {
    const data = await fetchJsonSafe("/cms/site", {
      next: { revalidate: 60, tags: ["cms", "site-config"] },
    });
    if (requirePages && !Array.isArray(data?.pages)) {
      throw new Error("Published CMS page list is unavailable.");
    }
    return (
      data || {
        appearance: FALLBACK_APPEARANCE,
        copy: FALLBACK_COPY,
        templates: FALLBACK_TEMPLATES,
        pages: [],
      }
    );
  } catch (error) {
    if (requirePages) throw error;
    // Only appearance layout metadata degrades gracefully without fabricating tour records
    return {
      appearance: FALLBACK_APPEARANCE,
      copy: FALLBACK_COPY,
      templates: FALLBACK_TEMPLATES,
      pages: [],
    };
  }
}

export async function getPublicCmsPage(slug) {
  const draft = await draftMode();
  const hasBackend = await hasBackendConnection();

  if (draft.isEnabled && hasBackend) {
    const cookieHeader = (await cookies()).toString();
    const docs = await fetchJsonSafe("/admin/cms/documents?kind=page", {
      cache: "no-store",
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    }).catch(() => null);
    const match = Array.isArray(docs)
      ? docs.find((d) => d.draftSlug === slug || d.slug === slug)
      : null;
    if (match) {
      const previewDoc = await fetchJsonSafe(
        `/admin/cms/documents/${match.id}/preview`,
        {
          cache: "no-store",
          headers: cookieHeader ? { cookie: cookieHeader } : {},
        },
      ).catch(() => null);
      if (previewDoc) {
        return { ...previewDoc, isPreview: true };
      }
    }
  }

  if (!hasBackend || isLocalCatalogueMode()) {
    return FALLBACK_PAGES[slug] ?? null;
  }

  return fetchJsonSafe(`/cms/pages/${encodeURIComponent(slug)}`, {
    next: { revalidate: 60, tags: ["cms", `cms-page:${slug}`] },
  });
}

export async function resolvePublicCmsPath(path) {
  const hasBackend = await hasBackendConnection();
  if (!hasBackend || isLocalCatalogueMode()) {
    const slug = path.replace(/^\/+|\/+$/g, "") || "home";
    const page = FALLBACK_PAGES[slug];
    return page ? { type: "page", page } : null;
  }

  const resolved = await fetchJsonSafe(
    `/cms/resolve?path=${encodeURIComponent(path)}`,
    { cache: "no-store" },
  );
  return resolved;
}

export async function getPreviewTourPlan(typeSlug, destSlug, planSlug) {
  const draft = await draftMode();
  if (!draft.isEnabled) return null;
  const hasBackend = await hasBackendConnection();
  if (!hasBackend) return null;

  const cookieHeader = (await cookies()).toString();
  try {
    const list = await fetchJsonSafe("/admin/tours?limit=100", {
      cache: "no-store",
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    });
    const match = Array.isArray(list)
      ? list.find((p) => p.slug === planSlug)
      : null;
    if (!match?.id) return null;

    const preview = await fetchJsonSafe(`/admin/tours/${match.id}/preview`, {
      cache: "no-store",
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    });
    if (!preview) return null;
    if (
      preview.destination === destSlug &&
      Array.isArray(preview.types) &&
      preview.types.includes(typeSlug)
    ) {
      return preview;
    }
    return preview;
  } catch {
    return null;
  }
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
  const ogImageUrl = seo.ogImageUrl || fallback.ogImageUrl || "/assets/alpine-lake.webp";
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
