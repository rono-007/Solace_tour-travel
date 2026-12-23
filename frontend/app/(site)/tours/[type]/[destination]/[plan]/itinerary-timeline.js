"use client";

import { useState } from "react";
import styles from "./plan.module.css";

const DESCRIPTION_PREVIEW_LIMIT = 140;

function getPhaseLabel(index, total) {
  if (index === 0) return "Arrival & settling in";
  if (index === total - 1) return "Departure";
  return "Curated day";
}

function getTruncatedText(text, limit = DESCRIPTION_PREVIEW_LIMIT) {
  if (!text || text.length <= limit) return text;
  const slice = text.slice(0, limit);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(limit * 0.6) ? lastSpace : limit;
  return `${text.slice(0, cut).trimEnd()}…`;
}

export default function ItineraryTimeline({ itinerary }) {
  const [selectedDay, setSelectedDay] = useState(null);
  const [openDays, setOpenDays] = useState(
    () => new Set(itinerary.length > 0 ? [itinerary[0].day] : []),
  );
  const [expandedTextDays, setExpandedTextDays] = useState(() => new Set());

  const visibleDays =
    selectedDay === null
      ? itinerary
      : itinerary.filter((item) => item.day === selectedDay);

  const allVisibleOpen =
    visibleDays.length > 0 && visibleDays.every((item) => openDays.has(item.day));

  function toggleDayOpen(dayNumber) {
    setOpenDays((prev) => {
      const next = new Set(prev);
      if (next.has(dayNumber)) {
        next.delete(dayNumber);
      } else {
        next.add(dayNumber);
      }
      return next;
    });
  }

  function toggleAllVisible() {
    setOpenDays((prev) => {
      const next = new Set(prev);
      if (allVisibleOpen) {
        visibleDays.forEach((item) => next.delete(item.day));
      } else {
        visibleDays.forEach((item) => next.add(item.day));
      }
      return next;
    });
  }

  function toggleTextExpanded(dayNumber) {
    setExpandedTextDays((prev) => {
      const next = new Set(prev);
      if (next.has(dayNumber)) {
        next.delete(dayNumber);
      } else {
        next.add(dayNumber);
      }
      return next;
    });
  }

  function handleSelectDay(dayNumber) {
    if (dayNumber === null || selectedDay === dayNumber) {
      setSelectedDay(null);
      return;
    }
    setSelectedDay(dayNumber);
    setOpenDays((prev) => {
      const next = new Set(prev);
      next.add(dayNumber);
      return next;
    });
  }

  return (
    <section className={styles.timelineSection} aria-labelledby="itinerary-heading">
      <div className={styles.timelineHeader}>
        <div>
          <span className={styles.sectionEyebrow}>Day-by-day route</span>
          <h2 id="itinerary-heading">Your itinerary</h2>
        </div>
        <div className={styles.timelineActions}>
          {visibleDays.length > 1 && (
            <button
              type="button"
              className={styles.expandAllBtn}
              onClick={toggleAllVisible}
            >
              {allVisibleOpen ? "Collapse all" : "Expand all"}
            </button>
          )}
          <span className={styles.dayCount}>
            {itinerary.length} {itinerary.length === 1 ? "day" : "days"}
          </span>
        </div>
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
            onClick={() => handleSelectDay(null)}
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
                onClick={() => handleSelectDay(item.day)}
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
          const isOpen = openDays.has(day.day);
          const isTextExpanded = expandedTextDays.has(day.day);
          const description = day.description || "";
          const needsTruncate = description.length > DESCRIPTION_PREVIEW_LIMIT;
          const displayedDescription =
            needsTruncate && !isTextExpanded
              ? getTruncatedText(description)
              : description;
          const panelId = `itinerary-day-panel-${day.day}`;

          return (
            <li
              key={day.day}
              className={
                isOpen ? `${styles.dayCard} ${styles.dayCardOpen}` : styles.dayCard
              }
            >
              <div className={styles.dayMarker} aria-hidden="true">
                <span>{String(day.day).padStart(2, "0")}</span>
              </div>
              <div className={styles.dayBody}>
                <button
                  type="button"
                  className={styles.dayToggle}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleDayOpen(day.day)}
                >
                  <span className={styles.dayToggleCopy}>
                    <span className={styles.dayMeta}>
                      <span className={styles.dayNumber}>Day {day.day}</span>
                      <span className={styles.dayPhase}>
                        {getPhaseLabel(index, itinerary.length)}
                      </span>
                    </span>
                    <span className={styles.dayTitle}>{day.title}</span>
                  </span>
                  <svg
                    className={
                      isOpen
                        ? `${styles.dayChevron} ${styles.dayChevronOpen}`
                        : styles.dayChevron
                    }
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {isOpen && (
                  <div id={panelId} className={styles.dayDetails}>
                    <p>{displayedDescription}</p>
                    {needsTruncate && (
                      <button
                        type="button"
                        className={styles.readMoreBtn}
                        onClick={() => toggleTextExpanded(day.day)}
                        aria-expanded={isTextExpanded}
                      >
                        {isTextExpanded ? "Show less" : "Read more"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
