import Link from "next/link";
import { getPlans } from "../../../../features/tours/catalogue.server";
import Cards from "../../../../features/tours/cards";
import { pageMetadata, tripQuery } from "../../../../lib/metadata";
export async function generateMetadata({ params }) {
  const { type, destination } = await params;
  const data = await getPlans(type, destination);
  return pageMetadata(
    data.destination.name,
    data.destination.summary,
    `/tours/${type}/${destination}`,
  );
}
export default async function DestinationPage({ params, searchParams }) {
  const { type, destination } = await params;
  const data = await getPlans(type, destination);
  return (
    <main className="catalogue wrap">
      <Link href={"/tours/" + type + tripQuery(await searchParams)}>← All destinations</Link>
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
        <p>No itineraries are currently available.</p>
      )}
    </main>
  );
}
