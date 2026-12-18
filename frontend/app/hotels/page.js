import Link from "next/link";
import Media from "../../components/media";
import { getPublicConfig } from "../../lib/config.server";
import StayAtelier from "./stay-atelier";
import styles from "./hotels.module.css";

export const metadata = {
  title: "Hotel enquiries | Solace",
  description:
    "Tell us where you’re heading, who’s travelling and the kind of stay you have in mind.",
  alternates: { canonical: "/hotels" },
};
export const dynamic = "force-dynamic";

export default async function HotelsPage() {
  const { whatsappNumber, turnstileSiteKey } = await getPublicConfig();
  return (
    <main className={styles.hotels}>
      <section className={styles.hero} aria-label="Hotel enquiries overview">
        <Media
          image={{
            url: "/assets/stay.webp",
            alt: "Open-air timber villa beside a calm infinity pool overlooking the sea",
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
              Solace Stays Curation
            </p>
            <h1 className={styles.heroTitle}>Find Your Place to Unwind</h1>
            <p className={styles.heroLead}>
              Tell us where you’re heading, who’s travelling and the kind of
              atmosphere you want—we shortlist quiet stays with real character.
            </p>
          </div>

          <p className={styles.heroHandwritten}>
            Wake up where
            <br />
            you want to be.
          </p>
        </div>
      </section>

      <div className="wrap">
        <StayAtelier
          number={whatsappNumber || ""}
          turnstileSiteKey={turnstileSiteKey || ""}
        />
      </div>
    </main>
  );
}
