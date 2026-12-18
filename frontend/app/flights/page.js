import Link from "next/link";
import Media from "../../components/media";
import { getPublicConfig } from "../../lib/config.server";
import FlightDesk from "./flight-desk";
import styles from "./flights.module.css";

export const metadata = {
  title: "Flight enquiries | Solace",
  description:
    "Share your route, dates and cabin preferences for tailored flight options with Solace.",
  alternates: { canonical: "/flights" },
};
export const dynamic = "force-dynamic";

export default async function FlightsPage() {
  const { whatsappNumber, turnstileSiteKey } = await getPublicConfig();
  return (
    <main className={styles.flights}>
      <section className={styles.hero} aria-label="Flight enquiries overview">
        <Media
          image={{
            url: "/assets/flight.webp",
            alt: "Wing view above golden sunset clouds from an aircraft window",
          }}
          sizes="100vw"
        />
        <div className={styles.heroScrim} aria-hidden="true" />

        <div className={styles.heroInner}>
          <Link href="/" className={styles.backLink}>
            ← Back to home
          </Link>

          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span className={styles.eyebrowRule} aria-hidden="true" />
              Solace Air Concierge
            </p>
            <h1 className={styles.heroTitle}>Flights for Your Next Journey</h1>
            <p className={styles.heroLead}>
              Share your route, dates and cabin preference. We handle layover
              pacing, baggage clarity and seamless arrival timing.
            </p>
          </div>

          <p className={styles.heroHandwritten}>
            Arrive rested,
            <br />
            not rushed.
          </p>
        </div>
      </section>

      <div className="wrap">
        <FlightDesk
          number={whatsappNumber || ""}
          turnstileSiteKey={turnstileSiteKey || ""}
        />
      </div>
    </main>
  );
}
