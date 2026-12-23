"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

const ALLOWLIST_KEYS = [
  { key: "whatsapp_number", label: "WhatsApp Business Number", isPublic: true },
  { key: "agency_name", label: "Agency Name", isPublic: true },
  { key: "support_email", label: "Public Support Email", isPublic: true },
  { key: "default_currency", label: "Default Currency", isPublic: true },
  { key: "booking_notice", label: "Booking Notice", isPublic: true },
];

export default function SettingsPanel({ staff }) {
  const perms = new Set(staff?.permissions || []);
  const canSettings = perms.has("settings:write");
  const canRedirects = perms.has("cms:redirects");

  useEffect(() => {
    if (window.location.hash === "#redirects") {
      const section = document.getElementById("redirects");
      section.open = true;
      section.scrollIntoView();
    }
  }, []);

  const [settings, setSettings] = useState([]);
  const [redirects, setRedirects] = useState([]);
  const [editKey, setEditKey] = useState("whatsapp_number");
  const [editVal, setEditVal] = useState("");
  const [editPublic, setEditPublic] = useState(true);
  const [fromPath, setFromPath] = useState("");
  const [toPath, setToPath] = useState("");
  const [statusCode, setStatusCode] = useState(301);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  useAdminBreadcrumb("Settings", "Business & redirects");

  async function loadAll() {
    setError("");
    try {
      const [s, r] = await Promise.all([
        perms.has("settings:read") ? adminApi("/settings").catch(() => []) : [],
        perms.has("cms:read") ? adminApi("/cms/redirects").catch(() => []) : [],
      ]);
      const sList = Array.isArray(s) ? s : [];
      setSettings(sList);
      setRedirects(Array.isArray(r) ? r : []);
      const match = sList.find((x) => x.key === editKey);
      if (match) {
        setEditVal(String(match.value ?? ""));
        setEditPublic(Boolean(match.isPublic));
      }
    } catch (e) {
      setError(e.message || "Failed to load settings and redirects.");
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveSetting(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const existing = settings.find((s) => s.key === editKey);
      await adminApi(`/settings/${editKey}`, {
        method: "PUT",
        body: {
          ...(existing?.version ? { version: existing.version } : {}),
          value: editVal,
          isPublic: editPublic,
          description: ALLOWLIST_KEYS.find((k) => k.key === editKey)?.label || "",
        },
      });
      const revalOpts = { scope: "settings", path: "/" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll();
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice(`Setting "${editKey}" saved and revalidated.`);
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Saved · refresh pending" });
        setNotice(`Setting "${editKey}" saved (refresh pending).`);
      }
    } catch (e) {
      setError(e.message || "Failed to save setting.");
    } finally {
      setBusy(false);
    }
  }

  async function createRedirect(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi("/cms/redirects", {
        method: "POST",
        body: {
          fromPath: fromPath.trim(),
          toPath: toPath.trim(),
          statusCode: Number(statusCode),
          isActive: true,
        },
      });
      setFromPath("");
      setToPath("");
      await loadAll();
      setNotice("Redirect saved cleanly.");
    } catch (e) {
      setError(e.message || "Failed to create redirect.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteRedirect(id) {
    setBusy(true);
    setError("");
    try {
      await adminApi(`/cms/redirects/${id}`, { method: "DELETE" });
      await loadAll();
      setNotice("Redirect removed.");
    } catch (e) {
      setError(e.message || "Could not remove redirect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Settings</h1>
          <p className={styles.panelSub}>
            Manage the contact and booking details shown to travellers.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Settings saved and site config cache refreshed.");
        }}
      />

      <div className={styles.formGrid}>
        <div className={styles.card}>
          <h2>Business details</h2>
          {settings.length > 0 && (
            <div className={styles.catDividerList} style={{ marginBottom: 16 }}>
              {settings.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={styles.catListRow}
                  style={
                    editKey === s.key ? { background: "var(--pine-soft)" } : undefined
                  }
                  onClick={() => {
                    setEditKey(s.key);
                    setEditVal(String(s.value ?? ""));
                    setEditPublic(Boolean(s.isPublic));
                  }}
                >
                  <div className={styles.catRowBody}>
                    <span className={styles.catRowTitle} style={{ fontSize: 16 }}>
                      {ALLOWLIST_KEYS.find((item) => item.key === s.key)?.label || s.key}
                    </span>
                    <span className={styles.catRowMeta}>{String(s.value ?? "") || "Not set"}</span>
                  </div>
                  <span className={s.isPublic ? styles.badgeLive : styles.badge}>
                    {s.isPublic ? "Public" : "Internal"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {canSettings && (
            <form onSubmit={saveSetting} className={styles.formGrid}>
              <label className={styles.fieldLabel}>
                Setting
                <select
                  className={styles.select}
                  value={editKey}
                  onChange={(e) => {
                    const k = e.target.value;
                    setEditKey(k);
                    const match = settings.find((x) => x.key === k);
                    setEditVal(match ? String(match.value ?? "") : "");
                    setEditPublic(match ? Boolean(match.isPublic) : true);
                  }}
                >
                  {ALLOWLIST_KEYS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Value
                <input
                  className={styles.input}
                  required
                  value={editVal}
                  placeholder={editKey === "whatsapp_number" ? "917044449991 (country code + number, no +)" : ""}
                  onChange={(e) => setEditVal(e.target.value)}
                />
                {editKey === "whatsapp_number" && (
                  <small className={styles.panelSub}>
                    Include the country code with no + or spaces (for India, prefix with 91, e.g. 917044449991).
                  </small>
                )}
              </label>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={editPublic}
                  onChange={(e) => setEditPublic(e.target.checked)}
                />
                Show this detail on the public website
              </label>
              <div>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  Save setting
                </button>
              </div>
            </form>
          )}
        </div>

        <details id="redirects" className={styles.card}>
          <summary>Advanced · URL redirects ({redirects.length})</summary>
          {canRedirects && (
            <form onSubmit={createRedirect} className={styles.formGrid} style={{ marginBottom: 16 }}>
              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  From Path
                  <input
                    className={styles.input}
                    required
                    value={fromPath}
                    onChange={(e) => setFromPath(e.target.value)}
                    placeholder="/old-slug"
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Target Path / URL
                  <input
                    className={styles.input}
                    required
                    value={toPath}
                    onChange={(e) => setToPath(e.target.value)}
                    placeholder="/tours/honeymoon/sikkim"
                  />
                </label>
                <label className={styles.fieldLabel}>
                  HTTP Code
                  <select
                    className={styles.select}
                    value={statusCode}
                    onChange={(e) => setStatusCode(Number(e.target.value))}
                  >
                    <option value={301}>301 Permanent</option>
                    <option value={302}>302 Temporary</option>
                  </select>
                </label>
              </div>
              <div>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  Add redirect
                </button>
              </div>
            </form>
          )}

          <div className={styles.catDividerList}>
            {redirects.map((r) => (
              <div key={r.id} className={`${styles.catListRow} ${styles.catListRowStatic}`}>
                <div className={styles.catRowBody}>
                  <strong>{r.fromPath} → {r.toPath}</strong>
                  <span className={styles.catRowMeta}>
                    {r.statusCode === 301 ? "Permanent (301)" : "Temporary (302)"} · {r.isActive ? "Active" : "Paused"}
                  </span>
                </div>
                {canRedirects && (
                  <button
                    type="button"
                    className={styles.btnDanger}
                    disabled={busy}
                    onClick={() => deleteRedirect(r.id)}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
