import Link from "next/link";
import Cards from "../../../features/tours/cards";
import { getDestinations, getTypes } from "../../../features/tours/catalogue.server";
import { pageMetadata, tripQuery } from "../../../lib/metadata";
import styles from "./hub.module.css";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata(
  "Tour packages by destination and travel style",
  "Browse Solace tour packages by travel style and destination, then compare day-by-day itineraries.",
  "/tours",
);

export default async function TourHub({ searchParams }) {
  const types = await getTypes();
  const groups = await Promise.all(types.map(async (type) => ({
    type,
    destinations: await getDestinations(type.slug),
  })));
  const query = tripQuery(await searchParams);

  return (
    <main className="catalogue wrap">
      <h1>Tour packages</h1>
      <p className="lead">Choose a travel style, then explore destinations and day-by-day itineraries.</p>
      {groups.map(({ type, destinations }) => (
        <section key={type.slug} className={styles.group}>
          <h2><Link href={`/tours/${type.slug}${query}`}>{type.label} ↗</Link></h2>
          {destinations.length > 0
            ? <Cards items={destinations} basePath={`/tours/${type.slug}`} query={query} />
            : <p>Destinations for this category will appear here when published.</p>}
        </section>
      ))}
      {!groups.length && <p>New tour packages will appear here when published.</p>}
      <Link className={styles.guides} href="/travel-guides">Read our destination guides ↗</Link>
    </main>
  );
}
