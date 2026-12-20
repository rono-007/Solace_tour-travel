import Cards from "../../../features/tours/cards";
import { guides } from "../../../features/guides/guides";
import { pageMetadata } from "../../../lib/metadata";

export const metadata = pageMetadata(
  "Travel guides for Sikkim and Bali",
  "Find seasonal advice for Sikkim and a five-day route through Bali, with links to Solace tour itineraries.",
  "/travel-guides",
);

export default function TravelGuidesPage() {
  return (
    <main className="catalogue wrap">
      <h1>Travel guides</h1>
      <p className="lead">Choose when to go, how long to stay and where to spend each night.</p>
      <Cards items={guides} basePath="/travel-guides" />
    </main>
  );
}
