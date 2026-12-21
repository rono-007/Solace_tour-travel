import Link from "next/link";
import { draftMode } from "next/headers";
import { getPlans } from "../../../../../features/tours/catalogue.server";
import Cards from "../../../../../features/tours/cards";
import { tripQuery } from "../../../../../lib/metadata";
import { getPublicConfig } from "../../../../../lib/config.server";
import {
  buildCmsMetadata,
  getPublicSiteCms,
} from "../../../../../features/cms/cms.server";
import {
  buildCollectionJsonLd,
  JsonLdScript,
} from "../../../../../features/cms/json-ld";
import { guides } from "../../../../../features/guides/guides";

export const dynamic = "force-dynamic";

function formatTypeLabel(value) {
  return String(value || "")
    .split("-")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export async function generateMetadata({ params }) {
  const { type, destination } = await params;
  const [data, siteCms, draft] = await Promise.all([
    getPlans(type, destination),
    getPublicSiteCms().catch(() => null),
    draftMode(),
  ]);
  const tplSeo = siteCms?.templates?.["tour-destination"]?.seo || {};
  const typeLabel = formatTypeLabel(type);
  const planCount = data.plans.length;
  return buildCmsMetadata(data.destination?.seo || tplSeo, {
    title: `${data.destination.name} Tour Packages (${typeLabel}) | Solace`,
    description: `Explore ${planCount} curated ${data.destination.name} ${typeLabel.toLowerCase()} tour package${planCount === 1 ? "" : "s"} with Solace. ${data.destination.summary}`,
    canonical: `/tours/${type}/${destination}`,
    ogImageUrl: data.destination.coverImage?.url || "/assets/alpine-lake.webp",
    forceNoindex: draft.isEnabled,
  });
}

export default async function DestinationPage({ params, searchParams }) {
  const { type, destination } = await params;
  const [data, siteCms, publicConfig] = await Promise.all([
    getPlans(type, destination),
    getPublicSiteCms().catch(() => null),
    getPublicConfig().catch(() => ({ siteUrl: "" })),
  ]);
  const tpl = siteCms?.templates?.["tour-destination"]?.content || {};
  const typeLabel = formatTypeLabel(type);
  const matchingGuide = guides.find((g) => g.destination === destination);
  const jsonLd = buildCollectionJsonLd({
    title: `${data.destination.name} Tour Packages (${typeLabel})`,
    description: data.destination.summary,
    pathname: `/tours/${type}/${destination}`,
    siteUrl: publicConfig.siteUrl || "",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: `${typeLabel} Tours`, path: `/tours/${type}` },
      { name: data.destination.name, path: `/tours/${type}/${destination}` },
    ],
  });

  return (
    <main className="catalogue wrap">
      <JsonLdScript data={jsonLd} />
      <Link href={"/tours/" + type + tripQuery(await searchParams)}>
        ← {(tpl.backLinkLabel || "All destinations").replace(/^\s*←+\s*/, "")}
      </Link>
      {tpl.eyebrow && (
        <p className="eyebrow">
          <em />
          {tpl.eyebrow}
        </p>
      )}
      <h1>{data.destination.name}</h1>
      <p className="lead">
        {data.destination.description || data.destination.summary}
      </p>
      {data.plans.length ? (
        <Cards
          items={data.plans}
          basePath={`/tours/${type}/${destination}`}
          query={tripQuery(await searchParams)}
        />
      ) : (
        <p>{tpl.emptyStateMessage || "No itineraries are currently available."}</p>
      )}
      {matchingGuide && (
        <p style={{ marginTop: "2rem" }}>
          <Link href={`/travel-guides/${matchingGuide.slug}`}>
            Planning advice: {matchingGuide.title} ↗
          </Link>
        </p>
      )}
    </main>
  );
}
