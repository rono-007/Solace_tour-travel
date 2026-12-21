"use client";

import {
  computeCmsRevisionDiff,
  computeTourRevisionDiff,
  extractCmsImages,
} from "../../lib/cms-diff";
import styles from "./admin.module.css";

export { computeCmsRevisionDiff, computeTourRevisionDiff, extractCmsImages };

export default function CmsReviewModal({
  open,
  onClose,
  onConfirmPublish,
  kind = "pages",
  canPublish = true,
  busy = false,
  actionLabel = "Publish Live",
  live = {},
  draft = {},
  lookups = {},
}) {
  if (!open) return null;

  const isTour = kind === "tours";
  const diff = isTour
    ? computeTourRevisionDiff(live, draft, lookups)
    : computeCmsRevisionDiff(live, draft);

  const formatPublicPath = (slug) => {
    if (!slug) return isTour ? "/tours/..." : "/";
    if (isTour) return `/tours/.../${slug}`;
    return slug === "home" ? "/" : `/${slug}`;
  };

  const liveUrl = live?.publicPath || formatPublicPath(live?.slug);
  const draftUrl = draft?.publicPath || formatPublicPath(draft?.slug);
  const permLabel = isTour ? "tours:publish" : "cms:publish";

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Review changes before publishing"
    >
      <div className={styles.modalPanel} style={{ maxWidth: 880 }}>
        <div className={styles.panelHeader} style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0 }}>Review Changes Before Publishing</h2>
            <p className={styles.panelSub}>
              {diff.hasLive
                ? `Compare currently live ${isTour ? "tour package" : "page"} values against your staged draft.`
                : `First live publication for this ${isTour ? "tour package" : "page"}. All draft content and SEO metadata will go live.`}
            </p>
          </div>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
            disabled={busy}
          >
            Close
          </button>
        </div>

        <div
          className={styles.formGrid}
          style={{ maxHeight: "65vh", overflowY: "auto", paddingRight: 4 }}
        >
          {diff.slugChanged && (
            <div className={styles.alertWarn}>
              <strong>
                {diff.redirectPreview
                  ? `301 Redirect will go live: ${diff.redirectPreview.fromPath} → ${diff.redirectPreview.toPath}`
                  : `Public URL change: ${liveUrl} → ${draftUrl}`}
              </strong>
              <div style={{ fontSize: "0.85rem", marginTop: 4 }}>
                {diff.redirectPreview
                  ? "Visitors opening the previous URL will automatically be redirected after publish."
                  : isTour
                    ? "Changing the tour slug updates the package URL immediately when published."
                    : "Enable automatic redirect before publishing if visitors have bookmarked the previous URL."}
              </div>
            </div>
          )}

          {/* Identity side-by-side */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Title &amp; URL</h3>
            <div className={styles.row2}>
              <div>
                <small className={styles.badge}>Currently Live</small>
                <div style={{ marginTop: 6 }}>
                  <strong>{diff.hasLive ? diff.liveTitle : "Not published yet"}</strong>
                  <div style={{ color: "#64748b", fontSize: "0.85rem" }}>
                    {diff.hasLive ? liveUrl : "—"}
                  </div>
                </div>
              </div>
              <div>
                <small
                  className={
                    diff.titleChanged || diff.slugChanged
                      ? styles.badgeDraft
                      : styles.badgeLive
                  }
                >
                  Draft to Publish
                </small>
                <div style={{ marginTop: 6 }}>
                  <strong>{diff.draftTitle || "Untitled"}</strong>
                  <div style={{ color: "#64748b", fontSize: "0.85rem" }}>{draftUrl}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Content / Sections or Itinerary diff */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>
              {isTour
                ? `Tour Details & Itinerary (${diff.sectionChanges.length} changes)`
                : `Page Sections (${diff.sectionChanges.length} changes)`}
            </h3>
            {diff.sectionChanges.length === 0 ? (
              <p className={styles.panelSub}>
                {isTour
                  ? "No itinerary, duration, or catalogue detail changes since live."
                  : "No section layout or content changes since the live revision."}
              </p>
            ) : (
              <div className={styles.listStack}>
                {diff.sectionChanges.map((item, idx) => (
                  <div key={idx} className={styles.listItem}>
                    <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                      <strong>{item.label}</strong>
                      <span className={styles.badge}>{item.kind}</span>
                    </div>
                    <small>{item.detail}</small>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Images diff */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Images &amp; Media ({diff.imageChanges.length} changes)</h3>
            {diff.imageChanges.length === 0 ? (
              <p className={styles.panelSub}>No image changes detected.</p>
            ) : (
              <div className={styles.listStack}>
                {diff.imageChanges.map((img, idx) => (
                  <div key={idx} className={styles.listItem}>
                    <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                      <strong>{img.label}</strong>
                      <span className={styles.badge}>{img.kind}</span>
                    </div>
                    <small style={{ wordBreak: "break-all" }}>{img.url}</small>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SEO diff */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>SEO &amp; Metadata ({diff.seoChanges.length} changes)</h3>
            {diff.seoChanges.length === 0 ? (
              <p className={styles.panelSub}>No SEO field changes detected.</p>
            ) : (
              <div className={styles.listStack}>
                {diff.seoChanges.map((entry) => (
                  <div key={entry.field} className={styles.listItem}>
                    <strong>{entry.label}</strong>
                    <div className={styles.row2} style={{ marginTop: 4 }}>
                      <small>Live: {entry.before}</small>
                      <small>Draft: {entry.after}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className={styles.btnRow} style={{ justifyContent: "flex-end", marginTop: 16 }}>
          {!canPublish && (
            <span className={styles.badgeDraft} style={{ marginRight: "auto" }}>
              Publish permission ({permLabel}) required to publish live
            </span>
          )}
          <button type="button" className={styles.btnSecondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {canPublish && (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={onConfirmPublish}
              disabled={busy}
            >
              {busy ? "Publishing..." : actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
