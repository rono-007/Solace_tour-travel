import Link from "next/link";
import { draftMode } from "next/headers";
import { getPlans } from "../../../../../features/tours/catalogue.server";
import Cards from "../../../../../features/tours/cards";
import { tripQuery } from "../../../../../lib/metadata";
import {
  buildCmsMetadata,
  getPublicSiteCms,
} from "../../../../../features/cms/cms.server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { type, destination } = await params;
  const [data, siteCms, draft] = await Promise.all([
    getPlans(type, destination),
    getPublicSiteCms().catch(() => null),
    draftMode(),
  ]);
  const tplSeo = siteCms?.templates?.["tour-destination"]?.seo || {};
  return buildCmsMetadata(data.destination?.seo || tplSeo, {
    title: `${data.destination.name} | Solace`,
    description: data.destination.summary,
    canonical: `/tours/${type}/${destination}`,
    ogImageUrl: data.destination.coverImage?.url || "/assets/alpine-lake.webp",
    forceNoindex: draft.isEnabled,
  });
}

export default async function DestinationPage({ params, searchParams }) {
  const { type, destination } = await params;
  const [data, siteCms] = await Promise.all([
    getPlans(type, destination),
    getPublicSiteCms().catch(() => null),
  ]);
  const tpl = siteCms?.templates?.["tour-destination"]?.content || {};

  return (
    <main className="catalogue wrap">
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
    </main>
  );
}
