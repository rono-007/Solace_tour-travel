"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { adminApi } from "./admin-api";
import { useCheckRouteNavigation } from "./admin-context";
import styles from "./admin.module.css";

export default function QuickJumpModal({ open, onClose, navItems = [], staff }) {
  const router = useRouter();
  const checkRouteNavigation = useCheckRouteNavigation();
  const inputRef = useRef(null);

  const perms = useMemo(() => new Set(staff?.permissions || []), [staff]);
  const canReadTours = perms.has("tours:read");
  const canReadDestinations = perms.has("destinations:read");
  const canReadCms = perms.has("cms:read");

  const [query, setQuery] = useState("");
  const [destinations, setDestinations] = useState([]);
  const [pages, setPages] = useState([]);
  const [tours, setTours] = useState([]);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [searchingTours, setSearchingTours] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());

    let active = true;
    setLoadingLookup(true);
    Promise.all([
      canReadDestinations
        ? adminApi("/destinations?limit=50").catch(() => [])
        : Promise.resolve([]),
      canReadCms
        ? adminApi("/cms/documents?kind=page").catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([destList, pageList]) => {
        if (!active) return;
        setDestinations(Array.isArray(destList) ? destList : []);
        setPages(Array.isArray(pageList) ? pageList : []);
      })
      .finally(() => {
        if (active) setLoadingLookup(false);
      });

    return () => {
      active = false;
    };
  }, [open, canReadDestinations, canReadCms]);

  useEffect(() => {
    if (!open || !canReadTours) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setTours([]);
      setSearchingTours(false);
      return;
    }
    let active = true;
    setSearchingTours(true);
    const timer = setTimeout(() => {
      adminApi(`/tours?q=${encodeURIComponent(trimmed)}&limit=10`)
        .then((res) => {
          if (active) setTours(Array.isArray(res) ? res : []);
        })
        .catch(() => {
          if (active) setTours([]);
        })
        .finally(() => {
          if (active) setSearchingTours(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, canReadTours]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    for (const item of navItems) {
      if (!q || item.label.toLowerCase().includes(q)) {
        list.push({
          key: `nav:${item.href}`,
          kind: "Section",
          title: item.label,
          subtitle: item.href,
          href: item.href,
        });
      }
    }

    for (const d of destinations) {
      if (
        !q ||
        (d.name || "").toLowerCase().includes(q) ||
        (d.country || "").toLowerCase().includes(q)
      ) {
        list.push({
          key: `dest:${d.id}`,
          kind: "Destination",
          title: d.name,
          subtitle: [d.country, typeof d.tourCount === "number" ? `${d.tourCount} tours` : null]
            .filter(Boolean)
            .join(" · "),
          href: `/admin/catalogue?destination=${encodeURIComponent(d.id)}`,
        });
      }
    }

    for (const t of tours) {
      const dest = destinations.find((d) => d.id === t.destinationId);
      list.push({
        key: `tour:${t.id}`,
        kind: "Tour",
        title: t.draft?.title || t.title,
        subtitle: `${dest?.name || "Tour"} · ${t.days} days`,
        href: `/admin/catalogue?tour=${encodeURIComponent(t.id)}`,
      });
    }

    for (const p of pages) {
      const title = p.draftTitle || p.title || p.slug;
      if (
        q &&
        (title.toLowerCase().includes(q) || (p.slug || "").toLowerCase().includes(q))
      ) {
        list.push({
          key: `page:${p.id}`,
          kind: "Page",
          title,
          subtitle: p.slug === "home" ? "/" : `/${p.slug}`,
          href: `/admin/pages?id=${encodeURIComponent(p.id)}`,
        });
      }
    }

    return list.slice(0, 14);
  }, [query, navItems, destinations, tours, pages]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results.length]);

  function navigateTo(href) {
    if (!checkRouteNavigation(href)) return;
    onClose();
    router.push(href);
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) =>
        results.length ? (i - 1 + results.length) % results.length : 0,
      );
      return;
    }
    if (e.key === "Enter" && results[activeIndex]) {
      e.preventDefault();
      navigateTo(results[activeIndex].href);
    }
  }

  if (!open) return null;

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Quick studio jump"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modalPanel}
        style={{ maxWidth: 580, padding: 18 }}
        onKeyDown={handleKeyDown}
      >
        <div className={styles.catSearchBox} style={{ marginBottom: 12 }}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#526657"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            className={styles.catSearchInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a destination, tour, page, or studio section..."
            aria-label="Quick jump search"
          />
          <button type="button" className={styles.btnGhost} onClick={onClose}>
            Esc
          </button>
        </div>

        <div className={styles.catDividerList} style={{ maxHeight: "55vh", overflowY: "auto" }}>
          {results.length === 0 ? (
            <div className={styles.listItem} style={{ border: 0 }}>
              {loadingLookup || searchingTours
                ? "Searching studio..."
                : "No matching destinations, tours, or sections."}
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                className={styles.catListRow}
                style={
                  idx === activeIndex ? { background: "var(--pine-soft)" } : undefined
                }
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => navigateTo(item.href)}
              >
                <div className={styles.catRowBody}>
                  <span className={styles.catRowTitle} style={{ fontSize: 16 }}>
                    {item.title}
                  </span>
                  <span className={styles.catRowMeta}>{item.subtitle}</span>
                </div>
                <span className={styles.badge}>{item.kind}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
