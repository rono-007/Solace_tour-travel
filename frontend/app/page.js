import { preload } from "react-dom";
import TravelSite from "../features/home/travel-site";
import {
  getHomeDestinations,
  getTypes,
  getOffer,
} from "../features/tours/catalogue.server";
import OfferToast from "../features/promotions/offer-toast";
import { getPublicConfig } from "../lib/config.server";
export const metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";
export default async function HomePage() {
  preload("/assets/alpine-lake.webp", { as: "image" });
  const [places, types, offer, publicConfig] = await Promise.all([
    getHomeDestinations(),
    getTypes(),
    getOffer(),
    getPublicConfig(),
  ]);
  return (
    <>
      <TravelSite
        places={places}
        types={types}
        agencyNumber={publicConfig.whatsappNumber || ""}
      />
      <OfferToast offer={offer} />
    </>
  );
}
