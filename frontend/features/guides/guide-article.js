import Link from "next/link";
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
  return plan
    ? { href: plan.canonicalPath || `${path}/${plan.slug}`, label: plan.title }
    : { href: path, label: `Explore tours in ${place.name}` };
}

export default async function GuideArticle({ guide }) {
  const trip = await relatedTrip(guide).catch(() => null);
  return (
    <main className="catalogue wrap">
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
        <Link className={styles.tripLink} href={trip?.href || "/tours"}>
          {trip?.label || "Browse tour packages"} ↗
        </Link>
      </article>
    </main>
  );
}
