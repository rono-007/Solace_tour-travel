import Link from "next/link";
import {
  getType,
  getDestinations,
} from "../../../features/tours/catalogue.server";
import Cards from "../../../features/tours/cards";
import { pageMetadata, tripQuery } from "../../../lib/metadata";
export async function generateMetadata({ params }) {
  const { type } = await params;
  const record = await getType(type);
  return pageMetadata(
    record.label,
    "Explore destinations and suggested itineraries with Solace.",
    "/tours/" + type,
  );
}
export default async function TypePage({ params, searchParams }) {
  const { type } = await params;
  const record = await getType(type);
  const destinations = await getDestinations(type);
  return (
    <main className="catalogue wrap">
      <Link href="/">← Home</Link>
      <h1>{record.label}</h1>
      <p className="lead">
        Choose a destination and find an itinerary to discuss with Solace.
      </p>
      {destinations.length ? (
        <Cards
          items={destinations}
          basePath={"/tours/" + type}
          query={tripQuery(await searchParams)}
        />
      ) : (
        <p>No destinations are currently available in this category.</p>
      )}
    </main>
  );
}
