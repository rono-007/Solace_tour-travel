import Link from "next/link";
import { draftMode } from "next/headers";
import Media from "../../../components/media";
import { getPublicConfig } from "../../../lib/config.server";
import {
  buildCmsMetadata,
  getPublicCmsPage,
  getPublicSiteCms,
} from "../../../features/cms/cms.server";
import { buildPageJsonLd, JsonLdScript } from "../../../features/cms/json-ld";
import SectionRenderer from "../../../features/cms/section-renderer";
import FlightDesk from "./flight-desk";
import styles from "./flights.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const [cmsPage, draft] = await Promise.all([
    getPublicCmsPage("flights").catch(() => null),
    draftMode(),
  ]);
  return buildCmsMetadata(cmsPage?.seo, {
    title: "Flight enquiries | Solace",
    description:
      "Share your route, dates and cabin preferences for tailored flight options with Solace.",
    canonical: "/flights",
    ogImageUrl: "/assets/flight.webp",
    forceNoindex: draft.isEnabled,
  });
}

export default async function FlightsPage() {
  const [publicConfig, cmsPage, siteCms] = await Promise.all([
    getPublicConfig(),
    getPublicCmsPage("flights").catch(() => null),
    getPublicSiteCms().catch(() => null),
  ]);

  const sections = Array.isArray(cmsPage?.content?.sections)
    ? cmsPage.content.sections
    : [];
  const heroSec = sections.find((s) => s.id === "flights-hero" || s.type === "hero");
  const extraSections = sections.filter(
    (s) =>
      !s.hidden &&
      s.id !== "flights-hero" &&
      s.id !== "flights-approach" &&
      s.id !== "flights-enquiry",
  );

  const heroProps = heroSec?.props || {};
  const jsonLd = buildPageJsonLd({
    seo: cmsPage?.seo,
    sections,
    siteUrl: publicConfig.siteUrl || "",
    pathname: "/flights",
  });

  return (
    <main className={styles.page}>
      <JsonLdScript data={jsonLd} />
      {!heroSec?.hidden && (
        <section className={styles.hero}>
          <div className={styles.heroMedia} aria-hidden="true">
            <Media
              image={{
                url: heroProps.backgroundImage?.url || "/assets/flight.webp",
                alt:
                  heroProps.backgroundImage?.alt ||
                  "Wing view above golden sunset clouds from an aircraft window",
                ...(heroProps.backgroundImage || {}),
              }}
              sizes="100vw"
            />
            <div className={styles.heroScrim} />
          </div>

          <div className={`wrap ${styles.heroInner}`}>
            <Link className={styles.back} href={heroProps.backLinkHref || "/"}>
              {heroProps.backLinkLabel || "← Back to home"}
            </Link>
            <div className={styles.heroRow}>
              <div className={styles.heroCopy}>
                <span className={styles.heroTag}>
                  {heroProps.eyebrow || "Solace Air Concierge"}
                </span>
                <h1>{heroProps.heading || "Flights for Your Next Journey"}</h1>
                <p className={styles.heroLead}>
                  {heroProps.subheading ||
                    "Share your route, dates and cabin preference. We handle layover pacing, baggage clarity and seamless arrival timing."}
                </p>
              </div>
              {heroProps.handwrittenNote && (
                <p className={styles.heroNote} aria-hidden="true">
                  {heroProps.handwrittenNote.split("\n").map((line, i) => (
                    <span key={i}>
                      {i > 0 && <br />}
                      {line}
                    </span>
                  ))}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <div className={`wrap ${styles.deskWrap}`}>
        <FlightDesk
          number={publicConfig.whatsappNumber || ""}
          turnstileSiteKey={publicConfig.turnstileSiteKey || ""}
          cmsSections={sections}
          copy={siteCms?.copy?.content || null}
        />
      </div>

      {extraSections.length > 0 && (
        <SectionRenderer
          sections={extraSections}
          agencyNumber={publicConfig.whatsappNumber || ""}
          copy={siteCms?.copy?.content || null}
        />
      )}
    </main>
  );
}
