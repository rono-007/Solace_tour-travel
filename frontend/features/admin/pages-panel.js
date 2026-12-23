"use client";

import { useEffect, useRef, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import { buildPublicPageFallback } from "../../lib/seo-metadata";
import CmsReviewModal from "./cms-review-modal";
import LiveSectionPreview from "./live-preview";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SectionEditor, {
  createDefaultSection,
  SECTION_TYPE_OPTIONS,
} from "./section-editor";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import styles from "./admin.module.css";

const DEFAULT_RESERVED_SLUGS = [
  "admin",
  "api",
  "tours",
  "travel-guides",
  "enquire",
  "sitemap.xml",
  "robots.txt",
  "favicon.ico",
  "assets",
  "_next",
];

const BUILT_IN_SLUGS = new Set(["home", "flights", "hotels"]);

function formatEpochTimestamp(epochSeconds) {
  if (typeof epochSeconds !== "number" || !Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return "";
  }
  return new Date(epochSeconds * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function PagesPanel({ staff, initialPageId = "", siteUrl = "https://solacetour.in" }) {
  const perms = new Set(staff?.permissions || []);
  const canWrite = perms.has("cms:write");
  const canPublish = perms.has("cms:publish");

  const [docs, setDocs] = useState([]);
  const [reservedSlugs, setReservedSlugs] = useState(DEFAULT_RESERVED_SLUGS);
  const [previewDestinations, setPreviewDestinations] = useState([]);
  const [previewCategories, setPreviewCategories] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [doc, setDoc] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [createRedirectOnSlugChange, setCreateRedirectOnSlugChange] = useState(true);
  const [sections, setSections] = useState([]);
  const [seo, setSeo] = useState({ ...EMPTY_SEO });
  const [summary, setSummary] = useState("");
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [editorTab, setEditorTab] = useState("sections");
  const [pagesDrawerOpen, setPagesDrawerOpen] = useState(false);
  const [mobileView, setMobileView] = useState("edit"); // "edit" | "preview"
  const [previewMode, setPreviewMode] = useState("unsaved"); // "unsaved" | "saved-site"
  const [viewport, setViewport] = useState("desktop");
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [newSectionType, setNewSectionType] = useState("richText");
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newPageSlug, setNewPageSlug] = useState("");
  const [newPageTitle, setNewPageTitle] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [mediaCallback, setMediaCallback] = useState(null);

  const editorMainRef = useRef(null);
  const scrollByViewRef = useRef({ edit: 0, preview: 0 });

  useAdminBreadcrumb("Pages", doc ? doc.draftTitle || doc.title : "");

  function focusFirstFieldInEditor() {
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => {
      const target = editorMainRef.current?.querySelector(
        "input:not([type='hidden']):not(:disabled), textarea:not(:disabled), select:not(:disabled)",
      );
      if (target && typeof target.focus === "function") {
        target.focus({ preventScroll: true });
      }
    });
  }

  function switchMobileView(nextView) {
    if (nextView === mobileView) return;
    if (typeof window !== "undefined") {
      scrollByViewRef.current[mobileView] = window.scrollY;
    }
    setMobileView(nextView);
    if (typeof window !== "undefined") {
      const restoredY = scrollByViewRef.current[nextView] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: restoredY, behavior: "auto" });
      });
    }
  }

  function selectSection(idx) {
    setActiveSectionIdx(idx);
    setEditorTab("sections");
    if (mobileView !== "edit") {
      switchMobileView("edit");
    }
    focusFirstFieldInEditor();
  }

  function getSlugConflict(candidateSlug, excludeDocId = null) {
    const clean = (candidateSlug || "").trim().toLowerCase();
    if (!clean) return "Slug is required.";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
      return "Use lowercase letters, numbers, and single hyphens only.";
    }
    const editingOwnBuiltinSlug =
      excludeDocId &&
      doc &&
      doc.id === excludeDocId &&
      BUILT_IN_SLUGS.has(doc.slug) &&
      clean === doc.slug;
    if (!editingOwnBuiltinSlug && reservedSlugs.includes(clean)) {
      return `Reserved route "/${clean}" is owned by the application and cannot be used for a CMS page.`;
    }
    const colliding = docs.find(
      (d) =>
        d.id !== excludeDocId &&
        (d.slug === clean || d.draftSlug === clean),
    );
    if (colliding) {
      return `URL "/${clean}" conflicts with "${colliding.draftTitle || colliding.title}".`;
    }
    return "";
  }

  async function loadPages(keepId = selectedId) {
    setError("");
    try {
      const list = await adminApi("/cms/documents?kind=page");
      const items = Array.isArray(list) ? list : [];
      setDocs(items);
      const requested =
        keepId && items.some((item) => item.id === keepId) ? keepId : null;
      const homeDoc = items.find((item) => item.slug === "home");
      const targetId = requested || (keepId ? homeDoc?.id : null);
      if (targetId) {
        await loadDetail(targetId);
      }
    } catch (e) {
      setError(e.message || "Failed to load CMS pages.");
    }
  }

  async function loadDetail(id) {
    setBusy(true);
    setError("");
    try {
      const [detail, revs] = await Promise.all([
        adminApi(`/cms/documents/${id}`),
        adminApi(`/cms/documents/${id}/revisions`).catch(() => []),
      ]);
      const draftData = detail.draft || detail.published || {};
      setSelectedId(detail.id);
      setPagesDrawerOpen(false);
      setEditorTab("sections");
      setDoc(detail);
      setTitle(detail.draftTitle || detail.title || "");
      setSlug(detail.draftSlug || detail.slug || "");
      setCreateRedirectOnSlugChange(
        detail.draft?.createRedirectOnSlugChange ?? true,
      );
      setSections(Array.isArray(draftData.content?.sections) ? draftData.content.sections : []);
      setSeo({ ...EMPTY_SEO, ...(draftData.seo || {}) });
      setRevisions(Array.isArray(revs) ? revs : []);
      setActiveSectionIdx(0);
      setDirty(false);
    } catch (e) {
      setError(e.message || "Could not load page details.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadPages(initialPageId || null);
    Promise.all([
      adminApi("/destinations?limit=24").catch(() => []),
      adminApi("/destinations/categories").catch(() => []),
      adminApi("/cms/reserved-slugs").catch(() => null),
    ]).then(([dests, cats, reserved]) => {
      setPreviewDestinations(Array.isArray(dests) ? dests : []);
      setPreviewCategories(Array.isArray(cats) ? cats : []);
      if (Array.isArray(reserved?.reservedSlugs) && reserved.reservedSlugs.length > 0) {
        setReservedSlugs(reserved.reservedSlugs);
      }
    });
  }, [initialPageId]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function saveDraft() {
    if (!doc || !canWrite) return null;
    const slugConflict = getSlugConflict(slug, doc.id);
    if (slugConflict) {
      setError(slugConflict);
      return null;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await adminApi(`/cms/documents/${doc.id}`, {
        method: "PUT",
        body: {
          version: doc.version,
          title: title.trim(),
          slug: slug.trim().toLowerCase(),
          createRedirectOnSlugChange: Boolean(createRedirectOnSlugChange),
          content: { schemaVersion: 1, sections },
          seo,
          summary: summary.trim() || "Saved draft revision",
        },
      });
      setSummary("");
      await loadPages(updated.id);
      setPreviewRefreshKey((k) => k + 1);
      setNotice("Draft revision saved. Live page remains untouched until Publish.");
      return updated;
    } catch (e) {
      setError(
        e.status === 409
          ? "Version conflict detected! Reload this page to see concurrent edits before saving."
          : e.message || "Failed to save draft.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenDraftPreview() {
    if (!doc) return;
    if (!dirty || !canWrite) {
      window.open(previewUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const previewWin = window.open("about:blank", "_blank");
    const saved = await saveDraft();
    if (!saved) {
      previewWin?.close();
      return;
    }
    const targetSlug = saved.draftSlug || saved.slug || activePreviewSlug;
    const nextPreviewUrl =
      targetSlug === "home"
        ? "/api/admin/preview?path=/"
        : `/api/admin/preview?path=${encodeURIComponent(`/${targetSlug}`)}`;
    if (previewWin) {
      previewWin.location.href = nextPreviewUrl;
    } else {
      window.location.href = nextPreviewUrl;
    }
  }

  async function executeRestoreRevision(revisionId) {
    if (!doc || !canWrite) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/cms/documents/${doc.id}/restore`, {
        method: "POST",
        body: { version: doc.version, revisionId },
      });
      await loadPages(doc.id);
      setPreviewRefreshKey((k) => k + 1);
      setNotice("Historical revision restored as a new draft revision.");
    } catch (e) {
      setError(e.message || "Restore failed.");
    } finally {
      setBusy(false);
    }
  }

  async function executeGuardAction(action) {
    if (!action) return;
    if (action.type === "selectPage") {
      await loadDetail(action.id);
    } else if (action.type === "toggleNewPage") {
      setDirty(false);
      setNewPageOpen((v) => !v);
    } else if (action.type === "restoreRevision") {
      await executeRestoreRevision(action.revisionId);
    }
  }

  function requestGuardedAction(action) {
    if (!dirty) {
      executeGuardAction(action);
      return;
    }
    setPendingAction(action);
  }

  async function handleGuardSaveAndContinue() {
    const action = pendingAction;
    const saved = await saveDraft();
    if (!saved) return;
    setPendingAction(null);
    await executeGuardAction(action);
  }

  async function handleGuardDiscardAndContinue() {
    const action = pendingAction;
    setPendingAction(null);
    setDirty(false);
    await executeGuardAction(action);
  }

  async function handleCreatePage(event) {
    event.preventDefault();
    const conflict = getSlugConflict(newPageSlug, null);
    if (conflict) {
      setError(conflict);
      return;
    }
    if (dirty) {
      setError("Save or discard your current page edits before creating a new page.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await adminApi("/cms/pages", {
        method: "POST",
        body: {
          slug: newPageSlug.trim().toLowerCase(),
          title: newPageTitle.trim(),
          summary: "Created page",
        },
      });
      setNewPageOpen(false);
      setNewPageSlug("");
      setNewPageTitle("");
      await loadPages(created.id);
      setNotice("New draft page created.");
    } catch (e) {
      setError(e.message || "Failed to create page.");
    } finally {
      setBusy(false);
    }
  }

  async function saveAndPublish() {
    if (!doc || !canPublish) return;
    const cleanSlug = slug.trim().toLowerCase();
    const slugConflict = getSlugConflict(cleanSlug, doc.id);
    if (slugConflict) {
      setError(slugConflict);
      setReviewOpen(false);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setPendingRevalidate(null);
    try {
      const previousLiveSlug = doc.slug;
      let currentVersion = doc.version;
      if (dirty) {
        if (!canWrite) {
          setError("You need write permission to save pending draft edits before publishing.");
          return;
        }
        const saved = await adminApi(`/cms/documents/${doc.id}`, {
          method: "PUT",
          body: {
            version: currentVersion,
            title: title.trim(),
            slug: cleanSlug,
            createRedirectOnSlugChange: Boolean(createRedirectOnSlugChange),
            content: { schemaVersion: 1, sections },
            seo,
            summary: summary.trim() || "Updated prior to publish",
          },
        });
        currentVersion = saved.version;
      }
      await adminApi(`/cms/documents/${doc.id}/publish`, {
        method: "POST",
        body: { version: currentVersion },
      });

      const publicPath = cleanSlug === "home" ? "/" : `/${cleanSlug}`;
      const revalOpts = {
        scope: "cms_page",
        slug: cleanSlug,
        previousSlug: previousLiveSlug !== cleanSlug ? previousLiveSlug : undefined,
        path: publicPath,
      };
      const reval = await triggerFrontendRevalidate(revalOpts);

      setReviewOpen(false);
      await loadPages(doc.id);
      setPreviewRefreshKey((k) => k + 1);
      if (reval.ok) {
        setNotice(`Published live at ${publicPath} and refreshed cache.`);
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Published · refresh pending",
        });
        setNotice(`Published live at ${publicPath} (cache refresh pending).`);
      }
    } catch (e) {
      setError(
        e.status === 409
          ? "Version conflict detected! Reload this page to review concurrent changes."
          : e.message || "Publish failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!doc || !canPublish) return;
    setBusy(true);
    setError("");
    setNotice("");
    setPendingRevalidate(null);
    try {
      await adminApi(`/cms/documents/${doc.id}/archive`, {
        method: "POST",
        body: { version: doc.version },
      });
      const revalOpts = {
        scope: "cms_page",
        slug: doc.slug,
        path: doc.slug === "home" ? "/" : `/${doc.slug}`,
      };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadPages(doc.id);
      if (reval.ok) {
        setNotice("Page archived and cache updated.");
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Archived · refresh pending",
        });
        setNotice("Page archived (cache refresh pending).");
      }
    } catch (e) {
      setError(e.message || "Archive failed.");
    } finally {
      setBusy(false);
    }
  }

  function updateSections(next) {
    setSections(next);
    setDirty(true);
  }

  function moveSection(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateSections(next);
    setActiveSectionIdx(target);
  }

  function duplicateSection(idx) {
    const item = sections[idx];
    if (!item) return;
    const copy = {
      ...JSON.parse(JSON.stringify(item)),
      id: `${item.type}-${Date.now()}`,
    };
    const next = [...sections];
    next.splice(idx + 1, 0, copy);
    updateSections(next);
    setActiveSectionIdx(idx + 1);
  }

  const activeSection = sections[activeSectionIdx] || null;
  const activePreviewSlug = doc?.draftSlug || doc?.slug || "";
  const previewUrl =
    activePreviewSlug === "home"
      ? "/api/admin/preview?path=/"
      : `/api/admin/preview?path=${encodeURIComponent(`/${activePreviewSlug}`)}`;

  const editSlugConflict = doc ? getSlugConflict(slug, doc.id) : "";
  const newSlugConflict = newPageSlug.trim() ? getSlugConflict(newPageSlug, null) : "";

  const saveStateLabel = dirty
    ? "Unsaved changes"
    : doc?.status === "published" && !doc?.hasUnpublishedChanges
      ? "Published"
      : "Draft saved";

  const saveStateClass = dirty
    ? styles.badgeDraft
    : saveStateLabel === "Published"
      ? styles.badgeLive
      : styles.badgeDraft;

  const rawTimestamp = dirty
    ? null
    : saveStateLabel === "Published"
      ? doc?.publishedAt || doc?.updatedAt
      : doc?.draft?.createdAt || doc?.updatedAt;
  const formattedTimestamp = formatEpochTimestamp(rawTimestamp);

  const liveSnapshot = doc
    ? {
        exists: doc.status === "published" && Boolean(doc.published),
        title: doc.title,
        slug: doc.slug,
        sections: doc.published?.content?.sections || [],
        seo: doc.published?.seo || {},
      }
    : { exists: false };

  const draftSnapshot = {
    title: title.trim() || doc?.title || "",
    slug: slug.trim().toLowerCase() || doc?.slug || "",
    createRedirectOnSlugChange,
    sections,
    seo,
  };

  return (
    <div className={styles.formGrid}>
      {/* Sticky Document Toolbar */}
      <div className={styles.stickyEditorBar} role="region" aria-label="Document controls">
        <div className={styles.stickyTitleBlock}>
          <div className={styles.stickyTitleRow}>
            <h2>{doc ? doc.draftTitle || doc.title : "Pages"}</h2>
            {doc && (
              <>
                <span
                  className={
                    doc.status === "published" ? styles.badgeLive : styles.badgeDraft
                  }
                >
                  {doc.status}
                </span>
                <span className={saveStateClass}>{saveStateLabel}</span>
              </>
            )}
          </div>
          <div className={styles.stickyMetaLine}>
            {doc ? (
              <>
                <span>
                  Live URL: /{doc.slug === "home" ? "" : doc.slug}
                  {doc.draftSlug && doc.draftSlug !== doc.slug
                    ? ` → Draft: /${doc.draftSlug}`
                    : ""}
                </span>
                {formattedTimestamp && (
                  <span>
                    · {saveStateLabel === "Published" ? "Published" : "Saved"}{" "}
                    {formattedTimestamp}
                  </span>
                )}
              </>
            ) : (
              <span>Select a page to begin editing</span>
            )}
          </div>
        </div>

        <div className={styles.btnRow}>
          {doc && <button
            type="button"
            className={styles.btnGhost}
            onClick={() => setPagesDrawerOpen((v) => !v)}
            aria-expanded={pagesDrawerOpen}
          >
            {pagesDrawerOpen ? "Hide pages ◀" : "Switch page"}
          </button>}
          {canWrite && (
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => requestGuardedAction({ type: "toggleNewPage" })}
            >
              + New Page
            </button>
          )}
          {doc && (
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={busy || Boolean(editSlugConflict)}
              onClick={handleOpenDraftPreview}
            >
              Preview Draft ↗
            </button>
          )}
          {doc && canWrite && (
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={busy || Boolean(editSlugConflict)}
              onClick={saveDraft}
            >
              Save Draft
            </button>
          )}
          {doc && canPublish && (
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={busy || Boolean(editSlugConflict)}
              onClick={() => setReviewOpen(true)}
            >
              Review & publish
            </button>
          )}
          {doc && canPublish && doc.status === "published" && !BUILT_IN_SLUGS.has(doc.slug) && (
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={busy}
              onClick={handleArchive}
            >
              Archive
            </button>
          )}
        </div>
      </div>

      {newPageOpen && (
        <form onSubmit={handleCreatePage} className={styles.card}>
          <h3>Create a page</h3>
          <div className={styles.row3}>
            <label className={styles.fieldLabel}>
              Page Title
              <input
                className={styles.input}
                required
                value={newPageTitle}
                onChange={(e) => setNewPageTitle(e.target.value)}
                placeholder="About Solace"
              />
            </label>
            <label className={styles.fieldLabel}>
              URL Slug (reserved routes blocked)
              <input
                className={styles.input}
                required
                value={newPageSlug}
                onChange={(e) => setNewPageSlug(e.target.value.toLowerCase())}
                placeholder="our-story"
              />
              {newSlugConflict && (
                <small style={{ color: "#8b1e24" }}>{newSlugConflict}</small>
              )}
            </label>
            <div className={styles.btnRow} style={{ alignSelf: "end" }}>
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={busy || Boolean(newSlugConflict)}
              >
                Create Draft
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setNewPageOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
          <p className={styles.panelSub} style={{ marginTop: 8 }}>
            System-owned routes reserved by code: {reservedSlugs.map((s) => `/${s}`).join(", ")}
          </p>
        </form>
      )}

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Published live and frontend cache refreshed.");
        }}
      />

      {/* Mobile & Tablet Edit / Preview View Switcher */}
      <div className={styles.mobileViewToggleBar} hidden={!doc} role="tablist" aria-label="Editor or Preview mode">
        <div className={styles.btnRow}>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "edit"}
            className={mobileView === "edit" ? styles.tabBtnActive : styles.tabBtn}
            onClick={() => switchMobileView("edit")}
          >
            Edit {activeSection ? `(${activeSection.type})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "preview"}
            className={mobileView === "preview" ? styles.tabBtnActive : styles.tabBtn}
            onClick={() => switchMobileView("preview")}
          >
            Preview
          </button>
        </div>
        <span className={saveStateClass}>{saveStateLabel}</span>
      </div>

      {/* Editor Workspace (always kept mounted; responsive CSS hides inactive view on mobile/tablet) */}
      <div className={mobileView === "edit" ? styles.formGrid : styles.paneHidden}>
        <div
          className={
            !doc ? styles.formGrid : pagesDrawerOpen ? styles.pageWorkspace : styles.pageWorkspaceCollapsed
          }
        >
          {/* Collapsible Page Picker */}
          {(!doc || pagesDrawerOpen) && (
            <aside className={styles.secondaryCard} aria-label="CMS pages">
              <h3>Pages ({docs.length})</h3>
              <div className={styles.listStack}>
                {docs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id !== selectedId) {
                        requestGuardedAction({ type: "selectPage", id: item.id });
                      }
                    }}
                    className={
                      selectedId === item.id
                        ? `${styles.listItem} ${styles.listItemActive}`
                        : styles.listItem
                    }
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
                      {item.draftSlug && item.draftSlug !== item.slug
                        ? ` → /${item.draftSlug}`
                        : ""}
                      {item.hasUnpublishedChanges ? " · Unpublished changes" : ""}
                    </small>
                  </button>
                ))}
              </div>
            </aside>
          )}

          {/* Narrow Section Outline */}
          {doc && (
            <aside className={styles.secondaryCard} aria-label="Section outline">
              <h3>Sections ({sections.length})</h3>
              <div className={styles.btnRow} style={{ marginBottom: 10 }}>
                <select
                  aria-label="New section type"
                  className={styles.select}
                  style={{ flex: 1 }}
                  value={newSectionType}
                  onChange={(e) => setNewSectionType(e.target.value)}
                >
                  {SECTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => {
                    const next = [...sections, createDefaultSection(newSectionType)];
                    updateSections(next);
                    selectSection(next.length - 1);
                  }}
                >
                  Add
                </button>
              </div>
              <div className={styles.listStack}>
                {sections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className={
                      idx === activeSectionIdx
                        ? `${styles.listItem} ${styles.listItemActive}`
                        : styles.listItem
                    }
                  >
                    <button
                      type="button"
                      style={{
                        textAlign: "left",
                        padding: 0,
                        border: 0,
                        background: "none",
                        fontWeight: 600,
                      }}
                      onClick={() => selectSection(idx)}
                    >
                      {idx + 1}. {sec.type} {sec.hidden ? "(Hidden)" : ""}
                    </button>
                    <small>{sec.props?.heading || sec.id}</small>
                    <div className={styles.btnRow} style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        aria-label={`Move section ${idx + 1} up`}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={idx === sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        aria-label={`Move section ${idx + 1} down`}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => duplicateSection(idx)}
                        aria-label={`Duplicate section ${idx + 1}`}
                      >
                        Dup
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => {
                          const next = [...sections];
                          next[idx] = { ...sec, hidden: !sec.hidden };
                          updateSections(next);
                        }}
                        aria-label={`${sec.hidden ? "Show" : "Hide"} section ${idx + 1}`}
                      >
                        {sec.hidden ? "Show" : "Hide"}
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => {
                          const next = sections.filter((_, i) => i !== idx);
                          updateSections(next);
                          setActiveSectionIdx(Math.max(0, idx - 1));
                        }}
                        aria-label={`Delete section ${idx + 1}`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {/* Wide Editing Area (Primary Visual Focus) */}
          <div hidden={!doc} className={styles.editorCard} ref={editorMainRef}>
            {!doc ? (
              <p>Select a page to edit its content.</p>
            ) : (
              <>
                <div className={styles.tabBar}>
                  {[
                    ["sections", "Content"],
                    ["seo", "Page settings"],
                    ["revisions", `Revisions (${revisions.length})`],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={
                        editorTab === key ? styles.tabBtnActive : styles.tabBtn
                      }
                      onClick={() => setEditorTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {editorTab === "sections" && activeSection && (
                  <div className={styles.formGrid}>
                    <label className={styles.fieldLabel}>
                      Change note (optional)
                      <input
                        className={styles.input}
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        placeholder="Describe what changed in this revision"
                      />
                    </label>
                    <SectionEditor
                      section={activeSection}
                      onPickMedia={(cb) => setMediaCallback(() => cb)}
                      onChangeProps={(nextProps) => {
                        const next = [...sections];
                        next[activeSectionIdx] = { ...activeSection, props: nextProps };
                        updateSections(next);
                      }}
                    />
                  </div>
                )}

                {editorTab === "seo" && (
                  <div className={styles.formGrid}>
                    <div className={styles.row2}>
                      <label className={styles.fieldLabel}>
                        Page Title (Draft until Published)
                        <input
                          className={styles.input}
                          value={title}
                          onChange={(e) => {
                            setTitle(e.target.value);
                            setDirty(true);
                          }}
                        />
                      </label>
                      <label className={styles.fieldLabel}>
                        URL Slug (built-in & reserved routes locked)
                        <input
                          className={styles.input}
                          disabled={BUILT_IN_SLUGS.has(doc.slug)}
                          value={slug}
                          onChange={(e) => {
                            setSlug(e.target.value.toLowerCase());
                            setDirty(true);
                          }}
                        />
                        {editSlugConflict && (
                          <small style={{ color: "#8b1e24" }}>{editSlugConflict}</small>
                        )}
                        {!editSlugConflict &&
                          doc.status === "published" &&
                          slug.trim().toLowerCase() !== doc.slug && (
                            <small style={{ color: "#6b4200" }}>
                              Live URL remains /{doc.slug} until Publish.
                            </small>
                          )}
                      </label>
                    </div>

                    {!BUILT_IN_SLUGS.has(doc.slug) &&
                      doc.status === "published" &&
                      slug.trim().toLowerCase() !== doc.slug && (
                        <label className={styles.checkboxRow}>
                          <input
                            type="checkbox"
                            checked={createRedirectOnSlugChange}
                            onChange={(e) => {
                              setCreateRedirectOnSlugChange(e.target.checked);
                              setDirty(true);
                            }}
                          />
                          Create permanent 301 redirect from /{doc.slug} to /{slug.trim().toLowerCase()} when published
                        </label>
                      )}

                    <SeoFieldsEditor
                      value={seo}
                      showStructuredData
                      siteUrl={siteUrl}
                      recordStatus={doc.status}
                      entityLabel="Page"
                      fallback={buildPublicPageFallback({
                        ...doc,
                        draftTitle: title,
                        draftSlug: slug,
                        draft: {
                          ...(doc.draft || {}),
                          content: { sections },
                          seo,
                        },
                      })}
                      onPickOgImage={() =>
                        setMediaCallback(() => (media) => {
                          setSeo((prev) => ({
                            ...prev,
                            ogImageMediaId: media.id,
                            ogImageUrl: media.url,
                          }));
                          setDirty(true);
                        })
                      }
                      onChange={(nextSeo) => {
                        setSeo(nextSeo);
                        setDirty(true);
                      }}
                    />
                  </div>
                )}

                {editorTab === "revisions" && (
                  <div className={styles.listStack}>
                    {revisions.map((rev) => (
                      <div key={rev.id} className={styles.secondaryCard}>
                        <div className={styles.panelHeader}>
                          <div>
                            <strong>
                              Revision #{rev.revisionNumber}
                              {rev.title ? ` — ${rev.title}` : ""}
                            </strong>
                            {rev.slug && (
                              <small style={{ display: "block", color: "#526657" }}>
                                Slug: /{rev.slug === "home" ? "" : rev.slug}
                              </small>
                            )}
                            <p style={{ margin: "2px 0" }}>{rev.summary}</p>
                            <small>{formatEpochTimestamp(rev.createdAt)}</small>
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              className={styles.btnSecondary}
                              disabled={busy}
                              onClick={() =>
                                requestGuardedAction({
                                  type: "restoreRevision",
                                  revisionId: rev.id,
                                })
                              }
                            >
                              Restore as New Draft
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Preview Workspace (always visible below on desktop, toggled via Edit/Preview on mobile/tablet) */}
      <div hidden={!doc} className={mobileView === "preview" ? styles.formGrid : styles.paneHidden}>
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
            <div>
              <div className={styles.btnRow}>
                <strong>
                  {previewMode === "unsaved"
                    ? "Preview current edits"
                    : "Saved draft preview"}
                </strong>
                <span className={previewMode === "unsaved" ? styles.badgeDraft : styles.badge}>
                  {previewMode === "unsaved"
                    ? "Reflects live unsaved edits in browser"
                    : "Full Solace layout from last saved draft"}
                </span>
              </div>
              <p className={styles.panelSub} style={{ marginTop: 4 }}>
                {previewMode === "unsaved"
                  ? "Click any section below to jump back and focus its fields."
                  : dirty
                    ? "You have unsaved edits. Save Draft & Refresh to render them in the full-site preview."
                    : "Rendering the full public Solace page with your saved draft revision."}
              </p>
            </div>
            <div className={styles.btnRow}>
              <button
                type="button"
                className={previewMode === "unsaved" ? styles.tabBtnActive : styles.tabBtn}
                onClick={() => setPreviewMode("unsaved")}
              >
                In-Editor Preview (Unsaved)
              </button>
              <button
                type="button"
                className={previewMode === "saved-site" ? styles.tabBtnActive : styles.tabBtn}
                onClick={() => setPreviewMode("saved-site")}
              >
                Saved Draft Site
              </button>
              {previewMode === "saved-site" && (
                <button
                  type="button"
                  className={dirty && canWrite ? styles.btnPrimary : styles.btnSecondary}
                  disabled={busy || Boolean(dirty && editSlugConflict)}
                  onClick={async () => {
                    if (dirty && canWrite) {
                      await saveDraft();
                    } else {
                      setPreviewRefreshKey((k) => k + 1);
                    }
                  }}
                >
                  {dirty && canWrite ? "Save & Refresh" : "Refresh"}
                </button>
              )}
              {["desktop", "tablet", "mobile"].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={viewport === mode ? styles.tabBtnActive : styles.tabBtn}
                  onClick={() => setViewport(mode)}
                >
                  {mode === "desktop"
                    ? "Desktop"
                    : mode === "tablet"
                      ? "Tablet (768px)"
                      : "Mobile (390px)"}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`${styles.previewFrame} ${
              viewport === "mobile"
                ? styles.previewMobile
                : viewport === "tablet"
                  ? styles.previewTablet
                  : styles.previewDesktop
            }`}
          >
            {previewMode === "saved-site" && doc ? (
              <iframe
                key={`${doc.id}-${activePreviewSlug}-${previewRefreshKey}`}
                title={`Saved draft full-site preview for ${doc.draftTitle || doc.title}`}
                src={previewUrl}
                style={{
                  width: "100%",
                  height: "660px",
                  border: "1px solid #d7dcd3",
                  borderRadius: "10px",
                  background: "#fff",
                  display: "block",
                }}
              />
            ) : (
              <LiveSectionPreview
                sections={sections}
                activeIndex={activeSectionIdx}
                onSelectSection={(idx) => selectSection(idx)}
                destinations={previewDestinations}
                categories={previewCategories}
              />
            )}
          </div>
        </div>
      </div>

      {/* Review & Publish Modal */}
      <CmsReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onConfirmPublish={saveAndPublish}
        canPublish={canPublish}
        busy={busy}
        actionLabel={doc?.status === "published" ? "Publish Revision Live" : "Publish Page Live"}
        live={liveSnapshot}
        draft={draftSnapshot}
      />

      {/* Unsaved-Changes Guard Dialog */}
      {pendingAction && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved page changes"
        >
          <div className={styles.modalPanel} style={{ maxWidth: 480 }}>
            <h2 style={{ marginTop: 0 }}>Unsaved Changes</h2>
            <p className={styles.panelSub}>
              You have unsaved draft changes on this page. Save them as a draft revision before continuing, or discard them.
            </p>
            <div className={styles.btnRow} style={{ justifyContent: "flex-end", marginTop: 18 }}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={busy}
                onClick={() => setPendingAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.btnDanger}
                disabled={busy}
                onClick={handleGuardDiscardAndContinue}
              >
                Discard changes
              </button>
              {canWrite && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy || Boolean(editSlugConflict)}
                  onClick={handleGuardSaveAndContinue}
                >
                  Save draft and continue
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={Boolean(mediaCallback)}
        onClose={() => setMediaCallback(null)}
        onSelect={(media) => {
          if (mediaCallback) mediaCallback(media);
        }}
      />
    </div>
  );
}
