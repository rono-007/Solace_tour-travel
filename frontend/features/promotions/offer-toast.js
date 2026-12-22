"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { trackAnalyticsEvent } from "../../lib/analytics.client";
import { useSyncedCatalogue } from "../catalogue/catalogue-sync-provider";

const shownThisLoad = new Set();
const dismissedThisLoad = new Set();

export function isValidPublicOffer(offer) {
  if (!offer || typeof offer !== "object") return false;
  const expiry =
    typeof offer.expiresAt === "number"
      ? offer.expiresAt * 1000
      : Date.parse(offer.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) return false;
  return /^\/tours\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(
    offer.planPath || "",
  );
}

export function getOfferExpiryTimestamp(offer) {
  return typeof offer?.expiresAt === "number"
    ? offer.expiresAt * 1000
    : Date.parse(offer?.expiresAt || "");
}

export function getApprovedBannerUrl(url) {
  if (!url || typeof url !== "string") return null;
  const prefix = process.env.NEXT_PUBLIC_MEDIA_ORIGIN;
  if (
    url.startsWith("/assets/") ||
    url.startsWith("/api/v1/media/") ||
    (prefix && url.startsWith(prefix.replace(/\/$/, "") + "/"))
  ) {
    return url;
  }
  return null;
}

function formatExpiryLabel(expiresAt) {
  const ts =
    typeof expiresAt === "number" ? expiresAt * 1000 : Date.parse(expiresAt || "");
  if (!Number.isFinite(ts)) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export default function OfferToast({ offer: initialOffer }) {
  const synced = useSyncedCatalogue();
  const offer = synced?.offer !== undefined ? synced.offer : initialOffer;
  const [visible, setVisible] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const offerKey = offer ? `${offer.id}-${offer.revision}` : "";

  useEffect(() => {
    setImgFailed(false);
    if (!isValidPublicOffer(offer) || !offerKey) return;
    if (dismissedThisLoad.has(offerKey)) return;

    if (!shownThisLoad.has(offerKey)) {
      shownThisLoad.add(offerKey);

      const parts = offer.planPath.split("/").filter(Boolean);
      trackAnalyticsEvent({
        eventType: "offer_shown",
        categorySlug: parts[1] || undefined,
        destinationSlug: parts[2] || undefined,
        packageSlug: parts[3] || undefined,
        metadata: { revision: offer.revision },
      });
    }

    setVisible(true);
  }, [offer, offerKey]);

  useEffect(() => {
    if (!visible || !offer) return;
    const expiry = getOfferExpiryTimestamp(offer);
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(
      () => setVisible(false),
      Math.max(0, Math.min(expiry - Date.now(), 2147483647)),
    );
    return () => clearTimeout(timer);
  }, [visible, offer]);

  useEffect(() => {
    if (!visible) return;
    function onKeyDown(event) {
      if (event.key === "Escape") {
        dismissBanner();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  function dismissBanner() {
    if (offerKey) {
      dismissedThisLoad.add(offerKey);
    }
    setVisible(false);
  }

  if (!visible || !isValidPublicOffer(offer)) return null;

  const bannerUrl = !imgFailed ? getApprovedBannerUrl(offer.bannerImage?.url) : null;
  const expiryLabel = formatExpiryLabel(offer.expiresAt);

  return (
    <div
      className="offer-flyer-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismissBanner();
      }}
    >
      <aside
        className={bannerUrl ? "offer-toast has-media" : "offer-toast"}
        role="dialog"
        aria-modal="true"
        aria-label="Special travel promotion flyer"
      >
        <button
          type="button"
          className="close offer-flyer-close"
          onClick={dismissBanner}
          aria-label="Close promotion flyer"
        >
          ×
        </button>

        {bannerUrl && (
          <div className="offer-flyer-media">
            <img
              src={bannerUrl}
              alt={offer.bannerImage?.alt || offer.headline}
              onError={() => setImgFailed(true)}
            />
          </div>
        )}

        <div className="offer-flyer-body">
          <p className="offer-flyer-eyebrow">
            <em aria-hidden="true" />
            <span>Seasonal Offer</span>
          </p>
          <h2>{offer.headline}</h2>
          <p className="offer-flyer-copy">{offer.message}</p>

          <div className="offer-flyer-footer">
            <Link
              href={offer.planPath}
              className="offer-flyer-cta"
              onClick={dismissBanner}
            >
              <span>Explore Journey</span>
              <span aria-hidden="true">↗</span>
            </Link>
            {expiryLabel && (
              <span className="offer-flyer-expiry">Until {expiryLabel}</span>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
