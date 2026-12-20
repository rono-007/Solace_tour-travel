import { draftMode } from "next/headers";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import {
  getHomeDestinations,
  getTypes,
} from "../../../features/tours/catalogue.server";
import { getPublicConfig } from "../../../lib/config.server";
import {
  buildCmsMetadata,
  getPublicCmsPage,
  getPublicSiteCms,
  resolvePublicCmsPath,
} from "../../../features/cms/cms.server";
import { buildPageJsonLd, JsonLdScript } from "../../../features/cms/json-ld";
import SectionRenderer from "../../../features/cms/section-renderer";

export const dynamic = "force-dynamic";

const RESERVED_PREFIXES = new Set(["admin", "api", "tours", "flights", "hotels", "_next"]);

export async function generateMetadata({ params }) {
  const { slug: parts = [] } = await params;
  const slug = Array.isArray(parts) ? parts.join("/") : String(parts || "");
  if (!slug || RESERVED_PREFIXES.has(parts[0])) {
    return {};
  }

  const [page, draft] = await Promise.all([
    getPublicCmsPage(slug).catch(() => null),
    draftMode(),
  ]);
  if (!page) return {};

  return buildCmsMetadata(page.seo, {
    title: page.title || "Solace Tours and Travels",
    canonical: `/${slug}`,
    forceNoindex: draft.isEnabled,
  });
}

export default async function CustomCmsPage({ params }) {
  const { slug: parts = [] } = await params;
  if (!Array.isArray(parts) || parts.length === 0 || RESERVED_PREFIXES.has(parts[0])) {
    notFound();
  }

  const slug = parts.join("/");
  const path = `/${slug}`;
  const draft = await draftMode();

  if (draft.isEnabled) {
    const previewPage = await getPublicCmsPage(slug).catch(() => null);
    if (previewPage) {
      const [places, types, publicConfig, siteCms] = await Promise.all([
        getHomeDestinations().catch(() => []),
        getTypes().catch(() => []),
        getPublicConfig(),
        getPublicSiteCms().catch(() => null),
      ]);
      return (
        <main>
          <JsonLdScript
            data={buildPageJsonLd({
              seo: previewPage.seo,
              sections: previewPage.content?.sections || [],
              siteUrl: publicConfig.siteUrl || "",
              pathname: path,
            })}
          />
          <SectionRenderer
            sections={previewPage.content?.sections || []}
            places={places}
            types={types}
            agencyNumber={publicConfig.whatsappNumber || ""}
            copy={siteCms?.copy?.content || null}
          />
        </main>
      );
    }
  }

  const resolved = await resolvePublicCmsPath(path).catch(() => null);
  if (resolved?.type === "redirect" && resolved.toPath) {
    if (resolved.statusCode === 301) {
      permanentRedirect(resolved.toPath);
    }
    redirect(resolved.toPath);
  }

  const page =
    resolved?.type === "page" && resolved.page
      ? resolved.page
      : await getPublicCmsPage(slug).catch(() => null);

  if (!page) {
    notFound();
  }

  const [places, types, publicConfig, siteCms] = await Promise.all([
    getHomeDestinations().catch(() => []),
    getTypes().catch(() => []),
    getPublicConfig(),
    getPublicSiteCms().catch(() => null),
  ]);

  const jsonLd = buildPageJsonLd({
    seo: page.seo,
    sections: page.content?.sections || [],
    siteUrl: publicConfig.siteUrl || "",
    pathname: path,
  });

  return (
    <main>
      <JsonLdScript data={jsonLd} />
      <SectionRenderer
        sections={page.content?.sections || []}
        places={places}
        types={types}
        agencyNumber={publicConfig.whatsappNumber || ""}
        copy={siteCms?.copy?.content || null}
      />
    </main>
  );
}
