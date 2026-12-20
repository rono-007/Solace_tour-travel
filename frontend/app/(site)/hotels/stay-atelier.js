"use client";

import { useState } from "react";
import Link from "next/link";
import Media from "../../../components/media";
import SolaceEmblem from "../../../components/solace-emblem";
import EnquiryForm from "../../../features/enquiries/enquiry-form";
import styles from "./hotels.module.css";

const SANCTUARIES = [
  {
    id: "villa",
    label: "Lagoon & Coastal Villa",
    destination: "Maldives",
    preference: "Private ocean-facing villa with direct lagoon access",
    caption: "Barefoot mornings beside clear water.",
    image: {
      url: "/assets/place-3.webp",
      alt: "Tropical island lagoon and palms in the Maldives",
    },
    specs: [
      ["Setting", "Waterfront villas, quiet coves & shaded decks"],
      ["Pace", "Unscheduled days, private dining & sea breezes"],
      ["Ideal for", "Honeymoons, anniversaries & deep rest"],
    ],
  },
  {
    id: "hillside",
    label: "Hillside Sanctuary",
    destination: "Bali",
    preference: "Terrace-view retreat surrounded by greenery",
    caption: "Mist above the terraces at sunrise.",
    image: {
      url: "/assets/place-0.webp",
      alt: "Lush terraced hillside and palm canopy in Bali",
    },
    specs: [
      ["Setting", "Woodland ridges, rice terraces & open verandas"],
      ["Pace", "Early light, spa afternoons & calm evenings"],
      ["Ideal for", "Slow escapes & wellness-minded stays"],
    ],
  },
  {
    id: "mountain",
    label: "Mountain Lodge",
    destination: "Sikkim",
    preference: "Warm stone & timber lodge with Himalayan views",
    caption: "Crisp air and cedar-scented stillness.",
    image: {
      url: "/assets/place-1.webp",
      alt: "Mountain monastery and snow-dusted Himalayan peaks",
    },
    specs: [
      ["Setting", "High-altitude lodges, courtyards & valley views"],
      ["Pace", "Fireside nights & unhurried acclimatization"],
      ["Ideal for", "Scenic drives & quiet mountain mornings"],
    ],
  },
  {
    id: "heritage",
    label: "Heritage City House",
    destination: "Europe",
    preference: "Walkable boutique hotel in a quiet historic quarter",
    caption: "Quiet side streets steps from the landmarks.",
    image: {
      url: "/assets/place-2.webp",
      alt: "Historic riverfront skyline in Europe",
    },
    specs: [
      ["Setting", "Restored townhouses on calm residential avenues"],
      ["Pace", "Morning cafés, museum walks & central access"],
      ["Ideal for", "Cultural city breaks without the crowds"],
    ],
  },
];

const STANDARDS = [
  [
    "orientation",
    "Room orientation & quiet",
    "We request away-from-lift rooms, courtyard or terrace aspects and natural morning light wherever available.",
  ],
  [
    "quotes",
    "Thoughtful inclusions",
    "Breakfast options, airport transfers and flexible check-in or late check-out requests are confirmed upfront.",
  ],
  [
    "domestic",
    "Vetted neighbourhoods",
    "Every stay is chosen for how it feels to step outside—safe, walkable streets rather than isolated highways.",
  ],
];

export default function StayAtelier({
  number,
  turnstileSiteKey = "",
  cmsSections = [],
  copy = null,
}) {
  const standardsSec = cmsSections.find(
    (s) => s.id === "hotels-standards" || s.type === "imageText",
  );
  const enquirySec = cmsSections.find(
    (s) => s.id === "hotels-enquiry" || s.type === "enquiryForm",
  );
  const activeStandards = standardsSec?.props?.highlights?.length
    ? standardsSec.props.highlights.map((h) => [
        h.emblem || "compass",
        h.title,
        h.description,
      ])
    : STANDARDS;

  const [selectedId, setSelectedId] = useState(SANCTUARIES[0].id);
  const active =
    SANCTUARIES.find((item) => item.id === selectedId) || SANCTUARIES[0];

  return (
    <div className={styles.workspace}>
      <div className={styles.atelierCol}>
        <section aria-label="Atmosphere selector">
          <div className={styles.sectionLabel}>Atmosphere moodboard</div>
          <h2 className={styles.sectionTitle}>Pick the feeling of your stay</h2>

          <div
            className={styles.moodGrid}
            role="tablist"
            aria-label="Stay styles"
          >
            {SANCTUARIES.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={
                    isSelected
                      ? `${styles.moodTile} ${styles.moodTileActive}`
                      : styles.moodTile
                  }
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className={styles.moodThumb}>
                    <Media image={item.image} sizes="96px" />
                  </span>
                  <span className={styles.moodMeta}>
                    <strong>{item.label}</strong>
                    <small>{item.destination}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <div className={styles.previewStage} role="tabpanel">
            <div className={styles.previewPhoto}>
              <Media image={active.image} sizes="(max-width: 960px) 92vw, 480px" />
              <div className={styles.previewScrim} aria-hidden="true" />
              <p className={styles.previewCaption}>{active.caption}</p>
            </div>

            <dl className={styles.specList}>
              {active.specs.map(([term, desc]) => (
                <div key={term} className={styles.specRow}>
                  <dt>{term}</dt>
                  <dd>{desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {!standardsSec?.hidden && (
        <section aria-label="Solace stay standards">
          <div className={styles.sectionLabel}>
            {standardsSec?.props?.eyebrow || "What we look for"}
          </div>
          <ul className={styles.standardsList}>
            {activeStandards.map(([variant, title, stdCopy]) => (
              <li key={title} className={styles.standardRow}>
                <span className={styles.standardIcon} aria-hidden="true">
                  <SolaceEmblem variant={variant} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{stdCopy}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        )}
      </div>

      <aside className={styles.formCol}>
        <div className={styles.folioCard}>
          <div className={styles.folioTop}>
            <span>{enquirySec?.props?.eyebrow || "Guest Folio"}</span>
            <span>{active.label}</span>
          </div>
          <EnquiryForm
            service="hotel"
            initial={{
              destination: active.destination,
              preference: active.preference,
            }}
            number={number}
            turnstileSiteKey={turnstileSiteKey}
            submitLabel={enquirySec?.props?.submitLabel}
            copy={copy?.forms}
          />
          <div className={styles.folioFoot}>
            <span>
              {enquirySec?.props?.footnote || "Need airfare to match check-in?"}
            </span>
            <Link href="/flights">Plan flights ↗</Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
