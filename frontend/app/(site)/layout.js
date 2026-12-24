import "./globals.css";
import { draftMode } from "next/headers";
import SiteHeader from "../../components/site-header";
import SiteFooter from "../../components/site-footer";
import ChatWidget from "../../components/chat-widget";
import CatalogueSyncProvider from "../../features/catalogue/catalogue-sync-provider";
import OfferDealBar from "../../features/promotions/offer-deal-bar";
import OfferToast from "../../features/promotions/offer-toast";
import { getOffer, getTypes } from "../../features/tours/catalogue.server";
import { getPublicConfig } from "../../lib/config.server";
import { getPublicSiteCms } from "../../features/cms/cms.server";

export async function generateMetadata() {
  const { siteUrl } = await getPublicConfig();
  return { metadataBase: new URL(siteUrl || "https://solacetour.in") };
}

export default async function SiteLayout({ children }) {
  let types = [];
  let number = "";
  let siteCms = null;
  let offer = null;

  try {
    const [loadedTypes, config, cmsBundle, activeOffer] = await Promise.all([
      getTypes(),
      getPublicConfig(),
      getPublicSiteCms(),
      getOffer(),
    ]);
    types = loadedTypes;
    number = config.whatsappNumber || "";
    siteCms = cmsBundle;
    offer = activeOffer;
  } catch {
    /* Graceful layout fallback if optional metadata fetch fails cleanly */
  }

  const draft = await draftMode();
  const isDraft = draft.isEnabled;
  const appearance = siteCms?.appearance?.content || null;

  return (
    <>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      {isDraft && (
        <div className="cms-preview-bar" role="region" aria-label="Draft preview notice">
          <span>Draft Preview Mode — Showing unpublished revisions</span>
          <a href="/api/admin/preview?exit=1">Exit preview</a>
        </div>
      )}
      <SiteHeader types={types} number={number} appearance={appearance} />
      <CatalogueSyncProvider initialOffer={offer}>
        <OfferDealBar offer={offer} />
        <div id="content" tabIndex={-1}>
          {children}
        </div>
        <SiteFooter
          types={types}
          number={number}
          year={new Date().getUTCFullYear()}
          appearance={appearance}
        />
        <OfferToast offer={offer} />
        <ChatWidget number={number} />
      </CatalogueSyncProvider>
    </>
  );
}
