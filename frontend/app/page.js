import { preload } from "react-dom";
import TravelSite from "../features/home/travel-site";
import {
  getHomeDestinations,
  getTypes,
  getOffer,
} from "../features/tours/catalogue.server";
import OfferToast from "../features/promotions/offer-toast";
export const metadata = { alternates: { canonical: "/" } };
export default async function HomePage() {
  preload("/assets/alpine-lake.webp", { as: "image" });
  const [places, types, offer] = await Promise.all([
    getHomeDestinations(),
    getTypes(),
    getOffer(),
  ]);
  return (
    <>
      <TravelSite
        places={places}
        types={types}
        agencyNumber={process.env.WHATSAPP_NUMBER || ""}
      />
      <OfferToast offer={offer} />
    </>
  );
}
