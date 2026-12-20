"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import MediaPickerModal from "./media-picker";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import styles from "./admin.module.css";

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
  const [selected, setSelected] = useState(null); // { kind, id, title, slug, version, status, raw }
  const [seo, setSeo] = useState({ ...EMPTY_SEO });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAll(preferredScope = scope, preferredId = selected?.id) {
    setLoading(true);
    setError("");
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
        await selectItem(preferredScope, target.id);
      } else {
        setSelected(null);
      }
    } catch (e) {
      setError(e.message || "Failed to load SEO records.");
    } finally {
      setLoading(false);
    }
  }

  async function selectItem(kind, id) {
    setError("");
    setNotice("");
    try {
      if (kind === "pages") {
        const detail = await adminApi(`/cms/documents/${id}`);
        const source = detail.draft || detail.published || {};
        setSelected({
          kind: "pages",
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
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
          title: source.title || detail.title,
          slug: source.slug || detail.slug,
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

  async function saveSeo(publishLive = false) {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (selected.kind === "pages") {
        const source = selected.raw.draft || selected.raw.published || {};
        const saved = await adminApi(`/cms/documents/${selected.id}`, {
          method: "PUT",
          body: {
            version: selected.version,
            title: selected.title,
            slug: selected.slug,
            createRedirectOnSlugChange: false,
            content: source.content || { schemaVersion: 1, sections: [] },
            seo,
            summary: publishLive ? "Updated SEO & published" : "Updated SEO draft",
          },
        });
        if (publishLive && canCmsPublish) {
          await adminApi(`/cms/documents/${selected.id}/publish`, {
            method: "POST",
            body: { version: saved.version },
          });
          await triggerFrontendRevalidate(
            selected.slug === "home" ? "/" : `/${selected.slug}`,
          );
          setNotice("Page SEO published live.");
        } else {
          setNotice("Page SEO saved as draft.");
        }
        await loadAll("pages", selected.id);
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
          await triggerFrontendRevalidate("/");
          setNotice("Tour SEO published live.");
        } else {
          setNotice(
            isLive
              ? "Tour SEO staged as draft without changing live page."
              : "Tour SEO saved as draft.",
          );
        }
        await loadAll("tours", selected.id);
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

  const activeList = scope === "tours" ? tours : pages;
  const snippetTitle = seo.seoTitle || selected?.title || "Solace Tours and Travels";
  const snippetDesc =
    seo.metaDescription ||
    "Add a concise meta description (120–160 characters) to improve search click-through.";
  const snippetPath =
    seo.canonicalUrl ||
    (selected
      ? selected.kind === "pages"
        ? selected.slug === "home"
          ? "/"
          : `/${selected.slug}`
        : `/tours/.../${selected.slug}`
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
                      <strong>{item.title}</strong>
                      <span
                        className={
                          item.status === "published" ? styles.badgeLive : styles.badgeDraft
                        }
                      >
                        {item.status}
                      </span>
                    </div>
                    <small>/{item.slug === "home" ? "" : item.slug}</small>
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
                    <h2 style={{ margin: 0 }}>{selected.title}</h2>
                    <small className={styles.panelSub}>
                      /{selected.slug === "home" ? "" : selected.slug} · v{selected.version}
                    </small>
                  </div>
                  <div className={styles.btnRow}>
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
                        onClick={() => saveSeo(true)}
                      >
                        Publish SEO
                      </button>
                    )}
                  </div>
                </div>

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
