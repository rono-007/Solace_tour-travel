"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import CmsReviewModal, { computeCmsRevisionDiff } from "./cms-review-modal";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import styles from "./admin.module.css";

function getPendingTourNonSeoFields(raw) {
  if (!raw || raw.status !== "published" || !raw.draft || typeof raw.draft !== "object") {
    return [];
  }
  const trackedKeys = [
    ["title", "Title"],
    ["slug", "Slug"],
    ["tagline", "Tagline"],
    ["description", "Description"],
    ["days", "Days"],
    ["nights", "Nights"],
    ["itinerary", "Itinerary"],
    ["inclusions", "Inclusions"],
    ["exclusions", "Exclusions"],
    ["coverImageUrl", "Cover image"],
    ["gallery", "Gallery"],
    ["minPax", "Min travellers"],
    ["maxPax", "Max travellers"],
    ["minDeparturePax", "Min departure size"],
  ];
  const changed = [];
  for (const [key, label] of trackedKeys) {
    if (
      raw.draft[key] !== undefined &&
      JSON.stringify(raw.draft[key]) !== JSON.stringify(raw[key])
    ) {
      changed.push(label);
    }
  }
  return changed;
}

export default function SeoPanel({ staff }) {
  const perms = new Set(staff?.permissions || []);
  const canCmsRead = perms.has("cms:read");
  const canCmsWrite = perms.has("cms:write");
  const canCmsPublish = perms.has("cms:publish");
  const canToursRead = perms.has("tours:read");
  const canToursWrite = perms.has("tours:write");
  const canToursPublish = perms.has("tours:publish");

  const [scope, setScope] = useState("pages"); // "pages" | "tours"
  const [pages, setPages] = useState([]);
  const [tours, setTours] = useState([]);
  const [redirectsCount, setRedirectsCount] = useState(0);
  const [selected, setSelected] = useState(null); // { kind, id, title, slug, draftTitle, draftSlug, version, status, raw }
  const [seo, setSeo] = useState({ ...EMPTY_SEO });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAll(preferredScope = scope, preferredId = selected?.id, preserveBanner = false) {
    setLoading(true);
    setError("");
    if (!preserveBanner) {
      setNotice("");
    }
    try {
      const [pageList, tourList, redirectList] = await Promise.all([
        canCmsRead ? adminApi("/cms/documents?kind=page").catch(() => []) : [],
        canToursRead ? adminApi("/tours?limit=100").catch(() => []) : [],
        canCmsRead ? adminApi("/cms/redirects").catch(() => []) : [],
      ]);

      const safePages = Array.isArray(pageList) ? pageList : [];
      const safeTours = Array.isArray(tourList) ? tourList : [];
      setPages(safePages);
      setTours(safeTours);
      setRedirectsCount(Array.isArray(redirectList) ? redirectList.length : 0);

      const pool = preferredScope === "tours" ? safeTours : safePages;
      const target =
        pool.find((x) => x.id === preferredId) || pool[0] || null;
      if (target) {
        await selectItem(preferredScope, target.id, true);
      } else {
        setSelected(null);
      }
    } catch (e) {
      setError(e.message || "Failed to load SEO records.");
    } finally {
      setLoading(false);
    }
  }

  async function selectItem(kind, id, keepMessages = false) {
    setError("");
    if (!keepMessages) {
      setNotice("");
      setPendingRevalidate(null);
    }
    try {
      if (kind === "pages") {
        const detail = await adminApi(`/cms/documents/${id}`);
        const source = detail.draft || detail.published || {};
        setSelected({
          kind: "pages",
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
          draftTitle: detail.draftTitle || detail.title,
          draftSlug: detail.draftSlug || detail.slug,
          version: detail.version,
          status: detail.status,
          raw: detail,
        });
        setSeo({ ...EMPTY_SEO, ...(source.seo || {}) });
      } else {
        const detail = await adminApi(`/tours/${id}`);
        const source = detail.draft ? { ...detail, ...detail.draft } : detail;
        setSelected({
          kind: "tours",
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
          draftTitle: source.title || detail.title,
          draftSlug: source.slug || detail.slug,
          version: detail.version,
          status: detail.status,
          raw: detail,
        });
        setSeo({ ...EMPTY_SEO, ...(source.seo || {}) });
      }
    } catch (e) {
      setError(e.message || "Could not load SEO details.");
    }
  }

  useEffect(() => {
    loadAll("pages", null);
  }, []);

  const pageLiveSnapshot =
    selected?.kind === "pages"
      ? {
          exists: selected.raw.status === "published" && Boolean(selected.raw.published),
          title: selected.raw.title,
          slug: selected.raw.slug,
          sections: selected.raw.published?.content?.sections || [],
          seo: selected.raw.published?.seo || {},
        }
      : { exists: false };

  const pageDraftSnapshot =
    selected?.kind === "pages"
      ? {
          title: selected.draftTitle || selected.title,
          slug: selected.draftSlug || selected.slug,
          createRedirectOnSlugChange:
            selected.raw.draft?.createRedirectOnSlugChange ?? true,
          sections: (selected.raw.draft || selected.raw.published)?.content?.sections || [],
          seo,
        }
      : {};

  const pageDiff =
    selected?.kind === "pages"
      ? computeCmsRevisionDiff(pageLiveSnapshot, pageDraftSnapshot)
      : null;

  const tourPendingFields =
    selected?.kind === "tours" ? getPendingTourNonSeoFields(selected.raw) : [];

  const hasPendingNonSeoEdits =
    selected?.kind === "pages"
      ? Boolean(pageDiff?.hasNonSeoChanges)
      : tourPendingFields.length > 0;

  const publishActionLabel = hasPendingNonSeoEdits
    ? selected?.kind === "pages"
      ? "Publish page revision"
      : "Publish tour revision"
    : "Publish SEO";

  async function saveSeo(publishLive = false) {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    setPendingRevalidate(null);
    try {
      if (selected.kind === "pages") {
        const source = selected.raw.draft || selected.raw.published || {};
        const draftSlug = selected.draftSlug || selected.slug;
        const draftTitle = selected.draftTitle || selected.title;
        const saved = await adminApi(`/cms/documents/${selected.id}`, {
          method: "PUT",
          body: {
            version: selected.version,
            title: draftTitle,
            slug: draftSlug,
            createRedirectOnSlugChange:
              selected.raw.draft?.createRedirectOnSlugChange ?? true,
            content: source.content || { schemaVersion: 1, sections: [] },
            seo,
            summary: publishLive
              ? hasPendingNonSeoEdits
                ? "Published page revision from SEO Studio"
                : "Updated SEO & published"
              : "Updated SEO draft",
          },
        });
        if (publishLive && canCmsPublish) {
          await adminApi(`/cms/documents/${selected.id}/publish`, {
            method: "POST",
            body: { version: saved.version },
          });
          const publicPath = draftSlug === "home" ? "/" : `/${draftSlug}`;
          const revalOpts = {
            scope: "cms_page",
            slug: draftSlug,
            previousSlug: selected.raw.slug !== draftSlug ? selected.raw.slug : undefined,
            path: publicPath,
          };
          const reval = await triggerFrontendRevalidate(revalOpts);
          setReviewOpen(false);
          if (reval.ok) {
            setNotice(
              hasPendingNonSeoEdits
                ? "Page revision (including SEO) published live."
                : "Page SEO published live.",
            );
          } else {
            setPendingRevalidate({
              options: revalOpts,
              error: reval.error,
              label: "Published · refresh pending",
            });
            setNotice("Published · refresh pending");
          }
          await loadAll("pages", selected.id, true);
        } else {
          setNotice("Page SEO saved as draft.");
          await loadAll("pages", selected.id, true);
        }
      } else {
        const isLive = selected.status === "published";
        await adminApi(`/tours/${selected.id}`, {
          method: "PATCH",
          body: {
            version: selected.version,
            seo,
            saveAsDraft: isLive && !publishLive,
            revisionSummary: publishLive ? "Updated tour SEO live" : "Saved tour SEO draft",
          },
        });
        if (publishLive && canToursPublish) {
          await adminApi(`/tours/${selected.id}/publish`, { method: "POST" });
          const revalOpts = { scope: "catalogue", path: "/" };
          const reval = await triggerFrontendRevalidate(revalOpts);
          if (reval.ok) {
            setNotice("Tour SEO published live.");
          } else {
            setPendingRevalidate({
              options: revalOpts,
              error: reval.error,
              label: "Published · refresh pending",
            });
            setNotice("Published · refresh pending");
          }
        } else {
          setNotice(
            isLive
              ? "Tour SEO staged as draft without changing live page."
              : "Tour SEO saved as draft.",
          );
        }
        await loadAll("tours", selected.id, true);
      }
    } catch (e) {
      setError(
        e.status === 409
          ? "Version conflict detected. Reloading latest record may be needed."
          : e.message || "Failed to save SEO.",
      );
    } finally {
      setBusy(false);
    }
  }

  function handlePublishClick() {
    if (!selected) return;
    if (selected.kind === "pages" && hasPendingNonSeoEdits) {
      setReviewOpen(true);
      return;
    }
    saveSeo(true);
  }

  const activeList = scope === "tours" ? tours : pages;
  const snippetTitle = seo.seoTitle || selected?.draftTitle || selected?.title || "Solace Tours and Travels";
  const snippetDesc =
    seo.metaDescription ||
    "Add a concise meta description (120–160 characters) to improve search click-through.";
  const displaySlug = selected?.draftSlug || selected?.slug || "";
  const snippetPath =
    seo.canonicalUrl ||
    (selected
      ? selected.kind === "pages"
        ? displaySlug === "home"
          ? "/"
          : `/${displaySlug}`
        : `/tours/.../${displaySlug}`
      : "/");

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>SEO & Search Visibility</h1>
          <p className={styles.panelSub}>
            Manage titles, meta descriptions, canonicals, social cards, and structured data in one place.
          </p>
        </div>
        <Link href="/admin/settings" className={styles.btnSecondary}>
          URL Redirects ({redirectsCount})
        </Link>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Published live and frontend cache refreshed.");
        }}
      />

      <div className={styles.statGrid}>
        <div className={styles.statBox}>
          <small>CMS Pages</small>
          <strong>{pages.length}</strong>
        </div>
        <div className={styles.statBox}>
          <small>Tour Packages</small>
          <strong>{tours.length}</strong>
        </div>
        <div className={styles.statBox}>
          <small>Active Redirects</small>
          <strong>{redirectsCount}</strong>
        </div>
        <div className={styles.statBox}>
          <small>Indexing Status</small>
          <strong style={{ fontSize: 18 }}>
            {selected ? (seo.noindex ? "Noindex" : "Indexable") : "—"}
          </strong>
        </div>
      </div>

      <div className={styles.splitLayout}>
        <div className={styles.card}>
          <div className={styles.tabBar} style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={
                scope === "pages" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn
              }
              onClick={() => {
                setScope("pages");
                if (pages[0]) selectItem("pages", pages[0].id);
                else setSelected(null);
              }}
            >
              Pages ({pages.length})
            </button>
            <button
              type="button"
              className={
                scope === "tours" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn
              }
              onClick={() => {
                setScope("tours");
                if (tours[0]) selectItem("tours", tours[0].id);
                else setSelected(null);
              }}
            >
              Tours ({tours.length})
            </button>
          </div>

          {loading ? (
            <p className={styles.panelSub}>Loading records...</p>
          ) : (
            <div className={styles.listStack}>
              {activeList.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      isSelected
                        ? `${styles.listItem} ${styles.listItemActive}`
                        : styles.listItem
                    }
                    onClick={() => selectItem(scope, item.id)}
                  >
                    <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                      <strong>{item.draftTitle || item.title}</strong>
                      <span
                        className={
                          item.status === "published" ? styles.badgeLive : styles.badgeDraft
                        }
                      >
                        {item.status}
                      </span>
                    </div>
                    <small>
                      /{item.slug === "home" ? "" : item.slug}
                      {item.hasUnpublishedChanges ? " · Staged draft" : ""}
                    </small>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className={styles.formGrid}>
          {/* Live Search Snippet Preview */}
          <div className={styles.card}>
            <small className={styles.snippetEyebrow}>Search Result Preview</small>
            <div className={styles.snippetBox}>
              <div className={styles.snippetUrl}>solace.in{snippetPath}</div>
              <div className={styles.snippetTitle}>{snippetTitle}</div>
              <div className={styles.snippetDesc}>{snippetDesc}</div>
            </div>
          </div>

          <div className={styles.card}>
            {!selected ? (
              <p className={styles.panelSub}>Select a page or tour to edit its SEO metadata.</p>
            ) : (
              <div className={styles.formGrid}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2 style={{ margin: 0 }}>{selected.draftTitle || selected.title}</h2>
                    <small className={styles.panelSub}>
                      /{selected.slug === "home" ? "" : selected.slug}
                      {selected.draftSlug && selected.draftSlug !== selected.slug
                        ? ` → Draft: /${selected.draftSlug}`
                        : ""}{" "}
                      · v{selected.version}
                    </small>
                  </div>
                  <div className={styles.btnRow}>
                    {selected.kind === "pages" && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={busy}
                        onClick={() => setReviewOpen(true)}
                      >
                        Review changes
                      </button>
                    )}
                    {((selected.kind === "pages" && canCmsWrite) ||
                      (selected.kind === "tours" && canToursWrite)) && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={busy}
                        onClick={() => saveSeo(false)}
                      >
                        Save Draft
                      </button>
                    )}
                    {((selected.kind === "pages" && canCmsPublish) ||
                      (selected.kind === "tours" && canToursPublish)) && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={busy}
                        onClick={handlePublishClick}
                      >
                        {publishActionLabel}
                      </button>
                    )}
                  </div>
                </div>

                {hasPendingNonSeoEdits && (
                  <div className={styles.alertWarn}>
                    <strong>Unpublished content changes exist in this draft.</strong>
                    <div style={{ fontSize: "0.85rem", marginTop: 4 }}>
                      {selected.kind === "pages"
                        ? `Publishing will also publish pending page edits (${[
                            pageDiff?.titleChanged ? "title" : "",
                            pageDiff?.slugChanged ? "URL/redirect" : "",
                            pageDiff?.sectionChanges.length
                              ? `${pageDiff.sectionChanges.length} section change(s)`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(", ")}). Review changes before publishing.`
                        : `Publishing will also publish pending tour draft changes: ${tourPendingFields.join(", ")}. Save Draft keeps your live tour untouched.`}
                    </div>
                  </div>
                )}

                <SeoFieldsEditor
                  value={seo}
                  showStructuredData={selected.kind === "pages"}
                  onPickOgImage={() => setPickerOpen(true)}
                  onChange={setSeo}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {selected?.kind === "pages" && (
        <CmsReviewModal
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          onConfirmPublish={() => saveSeo(true)}
          busy={busy}
          actionLabel={publishActionLabel}
          live={pageLiveSnapshot}
          draft={pageDraftSnapshot}
        />
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(media) =>
          setSeo((prev) => ({
            ...prev,
            ogImageMediaId: media.id,
            ogImageUrl: media.url,
          }))
        }
      />
    </div>
  );
}
