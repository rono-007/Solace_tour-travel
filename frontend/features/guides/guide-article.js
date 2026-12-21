import Link from "next/link";
import { getPublicConfig } from "../../lib/config.server";
import { buildGuideJsonLd, JsonLdScript } from "../cms/json-ld";
import { getDestinations, getPlans, getTypes } from "../tours/catalogue.server";
import styles from "./guides.module.css";

async function relatedTrip(guide) {
  const types = await getTypes();
  if (!types.some((type) => type.slug === guide.type)) return null;
  const destinations = await getDestinations(guide.type);
  const place = destinations.find((item) => item.slug === guide.destination);
  if (!place) return null;

  const { plans } = await getPlans(guide.type, place.slug);
  const path = `/tours/${guide.type}/${place.slug}`;
  const plan = plans.find((item) => item.slug === guide.plan);
  return {
    destinationHref: path,
    destinationLabel: `All ${place.name} tour packages`,
    planHref: plan ? plan.canonicalPath || `${path}/${plan.slug}` : path,
    planLabel: plan ? `Explore ${plan.title} (${plan.days} Days)` : `Explore tours in ${place.name}`,
  };
}

export default async function GuideArticle({ guide }) {
  const [trip, publicConfig] = await Promise.all([
    relatedTrip(guide).catch(() => null),
    getPublicConfig().catch(() => ({ siteUrl: "" })),
  ]);
  const jsonLd = buildGuideJsonLd({
    guide,
    siteUrl: publicConfig.siteUrl || "",
  });

  return (
    <main className="catalogue wrap">
      <JsonLdScript data={jsonLd} />
      <Link href="/travel-guides">← Travel guides</Link>
      <article className={styles.article}>
        <h1>{guide.title}</h1>
        <p className="lead">{guide.summary}</p>
        {guide.sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            <p>{section.text}</p>
          </section>
        ))}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", marginTop: "2rem" }}>
          <Link className={styles.tripLink} href={trip?.planHref || "/tours"} style={{ marginTop: 0 }}>
            {trip?.planLabel || "Browse tour packages"} ↗
          </Link>
          {trip?.destinationHref && (
            <Link className={styles.tripLink} href={trip.destinationHref} style={{ marginTop: 0 }}>
              {trip.destinationLabel} ↗
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
