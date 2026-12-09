import Link from "next/link";
import { getPlan } from "../../../../../features/tours/catalogue.server";
import Media from "../../../../../components/media";
import EnquiryForm from "../../../../../features/enquiries/enquiry-form";
import { pageMetadata } from "../../../../../lib/metadata";
import styles from "./plan.module.css";
const themes = ["solace", "alpine", "lagoon", "terracotta", "heritage"];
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
  const record = await getPlan(type, destination, plan);
  return (
    <main
      className={styles.plan}
      data-theme={themes.includes(record.themeKey) ? record.themeKey : "solace"}
    >
      <div className="wrap">
        <Link href={`/tours/${type}/${destination}`}>← Back to plans</Link>
        <h1 className="detail-title">{record.title}</h1>
        <p>
          {record.days} days · {record.nights} nights
        </p>
        <p className="lead">{record.description}</p>
        {record.sample && (
          <p className="notice">
            Sample itinerary for planning. Confirm activities, inclusions,
            pricing and availability with Solace.
          </p>
        )}
        <div className={styles.hero}>
          <Media
            image={record.coverImage}
            sizes="(max-width: 1410px) 88vw, 1240px"
          />
        </div>
        <div className={styles.content}>
          <div className={styles.reading}>
            <h2>Your itinerary</h2>
            <ol className={styles.days}>
              {record.itinerary.map((day) => (
                <li key={day.day}>
                  <small>Day {day.day}</small>
                  <h3>{day.title}</h3>
                  <p>{day.description}</p>
                </li>
              ))}
            </ol>
            <h2>{record.sample ? "Proposed inclusions" : "Inclusions"}</h2>
            <ul>
              {record.inclusions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <h2>Exclusions</h2>
            <ul>
              {record.exclusions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <EnquiryForm
            service="tour"
            context={{ type, destination, plan }}
            title={record.title}
            initial={await searchParams}
            number={process.env.WHATSAPP_NUMBER || ""}
          />
        </div>
      </div>
    </main>
  );
}
