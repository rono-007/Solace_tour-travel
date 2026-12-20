import Link from "next/link";
import { draftMode } from "next/headers";
import {
  getType,
  getDestinations,
} from "../../../../features/tours/catalogue.server";
import Cards from "../../../../features/tours/cards";
import { tripQuery } from "../../../../lib/metadata";
import {
  buildCmsMetadata,
  getPublicSiteCms,
} from "../../../../features/cms/cms.server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { type } = await params;
  const [record, siteCms, draft] = await Promise.all([
    getType(type),
    getPublicSiteCms().catch(() => null),
    draftMode(),
  ]);
  const tplSeo = siteCms?.templates?.["tour-category"]?.seo || {};
  return buildCmsMetadata(record.seo || tplSeo, {
    title: `${record.label} | Solace`,
    description:
      record.caption || "Explore destinations and suggested itineraries with Solace.",
    canonical: `/tours/${type}`,
    forceNoindex: draft.isEnabled,
  });
}

export default async function TypePage({ params, searchParams }) {
  const { type } = await params;
  const [record, destinations, siteCms] = await Promise.all([
    getType(type),
    getDestinations(type),
    getPublicSiteCms().catch(() => null),
  ]);
  const tpl = siteCms?.templates?.["tour-category"]?.content || {};

  return (
    <main className="catalogue wrap">
      <Link href="/">← {(tpl.backLinkLabel || "Home").replace(/^\s*←+\s*/, "")}</Link>
      {tpl.eyebrow && (
        <p className="eyebrow">
          <em />
          {tpl.eyebrow}
        </p>
      )}
      <h1>{record.label}</h1>
      <p className="lead">
        {tpl.leadPrefix ? `${tpl.leadPrefix} ${record.label}` : "Choose a destination and find an itinerary to discuss with Solace."}
      </p>
      {destinations.length ? (
        <Cards
          items={destinations}
          basePath={"/tours/" + type}
          query={tripQuery(await searchParams)}
        />
      ) : (
        <p>
          {tpl.emptyStateMessage ||
            "No destinations are currently available in this category."}
        </p>
      )}
    </main>
  );
}
