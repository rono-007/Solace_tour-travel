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
import StayAtelier from "./stay-atelier";
import styles from "./hotels.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const [cmsPage, draft] = await Promise.all([
    getPublicCmsPage("hotels").catch(() => null),
    draftMode(),
  ]);
  return buildCmsMetadata(cmsPage?.seo, {
    title: "Handpicked stays & hotels | Solace",
    description:
      "Discover lagoon villas, hillside sanctuaries, mountain lodges, and heritage palaces curated by Solace.",
    canonical: "/hotels",
    ogImageUrl: "/assets/stay.webp",
    forceNoindex: draft.isEnabled,
  });
}

export default async function HotelsPage() {
  const [publicConfig, cmsPage, siteCms] = await Promise.all([
    getPublicConfig(),
    getPublicCmsPage("hotels").catch(() => null),
    getPublicSiteCms().catch(() => null),
  ]);

  const sections = Array.isArray(cmsPage?.content?.sections)
    ? cmsPage.content.sections
    : [];
  const heroSec = sections.find((s) => s.id === "hotels-hero" || s.type === "hero");
  const extraSections = sections.filter(
    (s) =>
      !s.hidden &&
      s.id !== "hotels-hero" &&
      s.id !== "hotels-standards" &&
      s.id !== "hotels-enquiry",
  );

  const heroProps = heroSec?.props || {};
  const jsonLd = buildPageJsonLd({
    seo: cmsPage?.seo,
    sections,
    siteUrl: publicConfig.siteUrl || "",
    pathname: "/hotels",
  });

  return (
    <main className={styles.page}>
      <JsonLdScript data={jsonLd} />
      {!heroSec?.hidden && (
        <section className={styles.hero}>
          <div className={styles.heroMedia} aria-hidden="true">
            <Media
              image={{
                url: heroProps.backgroundImage?.url || "/assets/stay.webp",
                alt:
                  heroProps.backgroundImage?.alt ||
                  "Timber villa overlooking a calm pool and sea",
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
                  {heroProps.eyebrow || "Solace Stays Curation"}
                </span>
                <h1>{heroProps.heading || "Stays & Boutique Retreats"}</h1>
                <p className={styles.heroLead}>
                  {heroProps.subheading ||
                    "Share your desired atmosphere, dates and guest list. We select stays for warmth, light and quiet settings."}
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

      <div className={`wrap ${styles.atelierWrap}`}>
        <StayAtelier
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
