"use client";

import { useState } from "react";
import Link from "next/link";
import EnquiryForm from "../../../features/enquiries/enquiry-form";
import SolaceEmblem from "../../../components/solace-emblem";
import styles from "./flights.module.css";

const CABINS = [
  {
    id: "Economy",
    label: "Economy",
    note: "Smart value without hidden compromises.",
    details: [
      ["Baggage", "Checked & cabin allowance verified before booking"],
      ["Routing", "Direct sectors and comfortable connection buffers"],
      ["Seating", "Adjacent seats and legroom options mapped upfront"],
    ],
  },
  {
    id: "Premium economy",
    label: "Premium Economy",
    note: "Unstretched comfort for mid and long-haul routes.",
    details: [
      ["Cabin space", "Wider seat, deeper recline and dedicated cabin row"],
      ["Priority", "Dedicated check-in lanes and faster baggage delivery"],
      ["Dining", "Enhanced meal service and flexible fare choices"],
    ],
  },
  {
    id: "Business",
    label: "Business",
    note: "Restful overnight cabins so you land ready.",
    details: [
      ["Sleep", "Lie-flat seating across long-haul international sectors"],
      ["Lounges", "Quiet departure and transit lounge access included"],
      ["Flexibility", "Fares selected for easy date changes when needed"],
    ],
  },
  {
    id: "First",
    label: "First",
    note: "Private sanctuary from doorstep to arrival.",
    details: [
      ["Suite", "Enclosed private cabin with tailored dining on demand"],
      ["Transfers", "Chauffeur and tarmac concierge where available"],
      ["Coordination", "Synced end-to-end with villa or hotel check-in"],
    ],
  },
];

const NOTES = [
  [
    "route",
    "Sensible layovers",
    "We filter out tight terminal sprints and awkward 2 a.m. transits in favour of human-paced schedules.",
  ],
  [
    "quotes",
    "Upfront fare rules",
    "Change fees, cancellation terms and baggage weights are laid out plainly before you confirm.",
  ],
  [
    "stays",
    "Timed to your stay",
    "Arrivals and departures are matched to resort transfers, mountain roads and hotel check-in windows.",
  ],
];

export default function FlightDesk({
  number,
  turnstileSiteKey = "",
  cmsSections = [],
  copy = null,
}) {
  const approachSec = cmsSections.find(
    (s) => s.id === "flights-approach" || s.type === "imageText",
  );
  const enquirySec = cmsSections.find(
    (s) => s.id === "flights-enquiry" || s.type === "enquiryForm",
  );
  const activeNotes = approachSec?.props?.highlights?.length
    ? approachSec.props.highlights.map((h) => [
        h.emblem || "compass",
        h.title,
        h.description,
      ])
    : NOTES;

  const [selectedCabin, setSelectedCabin] = useState("Economy");
  const activeCabin =
    CABINS.find((item) => item.id === selectedCabin) || CABINS[0];

  return (
    <div className={styles.workspace}>
      <div className={styles.editorialCol}>
        <section className={styles.cabinExplorer} aria-label="Cabin guide">
          <div className={styles.sectionLabel}>Cabin guide</div>
          <h2 className={styles.sectionTitle}>
            {approachSec?.props?.heading || "Choose how you fly"}
          </h2>

          <div
            className={styles.cabinTabs}
            role="tablist"
            aria-label="Cabin classes"
          >
            {CABINS.map((cabin) => {
              const active = cabin.id === selectedCabin;
              return (
                <button
                  key={cabin.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={
                    active
                      ? `${styles.cabinTab} ${styles.cabinTabActive}`
                      : styles.cabinTab
                  }
                  onClick={() => setSelectedCabin(cabin.id)}
                >
                  {cabin.label}
                </button>
              );
            })}
          </div>

          <div className={styles.cabinStage} role="tabpanel">
            <p className={styles.cabinNote}>{activeCabin.note}</p>
            <dl className={styles.cabinSpecs}>
              {activeCabin.details.map(([term, desc]) => (
                <div key={term} className={styles.specRow}>
                  <dt>{term}</dt>
                  <dd>{desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {!approachSec?.hidden && (
        <section className={styles.notesSection} aria-label="Our approach">
          <div className={styles.sectionLabel}>
            {approachSec?.props?.eyebrow || "Why enquire with Solace"}
          </div>
          <ul className={styles.notesList}>
            {activeNotes.map(([variant, title, noteCopy]) => (
              <li key={title} className={styles.noteRow}>
                <span className={styles.noteIcon} aria-hidden="true">
                  <SolaceEmblem variant={variant} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{noteCopy}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        )}
      </div>

      <aside className={styles.formCol}>
        <div className={styles.boardingCard}>
          <div className={styles.boardingTop}>
            <span>{enquirySec?.props?.eyebrow || "Flight Dispatch"}</span>
            <span>{activeCabin.label}</span>
          </div>
          <EnquiryForm
            service="flight"
            initial={{ cabin: selectedCabin }}
            number={number}
            turnstileSiteKey={turnstileSiteKey}
            submitLabel={enquirySec?.props?.submitLabel}
            copy={copy?.forms}
          />
          <div className={styles.boardingFoot}>
            <span>
              {enquirySec?.props?.footnote || "Pairing this flight with a stay?"}
            </span>
            <Link href="/hotels">Explore hotel stays ↗</Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
