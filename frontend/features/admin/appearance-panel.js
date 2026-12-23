"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

export default function AppearancePanel({ staff }) {
  const canAppearance = new Set(staff?.permissions || []).has("cms:appearance");

  const [tab, setTab] = useState("appearance");
  const [appDoc, setAppDoc] = useState(null);
  const [appContent, setAppContent] = useState(null);
  const [copyDoc, setCopyDoc] = useState(null);
  const [copyContent, setCopyContent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [pickerField, setPickerField] = useState(null); // "logo" | "logoText"

  useAdminBreadcrumb("Header & Footer", tab === "copy" ? "Interface Copy" : "Brand & Navigation");

  async function loadAll() {
    setError("");
    try {
      const [docsApp, docsCopy] = await Promise.all([
        adminApi("/cms/documents?kind=appearance"),
        adminApi("/cms/documents?kind=copy"),
      ]);
      const appItem = Array.isArray(docsApp) ? docsApp[0] : null;
      const copyItem = Array.isArray(docsCopy) ? docsCopy[0] : null;
      if (appItem) {
        const detail = await adminApi(`/cms/documents/${appItem.id}`);
        setAppDoc(detail);
        setAppContent((detail.draft || detail.published)?.content || {});
      }
      if (copyItem) {
        const detail = await adminApi(`/cms/documents/${copyItem.id}`);
        setCopyDoc(detail);
        setCopyContent((detail.draft || detail.published)?.content || {});
      }
    } catch (e) {
      setError(e.message || "Failed to load global appearance & shared copy.");
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveAndPublishDoc(targetDoc, nextContent, label) {
    if (!targetDoc) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await adminApi(`/cms/documents/${targetDoc.id}`, {
        method: "PUT",
        body: {
          version: targetDoc.version,
          title: targetDoc.title,
          content: nextContent,
          summary: `Updated ${label}`,
        },
      });
      await adminApi(`/cms/documents/${targetDoc.id}/publish`, {
        method: "POST",
        body: { version: saved.version },
      });
      const revalOpts = { scope: "cms_appearance", path: "/" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll();
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice(`${label} published and site navigation/copy revalidated.`);
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Published · refresh pending" });
        setNotice("Published · refresh pending");
      }
    } catch (e) {
      setError(e.message || `Failed to save ${label}.`);
    } finally {
      setBusy(false);
    }
  }

  const navItems = appContent?.navItems || [];
  const footerColumns = appContent?.footerColumns || [];
  const socialLinks = appContent?.socialLinks || [];
  const contact = appContent?.contact || {};

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Site design</h1>
          <p className={styles.panelSub}>
            Choose the details that appear across your website.
          </p>
        </div>
        <div className={styles.tabBar} style={{ borderBottom: 0, marginBottom: 0 }}>
          <button
            type="button"
            className={tab === "appearance" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn}
            onClick={() => setTab("appearance")}
          >
            Header, Footer & Menus
          </button>
          <button
            type="button"
            className={tab === "copy" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn}
            onClick={() => setTab("copy")}
          >
            Website text
          </button>
          <Link href="/admin/templates" className={styles.tabBtn}>Page layouts</Link>
        </div>
      </div>

      {!canAppearance && (
        <div className={styles.alertWarn}>
          Read-only view: global appearance and shared copy updates require the cms:appearance permission.
        </div>
      )}
      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Site navigation/copy cache refreshed.");
        }}
      />

      {tab === "appearance" && appContent && (
        <div className={styles.formGrid}>
          <div className={styles.card}>
            <h2>Logo and header button</h2>
            <div className={styles.row2}>
              <label className={styles.fieldLabel}>
                Brand Name
                <input
                  className={styles.input}
                  value={appContent.brandName || ""}
                  onChange={(e) => setAppContent({ ...appContent, brandName: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Tagline
                <input
                  className={styles.input}
                  value={appContent.brandTagline || ""}
                  onChange={(e) => setAppContent({ ...appContent, brandTagline: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Logo Image URL
                <div className={styles.btnRow}>
                  <input
                    className={styles.input}
                    style={{ flex: 1 }}
                    value={appContent.logoUrl || ""}
                    onChange={(e) => setAppContent({ ...appContent, logoUrl: e.target.value })}
                  />
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setPickerField("logo")}
                  >
                    Pick
                  </button>
                </div>
              </label>
              <label className={styles.fieldLabel}>
                Wordmark / Logo Text URL
                <div className={styles.btnRow}>
                  <input
                    className={styles.input}
                    style={{ flex: 1 }}
                    value={appContent.logoTextUrl || ""}
                    onChange={(e) => setAppContent({ ...appContent, logoTextUrl: e.target.value })}
                  />
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setPickerField("logoText")}
                  >
                    Pick
                  </button>
                </div>
              </label>
              <label className={styles.fieldLabel}>
                Header Primary Button Label
                <input
                  className={styles.input}
                  value={appContent.headerCtaLabel || ""}
                  onChange={(e) => setAppContent({ ...appContent, headerCtaLabel: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Unavailable Fallback Label
                <input
                  className={styles.input}
                  value={appContent.headerUnavailableLabel || ""}
                  onChange={(e) =>
                    setAppContent({ ...appContent, headerUnavailableLabel: e.target.value })
                  }
                />
              </label>
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.panelHeader} style={{ marginBottom: 10 }}>
              <h2>Top Navigation Items</h2>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() =>
                  setAppContent({
                    ...appContent,
                    navItems: [
                      ...navItems,
                      { id: `nav-${Date.now()}`, label: "New Link", href: "/", kind: "link" },
                    ],
                  })
                }
              >
                + Add Menu Item
              </button>
            </div>
            {navItems.map((item, idx) => (
              <div key={item.id || idx} className={styles.row3} style={{ marginBottom: 10 }}>
                <input
                  className={styles.input}
                  value={item.label}
                  onChange={(e) => {
                    const next = [...navItems];
                    next[idx] = { ...item, label: e.target.value };
                    setAppContent({ ...appContent, navItems: next });
                  }}
                />
                <input
                  className={styles.input}
                  value={item.href}
                  onChange={(e) => {
                    const next = [...navItems];
                    next[idx] = { ...item, href: e.target.value };
                    setAppContent({ ...appContent, navItems: next });
                  }}
                />
                <div className={styles.btnRow}>
                  <select
                    className={styles.select}
                    value={item.kind || "link"}
                    onChange={(e) => {
                      const next = [...navItems];
                      next[idx] = { ...item, kind: e.target.value };
                      setAppContent({ ...appContent, navItems: next });
                    }}
                  >
                    <option value="link">link</option>
                    <option value="tours-dropdown">tours-dropdown</option>
                  </select>
                  <button
                    type="button"
                    className={styles.btnDanger}
                    onClick={() =>
                      setAppContent({
                        ...appContent,
                        navItems: navItems.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Del
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={styles.card}>
            <h2>Footer Copy, Contact & Columns</h2>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>
                Footer Brand Summary
                <textarea
                  className={styles.textarea}
                  value={appContent.footerSummary || ""}
                  onChange={(e) => setAppContent({ ...appContent, footerSummary: e.target.value })}
                />
              </label>
              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Footer CTA Heading
                  <input
                    className={styles.input}
                    value={appContent.footerCtaHeading || ""}
                    onChange={(e) =>
                      setAppContent({ ...appContent, footerCtaHeading: e.target.value })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Footer CTA Primary Label
                  <input
                    className={styles.input}
                    value={appContent.footerCtaPrimaryLabel || ""}
                    onChange={(e) =>
                      setAppContent({ ...appContent, footerCtaPrimaryLabel: e.target.value })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Footer CTA Fallback Label
                  <input
                    className={styles.input}
                    value={appContent.footerCtaFallbackLabel || ""}
                    onChange={(e) =>
                      setAppContent({ ...appContent, footerCtaFallbackLabel: e.target.value })
                    }
                    placeholder="Browse itineraries"
                  />
                </label>
              </div>
              <label className={styles.fieldLabel}>
                Footer CTA Body
                <input
                  className={styles.input}
                  value={appContent.footerCtaBody || ""}
                  onChange={(e) => setAppContent({ ...appContent, footerCtaBody: e.target.value })}
                />
              </label>
              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Public Phone
                  <input
                    className={styles.input}
                    value={contact.phoneDisplay || ""}
                    onChange={(e) =>
                      setAppContent({
                        ...appContent,
                        contact: { ...contact, phoneDisplay: e.target.value },
                      })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Public Support Email
                  <input
                    className={styles.input}
                    value={contact.supportEmail || ""}
                    onChange={(e) =>
                      setAppContent({
                        ...appContent,
                        contact: { ...contact, supportEmail: e.target.value },
                      })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Office Address
                  <input
                    className={styles.input}
                    value={contact.address || ""}
                    onChange={(e) =>
                      setAppContent({
                        ...appContent,
                        contact: { ...contact, address: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Copyright Text
                  <input
                    className={styles.input}
                    value={appContent.copyrightText || ""}
                    onChange={(e) =>
                      setAppContent({ ...appContent, copyrightText: e.target.value })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Back-to-Top Label
                  <input
                    className={styles.input}
                    value={appContent.backToTopLabel || ""}
                    onChange={(e) =>
                      setAppContent({ ...appContent, backToTopLabel: e.target.value })
                    }
                  />
                </label>
              </div>

              <div>
                <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
                  <strong>Social Links</strong>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() =>
                      setAppContent({
                        ...appContent,
                        socialLinks: [...socialLinks, { label: "Instagram", url: "https://instagram.com" }],
                      })
                    }
                  >
                    + Add Social
                  </button>
                </div>
                {socialLinks.map((soc, idx) => (
                  <div key={idx} className={styles.row3} style={{ marginBottom: 8 }}>
                    <input
                      className={styles.input}
                      value={soc.label}
                      onChange={(e) => {
                        const next = [...socialLinks];
                        next[idx] = { ...soc, label: e.target.value };
                        setAppContent({ ...appContent, socialLinks: next });
                      }}
                    />
                    <input
                      className={styles.input}
                      value={soc.url}
                      onChange={(e) => {
                        const next = [...socialLinks];
                        next[idx] = { ...soc, url: e.target.value };
                        setAppContent({ ...appContent, socialLinks: next });
                      }}
                    />
                    <button
                      type="button"
                      className={styles.btnDanger}
                      onClick={() =>
                        setAppContent({
                          ...appContent,
                          socialLinks: socialLinks.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
                  <strong>Footer Link Columns ({footerColumns.length})</strong>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() =>
                      setAppContent({
                        ...appContent,
                        footerColumns: [
                          ...footerColumns,
                          { heading: "Company", links: [{ label: "Home", href: "/" }] },
                        ],
                      })
                    }
                  >
                    + Add Column
                  </button>
                </div>
                {footerColumns.map((col, cIdx) => (
                  <div key={cIdx} className={styles.card} style={{ marginBottom: 8 }}>
                    <div className={styles.panelHeader} style={{ marginBottom: 6 }}>
                      <input
                        className={styles.input}
                        style={{ maxWidth: 260 }}
                        value={col.heading}
                        onChange={(e) => {
                          const next = [...footerColumns];
                          next[cIdx] = { ...col, heading: e.target.value };
                          setAppContent({ ...appContent, footerColumns: next });
                        }}
                      />
                      <button
                        type="button"
                        className={styles.btnDanger}
                        onClick={() =>
                          setAppContent({
                            ...appContent,
                            footerColumns: footerColumns.filter((_, i) => i !== cIdx),
                          })
                        }
                      >
                        Remove Column
                      </button>
                    </div>
                    <textarea
                      className={styles.textarea}
                      rows={3}
                      value={(col.links || []).map((l) => `${l.label} | ${l.href}`).join("\n")}
                      onChange={(e) => {
                        const links = e.target.value
                          .split("\n")
                          .map((line) => line.split("|"))
                          .filter(([l, h]) => l?.trim() && h?.trim())
                          .map(([label, href]) => ({ label: label.trim(), href: href.trim() }));
                        const next = [...footerColumns];
                        next[cIdx] = { ...col, links };
                        setAppContent({ ...appContent, footerColumns: next });
                      }}
                    />
                    <small>Format: Label | /href (one per line)</small>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {canAppearance && (
            <div>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={busy}
                onClick={() => saveAndPublishDoc(appDoc, appContent, "Global Appearance")}
              >
                {busy ? "Publishing..." : "Publish Appearance Changes"}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "copy" && copyContent && (
        <div className={styles.card}>
          <h2>Search and form messages</h2>
          <div className={styles.formGrid}>
            <h3>Search Bar</h3>
            <div className={styles.row3}>
              {Object.entries(copyContent.finder || {}).map(([k, v]) => (
                <label key={k} className={styles.fieldLabel}>
                  {k}
                  <input
                    className={styles.input}
                    value={v || ""}
                    onChange={(e) =>
                      setCopyContent({
                        ...copyContent,
                        finder: { ...copyContent.finder, [k]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </div>

            <h3>Enquiry Forms</h3>
            <div className={styles.row3}>
              {Object.entries(copyContent.forms || {}).map(([k, v]) => (
                <label key={k} className={styles.fieldLabel}>
                  {k}
                  <input
                    className={styles.input}
                    value={v || ""}
                    onChange={(e) =>
                      setCopyContent({
                        ...copyContent,
                        forms: { ...copyContent.forms, [k]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </div>

            <h3>Unavailable & Error Pages</h3>
            <div className={styles.row3}>
              {Object.entries(copyContent.errors || {}).map(([k, v]) => (
                <label key={k} className={styles.fieldLabel}>
                  {k}
                  <input
                    className={styles.input}
                    value={v || ""}
                    onChange={(e) =>
                      setCopyContent({
                        ...copyContent,
                        errors: { ...copyContent.errors, [k]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </div>

            {canAppearance && (
              <div>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy}
                  onClick={() => saveAndPublishDoc(copyDoc, copyContent, "Shared UI Copy")}
                >
                  {busy ? "Publishing..." : "Publish Shared UI Copy"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <MediaPickerModal
        open={Boolean(pickerField)}
        onClose={() => setPickerField(null)}
        onSelect={(media) => {
          if (!appContent) return;
          if (pickerField === "logo") {
            setAppContent({ ...appContent, logoMediaId: media.id, logoUrl: media.url });
          } else if (pickerField === "logoText") {
            setAppContent({ ...appContent, logoTextMediaId: media.id, logoTextUrl: media.url });
          }
        }}
      />
    </div>
  );
}
