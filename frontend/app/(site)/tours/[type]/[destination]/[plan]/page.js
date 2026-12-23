import Link from "next/link";
import { draftMode } from "next/headers";
import { getPlan } from "../../../../../../features/tours/catalogue.server";
import Media from "../../../../../../components/media";
import Icon from "../../../../../../components/icon";
import EnquiryForm from "../../../../../../features/enquiries/enquiry-form";
import { tripQuery } from "../../../../../../lib/metadata";
import { getPublicConfig } from "../../../../../../lib/config.server";
import {
  buildCmsMetadata,
  getPreviewTourPlan,
  getPublicSiteCms,
} from "../../../../../../features/cms/cms.server";
import {
  buildTourPackageJsonLd,
  JsonLdScript,
} from "../../../../../../features/cms/json-ld";
import { guides } from "../../../../../../features/guides/guides";
import ItineraryTimeline from "./itinerary-timeline";
import styles from "./plan.module.css";

export const dynamic = "force-dynamic";

const themes = ["solace", "alpine", "lagoon", "terracotta", "heritage"];

function formatSlug(value) {
  return String(value || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

async function resolveTourRecord(type, destination, plan) {
  const draft = await draftMode();
  if (draft.isEnabled) {
    const preview = await getPreviewTourPlan(type, destination, plan);
    if (preview) return { record: preview, isPreview: true };
  }
  const live = await getPlan(type, destination, plan);
  return { record: live, isPreview: false };
}

export async function generateMetadata({ params }) {
  const { type, destination, plan } = await params;
  const { record, isPreview } = await resolveTourRecord(type, destination, plan);
  const destinationLabel = record.destinationName || formatSlug(destination);
  const styleLabel = record.format === "shared" ? "group" : "private";
  const fallbackDescription = `${record.days}-day / ${record.nights}-night ${styleLabel} ${destinationLabel} itinerary: ${record.summary} Customise dates, stays, and pace with Solace.`;
  // Prevent duplicate canonical URLs across categories by always preferring record.canonicalPath
  return buildCmsMetadata(record.seo, {
    title: `${record.title} (${record.days} Days) | Solace`,
    description: fallbackDescription,
    canonical: record.canonicalPath || `/tours/${type}/${destination}/${plan}`,
    ogImageUrl: record.coverImage?.url || "/assets/alpine-lake.webp",
    forceNoindex: isPreview,
  });
}

export default async function PlanPage({ params, searchParams }) {
  const { type, destination, plan } = await params;
  const [{ record }, publicConfig, siteCms] = await Promise.all([
    resolveTourRecord(type, destination, plan),
    getPublicConfig(),
    getPublicSiteCms().catch(() => null),
  ]);

  const tpl = siteCms?.templates?.["tour-package"]?.content || {};
  const labels = tpl.labels || {};
  const copyForms = siteCms?.copy?.content?.forms || null;
  const destinationLabel = record.destinationName || formatSlug(destination);
  const typeLabel = formatSlug(type);
  const defaultTheme = tpl.designTokens?.defaultTheme || "solace";
  const activeTheme = themes.includes(record.themeKey)
    ? record.themeKey
    : themes.includes(defaultTheme)
      ? defaultTheme
      : "solace";

  const jsonLd = buildTourPackageJsonLd({
    plan: record,
    typeLabel,
    siteUrl: publicConfig.siteUrl || "",
  });

  return (
    <main className={styles.plan} data-theme={activeTheme}>
      <JsonLdScript data={jsonLd} />
      <div className={styles.heroBand}>
        <div className="wrap">
          <div className={styles.topBar}>
            <Link
              href={`/tours/${type}/${destination}${tripQuery(await searchParams)}`}
              className={styles.backLink}
            >
              <span aria-hidden="true">←</span>{" "}
              {(tpl.backLinkLabel || `Back to ${destinationLabel} plans`).replace(/^\s*←+\s*/, "")}
            </Link>
            <div className={styles.tagGroup}>
              <span className={styles.metaTag}>
                <Icon name="map-pin" />
                {destinationLabel}
              </span>
              <span className={styles.metaTag}>{typeLabel}</span>
            </div>
          </div>

          <section className={styles.heroGrid} aria-label="Tour overview">
            <div className={styles.heroIntro}>
              <p className={styles.heroEyebrow}>
                <span className={styles.eyebrowLine} aria-hidden="true" />
                {tpl.eyebrow || "Curated Itinerary"}
              </p>
              <h1 className={styles.heroTitle}>{record.title}</h1>
              {record.description && (
                <p className={styles.heroLead}>{record.description}</p>
              )}

              <dl className={styles.statGrid}>
                <div className={styles.statCard}>
                  <Icon name="calendar-days" />
                  <div>
                    <dt>Duration</dt>
                    <dd>
                      {record.days} days · {record.nights} nights
                    </dd>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <Icon name="compass" />
                  <div>
                    <dt>Journey</dt>
                    <dd>{record.itinerary.length} curated chapters</dd>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <Icon name="sparkles" />
                  <div>
                    <dt>Style</dt>
                    <dd>
                      {record.format === "shared"
                        ? "Shared group"
                        : "Private & flexible"}
                    </dd>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <Icon name="users" />
                  <div>
                    <dt>Travellers</dt>
                    <dd>
                      {record.minTravellers ?? 1}–{record.maxTravellers ?? 50}{" "}
                      guests
                      {(record.minDepartureTravellers ?? 1) >
                      (record.minTravellers ?? 1)
                        ? ` (min. ${record.minDepartureTravellers} to depart)`
                        : ""}
                    </dd>
                  </div>
                </div>
              </dl>

              {record.sample && (
                <p className={styles.sampleBanner}>
                  <Icon name="sparkles" />
                  <span>
                    Sample itinerary for planning. Confirm activities,
                    inclusions, pricing and availability with Solace.
                  </span>
                </p>
              )}

              {tpl.showEnquirySidebar !== false && (
                <div className={styles.mobileHeroCtaWrap}>
                  <a href="#plan-enquiry" className={styles.mobileHeroCta}>
                    <span>Plan this {record.days}-day trip</span>
                    <span aria-hidden="true">↓</span>
                  </a>
                </div>
              )}
            </div>

            <div className={styles.heroVisual}>
              <div className={styles.heroFrame}>
                <Media
                  image={record.coverImage}
                  priority
                  sizes="(max-width: 960px) 92vw, 560px"
                />
                <div className={styles.heroScrim} aria-hidden="true" />
                <div className={styles.heroBadge}>
                  <strong>{record.days}</strong>
                  <span>Days</span>
                </div>
                {record.summary && (
                  <p className={styles.heroCaption}>{record.summary}</p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className={styles.bodyBand}>
        <div className="wrap">
          <div className={styles.content}>
            <div className={styles.reading}>
              {tpl.showItineraryTimeline !== false && (
                <ItineraryTimeline itinerary={record.itinerary} />
              )}

              <section
                className={styles.detailsGrid}
                aria-label="Inclusions and exclusions"
              >
                <div className={`${styles.detailCard} ${styles.includedCard}`}>
                  <div className={styles.detailHeader}>
                    <Icon name="shield-check" />
                    <h2>
                      {labels.inclusionsHeading ||
                        (record.sample ? "Proposed inclusions" : "Inclusions")}
                    </h2>
                  </div>
                  <ul className={styles.detailList}>
                    {record.inclusions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className={`${styles.detailCard} ${styles.excludedCard}`}>
                  <div className={styles.detailHeader}>
                    <Icon name="x" />
                    <h2>{labels.exclusionsHeading || "Exclusions"}</h2>
                  </div>
                  <ul className={styles.detailList}>
                    {record.exclusions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </section>
              {(() => {
                const matchingGuide = guides.find((g) => g.destination === destination);
                return matchingGuide ? (
                  <p style={{ marginTop: "1.5rem" }}>
                    <Link href={`/travel-guides/${matchingGuide.slug}`}>
                      Read our travel guide: {matchingGuide.title} ↗
                    </Link>
                  </p>
                ) : null;
              })()}
            </div>

            {tpl.showEnquirySidebar !== false && (
              <aside id="plan-enquiry" className={styles.sidebar}>
                <div className={styles.stickyPanel}>
                  <EnquiryForm
                    service="tour"
                    context={{ type, destination, plan }}
                    title={record.title}
                    initial={await searchParams}
                    number={publicConfig.whatsappNumber || ""}
                    turnstileSiteKey={publicConfig.turnstileSiteKey || ""}
                    travellerRules={{
                      minTravellers: record.minTravellers ?? 1,
                      maxTravellers: record.maxTravellers ?? 50,
                      minDepartureTravellers: record.minDepartureTravellers ?? 1,
                      ...(record.travellerRules || {}),
                    }}
                    copy={copyForms}
                  />
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
