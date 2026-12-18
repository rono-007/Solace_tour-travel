import Link from "next/link";
import { getPlan } from "../../../../../features/tours/catalogue.server";
import Media from "../../../../../components/media";
import Icon from "../../../../../components/icon";
import EnquiryForm from "../../../../../features/enquiries/enquiry-form";
import { pageMetadata, tripQuery } from "../../../../../lib/metadata";
import { getPublicConfig } from "../../../../../lib/config.server";
import ItineraryTimeline from "./itinerary-timeline";
import styles from "./plan.module.css";

const themes = ["solace", "alpine", "lagoon", "terracotta", "heritage"];

function formatSlug(value) {
  return String(value || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export async function generateMetadata({ params }) {
  const { type, destination, plan } = await params;
  const record = await getPlan(type, destination, plan);
  return pageMetadata(
    record.title,
    record.summary,
    record.canonicalPath || `/tours/${type}/${destination}/${plan}`,
  );
}

export default async function PlanPage({ params, searchParams }) {
  const { type, destination, plan } = await params;
  const [record, publicConfig] = await Promise.all([
    getPlan(type, destination, plan),
    getPublicConfig(),
  ]);
  const destinationLabel = formatSlug(destination);
  const typeLabel = formatSlug(type);
  const activeTheme = themes.includes(record.themeKey)
    ? record.themeKey
    : "solace";

  return (
    <main className={styles.plan} data-theme={activeTheme}>
      <div className={styles.heroBand}>
        <div className="wrap">
          <div className={styles.topBar}>
            <Link
              href={`/tours/${type}/${destination}${tripQuery(await searchParams)}`}
              className={styles.backLink}
            >
              <span aria-hidden="true">←</span> Back to {destinationLabel} plans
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
                Curated Itinerary
              </p>
              <h1 className={styles.heroTitle}>{record.title}</h1>
              <p className={styles.handwrittenNote}>
                Crafted to unfold at your own pace.
              </p>
              <p className={styles.heroLead}>{record.description}</p>

              <dl className={styles.statsStrip}>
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
            </div>

            <div className={styles.heroVisual}>
              <div className={styles.heroFrame}>
                <Media
                  image={record.coverImage}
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
              <ItineraryTimeline itinerary={record.itinerary} />

              <section
                className={styles.detailsGrid}
                aria-label="Inclusions and exclusions"
              >
                <div className={`${styles.detailCard} ${styles.includedCard}`}>
                  <div className={styles.detailHeader}>
                    <Icon name="shield-check" />
                    <h2>
                      {record.sample ? "Proposed inclusions" : "Inclusions"}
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
                    <h2>Exclusions</h2>
                  </div>
                  <ul className={styles.detailList}>
                    {record.exclusions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>

            <aside className={styles.sidebar}>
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
                />
              </div>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}
