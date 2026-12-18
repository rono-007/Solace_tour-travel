const KNOWN_VARIANTS = new Set([
  "pacing",
  "quotes",
  "stays",
  "hotels",
  "planner",
  "domestic",
  "international",
  "honeymoon",
  "group",
  "family",
  "flights",
  "brief",
  "route",
  "compass",
  "orientation",
]);

/**
 * Unified bespoke two-tone luxury travel emblems on a strict 24x24 grid.
 * Uses deep forest ink (#173d32) + burnished bronze (#9c691c) on light surfaces,
 * and warm ivory (#faf9f5) + champagne gold (#f4dfb4) on dark surfaces.
 */
export default function SolaceEmblem({
  variant,
  tone = "light",
  className = "",
}) {
  const accent = tone === "dark" ? "#f4dfb4" : "#9c691c";
  const fillOpacity = tone === "dark" ? "0.22" : "0.18";
  const resolved = KNOWN_VARIANTS.has(variant) ? variant : "compass";

  return (
    <svg
      className={className || undefined}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {resolved === "pacing" && (
        <>
          <path
            d="M6.5 16a5.5 5.5 0 0 1 11 0Z"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M12 5.25v2" stroke={accent} />
          <path d="M6.35 7.6l1.4 1.4" stroke={accent} />
          <path d="M17.65 7.6l-1.4 1.4" stroke={accent} />
          <path d="M3.5 16h17" />
          <path d="M5.5 19.25c2.2-.9 4.3.7 6.5 0s4.3-.9 6.5 0" />
        </>
      )}

      {resolved === "quotes" && (
        <>
          <path d="M7.5 3.75H14l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7.5A1.5 1.5 0 0 1 6 19.25V5.25a1.5 1.5 0 0 1 1.5-1.5Z" />
          <path
            d="M14 3.75v4.5h4.5Z"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M9 10.5h3.5" />
          <path d="M9.25 14.75l1.75 1.75 3.75-3.75" stroke={accent} />
        </>
      )}

      {(resolved === "stays" || resolved === "hotels") && (
        <>
          <path d="M3.75 11L12 4.5 20.25 11" />
          <path d="M6.25 9.25V19.5h11.5V9.25" />
          <path
            d="M9.75 19.5v-4.75a2.25 2.25 0 0 1 4.5 0v4.75Z"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M4.5 19.5h15" />
        </>
      )}

      {resolved === "planner" && (
        <>
          <path
            d="M4.5 11.75c0-3.9 3.35-7 7.5-7s7.5 3.1 7.5 7-3.35 7-7.5 7c-1.2 0-2.35-.25-3.35-.7L4.75 19.5l1.1-3.45c-.85-1.2-1.35-2.7-1.35-4.3Z"
            fill={accent}
            fillOpacity="0.1"
          />
          <circle cx="9" cy="11.75" r="0.85" fill={accent} stroke={accent} />
          <circle cx="12" cy="11.75" r="0.85" fill={accent} stroke={accent} />
          <circle cx="15" cy="11.75" r="0.85" fill={accent} stroke={accent} />
        </>
      )}

      {resolved === "domestic" && (
        <>
          <path
            d="M3.75 17.5L9.25 8l3.5 5.5 2.75-3.75 4.75 7.75Z"
            fill={accent}
            fillOpacity="0.12"
          />
          <path d="M3.75 17.5L9.25 8l3.5 5.5 2.75-3.75 4.75 7.75" />
          <circle
            cx="16.5"
            cy="6.25"
            r="1.75"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M4.5 19.75c4-.9 7.2.6 11 .15 1.5-.18 2.8-.5 4-.9" />
        </>
      )}

      {resolved === "international" && (
        <>
          <circle cx="12" cy="12" r="8.25" />
          <ellipse cx="12" cy="12" rx="3.75" ry="8.25" />
          <path d="M4.25 12h15.5" />
          <path
            d="M5.75 7.75c3.5 1.3 9 1.3 12.5 0"
            stroke={accent}
          />
          <circle
            cx="16.75"
            cy="6.75"
            r="1.15"
            fill={accent}
            stroke={accent}
          />
        </>
      )}

      {resolved === "honeymoon" && (
        <>
          <circle cx="9.25" cy="12" r="4.75" />
          <circle
            cx="14.75"
            cy="12"
            r="4.75"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M12 8.75a4.75 4.75 0 0 1 0 6.5" />
        </>
      )}

      {resolved === "group" && (
        <>
          <circle
            cx="12"
            cy="8"
            r="2.25"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <circle cx="6.25" cy="9.75" r="1.75" />
          <circle cx="17.75" cy="9.75" r="1.75" />
          <path
            d="M8 18.75v-1a4 4 0 0 1 8 0v1"
            stroke={accent}
          />
          <path d="M3.75 18.25v-.75a2.75 2.75 0 0 1 3.75-2.55" />
          <path d="M20.25 18.25v-.75a2.75 2.75 0 0 0-3.75-2.55" />
        </>
      )}

      {resolved === "family" && (
        <>
          <path d="M4 10.75L12 4.5l8 6.25" stroke={accent} />
          <circle cx="9.25" cy="12" r="1.85" />
          <circle
            cx="15.25"
            cy="13.25"
            r="1.4"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M6.25 19v-1a3 3 0 0 1 6 0v1" />
          <path d="M13 19v-.75a2.25 2.25 0 0 1 4.5 0V19" stroke={accent} />
        </>
      )}

      {resolved === "flights" && (
        <>
          <path
            d="M4 16.5c4.5-6.5 11.25-9 16.25-8.5-2 3.25-5.75 5.75-10.75 6.75l-1.5 3.5-2-1.5L4 16.5Z"
            fill={accent}
            fillOpacity={fillOpacity}
          />
          <path d="M11.5 10.75l4-5.5 2.25.5-2.5 5" stroke={accent} />
          <path d="M4.5 19.75c5.25-.4 10.25-1.9 14.75-4.75" stroke={accent} />
        </>
      )}

      {resolved === "brief" && (
        <>
          <rect x="4.5" y="5.75" width="15" height="14" rx="2.25" />
          <path d="M8.25 3.75v3.25" stroke={accent} />
          <path d="M15.75 3.75v3.25" stroke={accent} />
          <path d="M4.5 10.25h15" />
          <circle
            cx="12"
            cy="14.75"
            r="1.75"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
        </>
      )}

      {(resolved === "route" || resolved === "compass") && (
        <>
          <circle cx="12" cy="12" r="8.25" />
          <path
            d="M15.5 8.5l-2.1 5.6-5.6 2.1 2.1-5.6 5.6-2.1Z"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <circle cx="12" cy="12" r="0.85" fill="currentColor" stroke="none" />
        </>
      )}

      {resolved === "orientation" && (
        <>
          <path d="M5.75 19.5V11a6.25 6.25 0 0 1 12.5 0v8.5" />
          <path
            d="M8.25 14.5c2.4-1.35 5.1-1.35 7.5 0"
            stroke={accent}
          />
          <circle
            cx="12"
            cy="9.25"
            r="1.5"
            fill={accent}
            fillOpacity={fillOpacity}
            stroke={accent}
          />
          <path d="M4.25 19.5h15.5" />
        </>
      )}
    </svg>
  );
}
