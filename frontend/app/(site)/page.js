import { preload } from "react-dom";
import { draftMode } from "next/headers";
import TravelSite from "../../features/home/travel-site";
import {
  getHomeDestinations,
  getTypes,
  getOffer,
} from "../../features/tours/catalogue.server";
import OfferToast from "../../features/promotions/offer-toast";
import { getPublicConfig } from "../../lib/config.server";
import {
  buildCmsMetadata,
  getPublicCmsPage,
  getPublicSiteCms,
} from "../../features/cms/cms.server";
import { buildPageJsonLd, JsonLdScript } from "../../features/cms/json-ld";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const [cmsPage, siteCms, draft] = await Promise.all([
    getPublicCmsPage("home").catch(() => null),
    getPublicSiteCms().catch(() => null),
    draftMode(),
  ]);
  const appearanceSeo = siteCms?.appearance?.seo || {};
  return buildCmsMetadata(cmsPage?.seo || appearanceSeo, {
    title: "Solace Tours and Travels | Find Your Peace",
    description: "Explore tours and plan flight and hotel enquiries with Solace.",
    canonical: "/",
    ogImageUrl: "/assets/alpine-lake.webp",
    forceNoindex: draft.isEnabled,
  });
}

export default async function HomePage() {
  preload("/assets/alpine-lake.webp", { as: "image" });
  const [places, types, offer, publicConfig, cmsPage, siteCms] =
    await Promise.all([
      getHomeDestinations(),
      getTypes(),
      getOffer(),
      getPublicConfig(),
      getPublicCmsPage("home").catch(() => null),
      getPublicSiteCms().catch(() => null),
    ]);

  const jsonLd = buildPageJsonLd({
    seo: cmsPage?.seo,
    sections: cmsPage?.content?.sections || [],
    siteUrl: publicConfig.siteUrl || "",
    pathname: "/",
  });

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <TravelSite
        places={places}
        types={types}
        agencyNumber={publicConfig.whatsappNumber || ""}
        cmsPage={cmsPage}
        copy={siteCms?.copy?.content || null}
      />
      <OfferToast offer={offer} />
    </>
  );
}
