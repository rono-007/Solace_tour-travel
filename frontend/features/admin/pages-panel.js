"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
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

export default function PagesPanel({ staff }) {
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
  const [viewport, setViewport] = useState("desktop");
  const [previewMode, setPreviewMode] = useState("site");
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

  function getSlugConflict(candidateSlug, excludeDocId = null) {
    const clean = (candidateSlug || "").trim().toLowerCase();
    if (!clean) return "Slug is required.";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
      return "Use lowercase letters, numbers, and single hyphens only.";
    }
    if (reservedSlugs.includes(clean)) {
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
      const targetId = keepId || items[0]?.id;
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
    loadPages(null);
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
  }, []);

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
    if (!doc) return null;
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
    if (!doc) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/cms/documents/${doc.id}/restore`, {
        method: "POST",
        body: { version: doc.version, revisionId },
      });
      await loadPages(doc.id);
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
      <div className={styles.panelHeader}>
        <div>
          <h1>Pages & Section Editor</h1>
          <p className={styles.panelSub}>
            Edit headlines, copy, highlights, FAQs, galleries, and SEO across built-in and custom pages.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => requestGuardedAction({ type: "toggleNewPage" })}
          >
            + New Custom Page
          </button>
        )}
      </div>

      {newPageOpen && (
        <form onSubmit={handleCreatePage} className={styles.card}>
          <h3>Create Custom CMS Page</h3>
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
                <small style={{ color: "#b91c1c" }}>{newSlugConflict}</small>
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
      {dirty && (
        <div className={styles.alertWarn}>
          You have unsaved section, slug, or SEO changes. Save Draft or Publish before leaving.
        </div>
      )}

      <div className={styles.splitLayout}>
        {/* Left: Pages + Sections List */}
        <div className={styles.formGrid}>
          <div className={styles.card}>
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
                    <span className={item.status === "published" ? styles.badgeLive : styles.badgeDraft}>
                      {item.status}
                    </span>
                  </div>
                  <small>
                    Live: /{item.slug === "home" ? "" : item.slug}
                    {item.draftSlug && item.draftSlug !== item.slug
                      ? ` · Draft URL: /${item.draftSlug}`
                      : ""}
                    {item.hasUnpublishedChanges ? " · Staged draft" : ""}
                  </small>
                </button>
              ))}
            </div>
          </div>

          {doc && (
            <div className={styles.card}>
              <h3>Sections ({sections.length})</h3>
              <div className={styles.btnRow} style={{ marginBottom: 10 }}>
                <select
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
                    setActiveSectionIdx(next.length - 1);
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
                      style={{ textAlign: "left", padding: 0, border: 0, background: "none", fontWeight: 600 }}
                      onClick={() => {
                        setActiveSectionIdx(idx);
                        setEditorTab("sections");
                      }}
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
                      >
                        Del
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Center: Editor Tabs */}
        <div className={styles.card}>
          {!doc ? (
            <p>Select a page to start editing.</p>
          ) : (
            <>
              <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
                <div>
                  <h2 style={{ margin: 0 }}>{doc.draftTitle || doc.title}</h2>
                  <small>
                    v{doc.version} · {doc.status} · Live: /{doc.slug === "home" ? "" : doc.slug}
                    {doc.draftSlug && doc.draftSlug !== doc.slug ? ` → Draft: /${doc.draftSlug}` : ""}
                  </small>
                </div>
                <div className={styles.btnRow}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    disabled={busy || Boolean(editSlugConflict)}
                    onClick={handleOpenDraftPreview}
                  >
                    {dirty && canWrite ? "Save & Preview ↗" : "Draft Preview ↗"}
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={busy || Boolean(editSlugConflict)}
                      onClick={saveDraft}
                    >
                      Save Draft
                    </button>
                  )}
                  {canPublish && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy || Boolean(editSlugConflict)}
                      onClick={() => setReviewOpen(true)}
                    >
                      Review & Publish
                    </button>
                  )}
                  {canPublish && doc.status === "published" && !BUILT_IN_SLUGS.has(doc.slug) && (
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

              <div className={styles.tabBar}>
                {[
                  ["sections", "Section Inspector"],
                  ["seo", "SEO, Slug & JSON-LD"],
                  ["revisions", `Revisions (${revisions.length})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={
                      editorTab === key ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn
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
                    Revision Summary Note (optional)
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
                        <small style={{ color: "#b91c1c" }}>{editSlugConflict}</small>
                      )}
                      {!editSlugConflict &&
                        doc.status === "published" &&
                        slug.trim().toLowerCase() !== doc.slug && (
                          <small style={{ color: "#92400e" }}>
                            Live URL remains /{doc.slug} until Publish.
                          </small>
                        )}
                    </label>
                  </div>

                  {!BUILT_IN_SLUGS.has(doc.slug) &&
                    doc.status === "published" &&
                    slug.trim().toLowerCase() !== doc.slug && (
                      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.9rem" }}>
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
                    <div key={rev.id} className={styles.card}>
                      <div className={styles.panelHeader}>
                        <div>
                          <strong>
                            Revision #{rev.revisionNumber}
                            {rev.title ? ` — ${rev.title}` : ""}
                          </strong>
                          {rev.slug && (
                            <small style={{ display: "block", color: "#64748b" }}>
                              Slug: /{rev.slug === "home" ? "" : rev.slug}
                            </small>
                          )}
                          <p style={{ margin: "2px 0" }}>{rev.summary}</p>
                          <small>{new Date(rev.createdAt * 1000).toLocaleString()}</small>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={busy}
                            onClick={() =>
                              requestGuardedAction({ type: "restoreRevision", revisionId: rev.id })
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

      {/* Full-width Responsive Live Preview */}
      <div className={styles.card}>
        <div className={styles.panelHeader} style={{ marginBottom: 10 }}>
          <div>
            <strong>
              {previewMode === "site" ? "Live Site Preview (Actual Site)" : "Section Block Preview"}
            </strong>
            <p className={styles.panelSub} style={{ marginTop: 2 }}>
              {previewMode === "site"
                ? dirty
                  ? "Showing the last saved draft revision. Save Draft and click Refresh to see unsaved edits."
                  : "Rendering the actual styled site with your active draft revision."
                : "Instant structural preview of unsaved edits. Click any section below to focus it in the editor."}
            </p>
          </div>
          <div className={styles.btnRow}>
            <button
              type="button"
              className={previewMode === "site" ? styles.tabBtnActive : styles.tabBtn}
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => setPreviewMode("site")}
            >
              Actual Site
            </button>
            <button
              type="button"
              className={previewMode === "blocks" ? styles.tabBtnActive : styles.tabBtn}
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => setPreviewMode("blocks")}
            >
              Section Blocks
            </button>
            {previewMode === "site" && (
              <button
                type="button"
                className={dirty && canWrite ? styles.btnPrimary : styles.btnSecondary}
                style={{ padding: "5px 10px", fontSize: 12 }}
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
                style={{ padding: "5px 10px", fontSize: 12 }}
                onClick={() => setViewport(mode)}
              >
                {mode === "desktop" ? "Desktop" : mode === "tablet" ? "Tablet (768px)" : "Mobile (390px)"}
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
          {previewMode === "site" && doc ? (
            <iframe
              key={`${doc.id}-${activePreviewSlug}-${previewRefreshKey}`}
              title={`Live site preview for ${doc.draftTitle || doc.title}`}
              src={previewUrl}
              style={{
                width: "100%",
                height: "680px",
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
              onSelectSection={(idx) => {
                setActiveSectionIdx(idx);
                setEditorTab("sections");
              }}
              destinations={previewDestinations}
              categories={previewCategories}
            />
          )}
        </div>
      </div>

      {/* Review Changes Modal */}
      <CmsReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onConfirmPublish={saveAndPublish}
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
