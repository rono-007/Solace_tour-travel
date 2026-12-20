"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import MediaPickerModal from "./media-picker";
import SectionEditor, {
  createDefaultSection,
  SECTION_TYPE_OPTIONS,
} from "./section-editor";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import LiveSectionPreview from "./live-preview";
import styles from "./admin.module.css";

export default function PagesPanel({ staff }) {
  const perms = new Set(staff?.permissions || []);
  const canWrite = perms.has("cms:write");
  const canPublish = perms.has("cms:publish");

  const [docs, setDocs] = useState([]);
  const [previewDestinations, setPreviewDestinations] = useState([]);
  const [previewCategories, setPreviewCategories] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [doc, setDoc] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [sections, setSections] = useState([]);
  const [seo, setSeo] = useState({ ...EMPTY_SEO });
  const [summary, setSummary] = useState("");
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [editorTab, setEditorTab] = useState("sections");
  const [viewport, setViewport] = useState("desktop");
  const [newSectionType, setNewSectionType] = useState("richText");
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newPageSlug, setNewPageSlug] = useState("");
  const [newPageTitle, setNewPageTitle] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mediaCallback, setMediaCallback] = useState(null);

  async function loadPages(keepId = selectedId) {
    setError("");
    try {
      const list = await adminApi("/cms/documents?kind=page");
      const items = Array.isArray(list) ? list : [];
      setDocs(items);
      const targetId = keepId || items[0]?.id;
      if (targetId) {
        await loadDetail(targetId, true);
      }
    } catch (e) {
      setError(e.message || "Failed to load CMS pages.");
    }
  }

  async function loadDetail(id, force = false) {
    if (!force && dirty && !window.confirm("Discard unsaved page changes?")) {
      return;
    }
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
      setTitle(detail.title || "");
      setSlug(detail.slug || "");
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
    ]).then(([dests, cats]) => {
      setPreviewDestinations(Array.isArray(dests) ? dests : []);
      setPreviewCategories(Array.isArray(cats) ? cats : []);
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

  async function handleCreatePage(event) {
    event.preventDefault();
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

  async function saveDraft() {
    if (!doc) return;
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
          createRedirectOnSlugChange: true,
          content: { schemaVersion: 1, sections },
          seo,
          summary: summary.trim() || "Saved draft revision",
        },
      });
      setSummary("");
      await loadPages(updated.id);
      setNotice("Draft revision saved.");
    } catch (e) {
      setError(
        e.status === 409
          ? "Version conflict detected! Reload this page to see concurrent edits before saving."
          : e.message || "Failed to save draft.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveAndPublish() {
    if (!doc || !canPublish) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let currentVersion = doc.version;
      if (dirty) {
        const saved = await adminApi(`/cms/documents/${doc.id}`, {
          method: "PUT",
          body: {
            version: currentVersion,
            title: title.trim(),
            slug: slug.trim().toLowerCase(),
            createRedirectOnSlugChange: true,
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
      const publicPath = slug === "home" ? "/" : `/${slug}`;
      await triggerFrontendRevalidate(publicPath);
      await loadPages(doc.id);
      setNotice(`Published live at ${publicPath} and refreshed cache.`);
    } catch (e) {
      setError(e.message || "Publish failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!doc || !canPublish) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/cms/documents/${doc.id}/archive`, {
        method: "POST",
        body: { version: doc.version },
      });
      await triggerFrontendRevalidate(slug === "home" ? "/" : `/${slug}`);
      await loadPages(doc.id);
      setNotice("Page archived.");
    } catch (e) {
      setError(e.message || "Archive failed.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreRevision(revisionId) {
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
  const previewUrl =
    doc?.slug === "home" ? "/api/admin/preview?path=/" : `/api/admin/preview?path=${encodeURIComponent(`/${doc?.slug || ""}`)}`;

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
            onClick={() => setNewPageOpen((v) => !v)}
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
            </label>
            <div className={styles.btnRow} style={{ alignSelf: "end" }}>
              <button type="submit" className={styles.btnPrimary} disabled={busy}>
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
        </form>
      )}

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      {dirty && (
        <div className={styles.alertWarn}>
          You have unsaved section or SEO changes. Save Draft or Publish before leaving.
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
                  onClick={() => loadDetail(item.id)}
                  className={
                    selectedId === item.id
                      ? `${styles.listItem} ${styles.listItemActive}`
                      : styles.listItem
                  }
                >
                  <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                    <strong>{item.title}</strong>
                    <span className={item.status === "published" ? styles.badgeLive : styles.badgeDraft}>
                      {item.status}
                    </span>
                  </div>
                  <small>
                    /{item.slug === "home" ? "" : item.slug}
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
                  <h2 style={{ margin: 0 }}>{doc.title}</h2>
                  <small>v{doc.version} · {doc.status}</small>
                </div>
                <div className={styles.btnRow}>
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.btnSecondary}
                  >
                    Draft Preview ↗
                  </a>
                  {canWrite && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={busy}
                      onClick={saveDraft}
                    >
                      Save Draft
                    </button>
                  )}
                  {canPublish && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy}
                      onClick={saveAndPublish}
                    >
                      Publish Live
                    </button>
                  )}
                  {canPublish && doc.status === "published" && doc.slug !== "home" && (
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
                      Internal Document Title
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
                      URL Slug (built-in slugs locked)
                      <input
                        className={styles.input}
                        disabled={doc.slug === "home" || doc.slug === "flights" || doc.slug === "hotels"}
                        value={slug}
                        onChange={(e) => {
                          setSlug(e.target.value.toLowerCase());
                          setDirty(true);
                        }}
                      />
                    </label>
                  </div>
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
                          <strong>Revision #{rev.revisionNumber}</strong>
                          <p style={{ margin: "2px 0" }}>{rev.summary}</p>
                          <small>{new Date(rev.createdAt * 1000).toLocaleString()}</small>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={busy}
                            onClick={() => restoreRevision(rev.id)}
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

        {/* End of splitLayout */}
      </div>

      {/* Full-width Responsive Live Section Preview */}
      <div className={styles.card}>
        <div className={styles.panelHeader} style={{ marginBottom: 10 }}>
          <div>
            <strong>Live Section Preview</strong>
            <p className={styles.panelSub} style={{ marginTop: 2 }}>
              Click any section below to focus it in the editor. Use &quot;Draft Preview ↗&quot; above for the full styled site.
            </p>
          </div>
          <div className={styles.btnRow}>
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
        </div>
      </div>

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
