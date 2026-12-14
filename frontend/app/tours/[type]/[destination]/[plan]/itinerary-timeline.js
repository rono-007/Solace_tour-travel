"use client";

import { useState } from "react";
import styles from "./plan.module.css";

function getPhaseLabel(index, total) {
  if (index === 0) return "Arrival & settling in";
  if (index === total - 1) return "Departure";
  return "Curated day";
}

export default function ItineraryTimeline({ itinerary }) {
  const [selectedDay, setSelectedDay] = useState(null);
  const visibleDays =
    selectedDay === null
      ? itinerary
      : itinerary.filter((item) => item.day === selectedDay);

  return (
    <section className={styles.timelineSection} aria-labelledby="itinerary-heading">
      <div className={styles.timelineHeader}>
        <div>
          <span className={styles.sectionEyebrow}>Day-by-day route</span>
          <h2 id="itinerary-heading">Your itinerary</h2>
        </div>
        <span className={styles.dayCount}>
          {itinerary.length} {itinerary.length === 1 ? "day" : "days"}
        </span>
      </div>

      {itinerary.length > 1 && (
        <div
          className={styles.dayPills}
          role="tablist"
          aria-label="Filter itinerary by day"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedDay === null}
            className={
              selectedDay === null
                ? `${styles.dayPill} ${styles.dayPillActive}`
                : styles.dayPill
            }
            onClick={() => setSelectedDay(null)}
          >
            All days
          </button>
          {itinerary.map((item) => {
            const active = selectedDay === item.day;
            return (
              <button
                key={item.day}
                type="button"
                role="tab"
                aria-selected={active}
                className={
                  active
                    ? `${styles.dayPill} ${styles.dayPillActive}`
                    : styles.dayPill
                }
                onClick={() => setSelectedDay(active ? null : item.day)}
              >
                Day {String(item.day).padStart(2, "0")}
              </button>
            );
          })}
        </div>
      )}

      <ol className={styles.days}>
        {visibleDays.map((day) => {
          const index = day.day - 1;
          return (
            <li key={day.day} className={styles.dayCard}>
              <div className={styles.dayMarker} aria-hidden="true">
                <span>{String(day.day).padStart(2, "0")}</span>
              </div>
              <div className={styles.dayBody}>
                <div className={styles.dayMeta}>
                  <span className={styles.dayNumber}>Day {day.day}</span>
                  <span className={styles.dayPhase}>
                    {getPhaseLabel(index, itinerary.length)}
                  </span>
                </div>
                <h3>{day.title}</h3>
                <p>{day.description}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
