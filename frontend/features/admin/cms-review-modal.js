"use client";

import { computeCmsRevisionDiff, extractCmsImages } from "../../lib/cms-diff";
import styles from "./admin.module.css";

export { computeCmsRevisionDiff, extractCmsImages };

export default function CmsReviewModal({
  open,
  onClose,
  onConfirmPublish,
  busy = false,
  actionLabel = "Publish Live",
  live = {},
  draft = {},
}) {
  if (!open) return null;

  const diff = computeCmsRevisionDiff(live, draft);
  const liveUrl = live?.slug === "home" ? "/" : `/${live?.slug || ""}`;
  const draftUrl = draft?.slug === "home" ? "/" : `/${draft?.slug || ""}`;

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
                ? "Compare currently live public values against your draft revision."
                : "First publication for this page. All draft sections and metadata will go live."}
            </p>
          </div>
          <button type="button" className={styles.btnSecondary} onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>

        <div className={styles.formGrid} style={{ maxHeight: "65vh", overflowY: "auto", paddingRight: 4 }}>
          {diff.slugChanged && (
            <div className={styles.alertWarn}>
              <strong>
                {diff.redirectPreview
                  ? `301 Redirect will go live: ${diff.redirectPreview.fromPath} → ${diff.redirectPreview.toPath}`
                  : `Public URL change without redirect: ${liveUrl} → ${draftUrl}`}
              </strong>
              <div style={{ fontSize: "0.85rem", marginTop: 4 }}>
                {diff.redirectPreview
                  ? "Visitors opening the previous URL will automatically be redirected after publish."
                  : "Enable automatic redirect before publishing if visitors have bookmarked the previous URL."}
              </div>
            </div>
          )}

          {/* Identity side-by-side */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Title & URL</h3>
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
                <small className={diff.titleChanged || diff.slugChanged ? styles.badgeDraft : styles.badgeLive}>
                  Draft to Publish
                </small>
                <div style={{ marginTop: 6 }}>
                  <strong>{diff.draftTitle || "Untitled"}</strong>
                  <div style={{ color: "#64748b", fontSize: "0.85rem" }}>{draftUrl}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Sections diff */}
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Page Sections ({diff.sectionChanges.length} changes)</h3>
            {diff.sectionChanges.length === 0 ? (
              <p className={styles.panelSub}>No section layout or content changes since the live revision.</p>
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
            <h3 style={{ marginTop: 0 }}>Images & Media ({diff.imageChanges.length} changes)</h3>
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
            <h3 style={{ marginTop: 0 }}>SEO & Metadata ({diff.seoChanges.length} changes)</h3>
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
          <button type="button" className={styles.btnSecondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={onConfirmPublish}
            disabled={busy}
          >
            {busy ? "Publishing..." : actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
