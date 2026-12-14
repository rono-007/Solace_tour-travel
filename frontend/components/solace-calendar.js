"use client";

import { useEffect, useState } from "react";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad(n) {
  return String(n).padStart(2, "0");
}

function toIso(year, month, day) {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function parseMonth(value) {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m] = value.split("-").map(Number);
    return { year: y, month: m - 1 };
  }
  return null;
}

export default function SolaceCalendar({
  id,
  value,
  minDate = "",
  rangeStart = "",
  rangeEnd = "",
  onSelect,
  onClear,
}) {
  const [todayIso, setTodayIso] = useState("");
  const [view, setView] = useState(
    () => parseMonth(value) || parseMonth(minDate) || { year: 2026, month: 11 },
  );

  useEffect(() => {
    const now = new Date();
    const iso = toIso(now.getFullYear(), now.getMonth(), now.getDate());
    setTodayIso(iso);
    if (!value && !minDate) {
      setView({ year: now.getFullYear(), month: now.getMonth() });
    }
  }, [value, minDate]);

  useEffect(() => {
    const target = parseMonth(value) || parseMonth(minDate);
    if (target) setView(target);
  }, [value, minDate]);

  const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
  const daysInMonth = new Date(
    Date.UTC(view.year, view.month + 1, 0),
  ).getUTCDate();

  function shiftMonth(delta) {
    setView((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  }

  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(day);
  }

  return (
    <div id={id} className="cal-popover" role="dialog" aria-label="Choose date">
      <div className="cal-head">
        <button
          type="button"
          className="cal-nav"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
        >
          ‹
        </button>
        <strong>
          {MONTHS[view.month]} {view.year}
        </strong>
        <button
          type="button"
          className="cal-nav"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
        >
          ›
        </button>
      </div>

      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="cal-grid">
        {cells.map((day, idx) => {
          if (!day) return <span key={`empty-${idx}`} className="cal-empty" />;
          const iso = toIso(view.year, view.month, day);
          const disabled = Boolean(minDate && iso <= minDate);
          const selected = iso === value;
          const isStart = rangeStart && iso === rangeStart;
          const isEnd = rangeEnd && iso === rangeEnd;
          const inRange =
            rangeStart && rangeEnd && iso > rangeStart && iso < rangeEnd;
          const isToday = iso === todayIso;

          const classes = ["cal-day"];
          if (selected || isStart || isEnd) classes.push("cal-selected");
          if (inRange) classes.push("cal-in-range");
          if (isToday) classes.push("cal-today");

          return (
            <button
              key={iso}
              type="button"
              disabled={disabled}
              className={classes.join(" ")}
              aria-pressed={selected}
              onClick={() => onSelect(iso)}
            >
              {day}
            </button>
          );
        })}
      </div>

      <div className="cal-foot">
        <button type="button" className="cal-action" onClick={onClear}>
          Clear
        </button>
        {todayIso && (!minDate || todayIso > minDate) && (
          <button
            type="button"
            className="cal-action"
            onClick={() => onSelect(todayIso)}
          >
            Today
          </button>
        )}
      </div>
    </div>
  );
}
