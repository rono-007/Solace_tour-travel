"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

export default function TemplatesPanel({ staff, initialTemplateId = "" }) {
  const perms = new Set(staff?.permissions || []);
  const canWrite = perms.has("cms:write");
  const canPublish = perms.has("cms:publish");

  const [templates, setTemplates] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [doc, setDoc] = useState(null);
  const [content, setContent] = useState({});
  const [revisions, setRevisions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  async function loadTemplates(keepId = selectedId) {
    setError("");
    try {
      const list = await adminApi("/cms/documents?kind=template");
      const items = Array.isArray(list) ? list : [];
      setTemplates(items);
      const targetId = keepId || items[0]?.id;
      if (targetId) await loadDetail(targetId);
    } catch (e) {
      setError(e.message || "Failed to load templates.");
    }
  }

  async function loadDetail(id) {
    try {
      const [detail, revs] = await Promise.all([
        adminApi(`/cms/documents/${id}`),
        adminApi(`/cms/documents/${id}/revisions`).catch(() => []),
      ]);
      const draftData = detail.draft || detail.published || {};
      setSelectedId(detail.id);
      setDoc(detail);
      setContent(draftData.content || {});
      setRevisions(Array.isArray(revs) ? revs : []);
    } catch (e) {
      setError(e.message || "Failed to load template detail.");
    }
  }

  useAdminBreadcrumb("Templates", doc ? doc.title : "");

  useEffect(() => {
    loadTemplates(initialTemplateId || null);
  }, [initialTemplateId]);

  async function saveDraft() {
    if (!doc) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/cms/documents/${doc.id}`, {
        method: "PUT",
        body: {
          version: doc.version,
          title: doc.title,
          content,
          summary: "Updated shared template draft",
        },
      });
      await loadTemplates(doc.id);
      setNotice("Template draft saved.");
    } catch (e) {
      setError(e.message || "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function publishTemplate() {
    if (!doc || !canPublish) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await adminApi(`/cms/documents/${doc.id}`, {
        method: "PUT",
        body: {
          version: doc.version,
          title: doc.title,
          content,
          summary: "Template update before publish",
        },
      });
      await adminApi(`/cms/documents/${doc.id}/publish`, {
        method: "POST",
        body: { version: saved.version },
      });
      const revalOpts = { scope: "cms_template" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadTemplates(doc.id);
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Template published across live tour pages.");
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Published · refresh pending" });
        setNotice("Published · refresh pending");
      }
    } catch (e) {
      setError(e.message || "Publish failed.");
    } finally {
      setBusy(false);
    }
  }

  const labels = content.labels || {};
  const tokens = content.designTokens || {};

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Shared Page Templates</h1>
          <p className={styles.panelSub}>
            Control shared labels, empty states, section toggles, and bounded design tokens for tour category, destination, and package detail templates.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Template cache refreshed.");
        }}
      />

      <div className={styles.splitLayout}>
        <div className={styles.card}>
          <h3>Templates ({templates.length})</h3>
          <div className={styles.listStack}>
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className={
                  selectedId === tpl.id
                    ? `${styles.listItem} ${styles.listItemActive}`
                    : styles.listItem
                }
                onClick={() => loadDetail(tpl.id)}
              >
                <strong>{tpl.title}</strong>
                <small>{tpl.key} · {tpl.hasUnpublishedChanges ? "Staged draft" : "Published"}</small>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.card}>
          {!doc ? (
            <p>Select a template.</p>
          ) : (
            <div className={styles.formGrid}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 style={{ margin: 0 }}>{doc.title}</h2>
                  <small>Key: {doc.key} · v{doc.version}</small>
                </div>
                <div className={styles.btnRow}>
                  {canWrite && (
                    <button type="button" className={styles.btnSecondary} disabled={busy} onClick={saveDraft}>
                      Save Draft
                    </button>
                  )}
                  {canPublish && (
                    <button type="button" className={styles.btnPrimary} disabled={busy} onClick={publishTemplate}>
                      Publish Template
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Eyebrow
                  <input
                    className={styles.input}
                    value={content.eyebrow || ""}
                    onChange={(e) => setContent({ ...content, eyebrow: e.target.value })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Back Link Label
                  <input
                    className={styles.input}
                    value={content.backLinkLabel || ""}
                    onChange={(e) => setContent({ ...content, backLinkLabel: e.target.value })}
                  />
                </label>
              </div>

              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Lead Prefix
                  <input
                    className={styles.input}
                    value={content.leadPrefix || ""}
                    onChange={(e) => setContent({ ...content, leadPrefix: e.target.value })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Empty State Title
                  <input
                    className={styles.input}
                    value={content.emptyStateTitle || ""}
                    onChange={(e) => setContent({ ...content, emptyStateTitle: e.target.value })}
                  />
                </label>
              </div>

              <label className={styles.fieldLabel}>
                Empty State Message
                <input
                  className={styles.input}
                  value={content.emptyStateMessage || ""}
                  onChange={(e) => setContent({ ...content, emptyStateMessage: e.target.value })}
                />
              </label>

              <div className={styles.row2}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={content.showItineraryTimeline !== false}
                    onChange={(e) =>
                      setContent({ ...content, showItineraryTimeline: e.target.checked })
                    }
                  />
                  Show Day-by-Day Itinerary Timeline
                </label>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={content.showEnquirySidebar !== false}
                    onChange={(e) =>
                      setContent({ ...content, showEnquirySidebar: e.target.checked })
                    }
                  />
                  Show Enquiry Form Sidebar
                </label>
              </div>

              <div className={styles.card}>
                <h3>Bounded Design Tokens</h3>
                <div className={styles.row3}>
                  <label className={styles.fieldLabel}>
                    Default Theme
                    <select
                      className={styles.select}
                      value={tokens.defaultTheme || "solace"}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          designTokens: { ...tokens, defaultTheme: e.target.value },
                        })
                      }
                    >
                      <option value="solace">solace</option>
                      <option value="alpine">alpine</option>
                      <option value="lagoon">lagoon</option>
                      <option value="terracotta">terracotta</option>
                      <option value="heritage">heritage</option>
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    Accent Tone
                    <select
                      className={styles.select}
                      value={tokens.accentTone || "forest"}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          designTokens: { ...tokens, accentTone: e.target.value },
                        })
                      }
                    >
                      <option value="forest">forest</option>
                      <option value="bronze">bronze</option>
                      <option value="ocean">ocean</option>
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    Card Radius
                    <select
                      className={styles.select}
                      value={tokens.cardRadius || "22px"}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          designTokens: { ...tokens, cardRadius: e.target.value },
                        })
                      }
                    >
                      <option value="16px">16px</option>
                      <option value="22px">22px</option>
                      <option value="28px">28px</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className={styles.card}>
                <h3>Shared Section Labels</h3>
                <div className={styles.row2}>
                  <label className={styles.fieldLabel}>
                    Itinerary Heading
                    <input
                      className={styles.input}
                      value={labels.itineraryHeading || ""}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          labels: { ...labels, itineraryHeading: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Inclusions Heading
                    <input
                      className={styles.input}
                      value={labels.inclusionsHeading || ""}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          labels: { ...labels, inclusionsHeading: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Exclusions Heading
                    <input
                      className={styles.input}
                      value={labels.exclusionsHeading || ""}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          labels: { ...labels, exclusionsHeading: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Enquiry Heading
                    <input
                      className={styles.input}
                      value={labels.enquiryHeading || ""}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          labels: { ...labels, enquiryHeading: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>
              </div>

              {revisions.length > 0 && (
                <div className={styles.card}>
                  <h3>Revision History ({revisions.length})</h3>
                  {revisions.slice(0, 5).map((r) => (
                    <div key={r.id} style={{ padding: "6px 0", borderBottom: "1px solid #e7ebe4" }}>
                      <strong>#{r.revisionNumber}</strong> — {r.summary} ({new Date(r.createdAt * 1000).toLocaleString()})
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
