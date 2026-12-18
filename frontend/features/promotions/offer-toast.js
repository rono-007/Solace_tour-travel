"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { trackAnalyticsEvent } from "../../lib/analytics.client";
const shown = new Set();
export default function OfferToast({ offer }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!offer) return;
    const expiry =
      typeof offer.expiresAt === "number"
        ? offer.expiresAt * 1000
        : Date.parse(offer.expiresAt);
    if (
      !Number.isFinite(expiry) ||
      expiry <= Date.now() ||
      !/^\/tours\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(offer.planPath)
    )
      return;
    const key = `solace-offer-${offer.id}-${offer.revision}`;
    if (shown.has(key)) return;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "shown");
    } catch {}
    shown.add(key);
    setVisible(true);
    const parts = offer.planPath.split("/").filter(Boolean);
    trackAnalyticsEvent({
      eventType: "offer_shown",
      categorySlug: parts[1] || undefined,
      destinationSlug: parts[2] || undefined,
      packageSlug: parts[3] || undefined,
      metadata: { revision: offer.revision },
    });
  }, [offer]);
  useEffect(() => {
    if (!visible || !offer) return;
    const expiry =
      typeof offer.expiresAt === "number"
        ? offer.expiresAt * 1000
        : Date.parse(offer.expiresAt);
    const timer = setTimeout(
      () => setVisible(false),
      Math.min(expiry - Date.now(), 2147483647),
    );
    return () => clearTimeout(timer);
  }, [visible, offer]);
  if (!visible) return null;
  return (
    <aside className="offer-toast" aria-live="polite">
      <button
        className="close"
        onClick={() => setVisible(false)}
        aria-label="Dismiss special package"
      >
        ×
      </button>
      <strong>{offer.headline}</strong>
      <p>{offer.message}</p>
      <Link href={offer.planPath}>View package ↗</Link>
    </aside>
  );
}
