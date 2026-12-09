import Link from "next/link";
export default function NotFound() {
  return (
    <main className="catalogue wrap">
      <h1>Package unavailable</h1>
      <p>
        This page may have moved or the itinerary may no longer be available.
      </p>
      <Link className="btn" href="/">
        Explore destinations
      </Link>
    </main>
  );
}
