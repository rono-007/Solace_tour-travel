"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import { convertImageToWebp } from "./convert-to-webp";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

const OWNER_LABELS = {
  destination: "Destination",
  package: "Tour",
  promotion: "Offer",
  cms_document: "Page",
};

export default function MediaPanel({ staff }) {
  const canWrite = new Set(staff?.permissions || []).has("media:write");
  const [items, setItems] = useState([]);
  const [refsById, setRefsById] = useState({});
  const [folder, setFolder] = useState("tours");
  const [kind, setKind] = useState("cover");
  const [alt, setAlt] = useState("");
  const [status, setStatus] = useState("published");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  useAdminBreadcrumb("Media", "Photos & Banners");

  async function loadMedia() {
    setError("");
    try {
      const data = await adminApi("/media?limit=50");
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message || "Could not load photos.");
    }
  }

  useEffect(() => {
    loadMedia();
  }, []);

  async function handleUpload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = form?.elements?.file?.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const processed = await convertImageToWebp(file);
      const fd = new FormData();
      fd.append("file", processed.file);
      fd.append("folder", folder);
      fd.append("kind", kind);
      fd.append("alt", alt.trim() || processed.file.name);
      fd.append("status", status);
      await adminApi("/media", { method: "POST", body: fd });
      setAlt("");
      form?.reset();
      await loadMedia();
      setNotice("Photo uploaded.");
    } catch (e) {
      setError(e.message || "Could not upload photo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReplace(item, file) {
    if (!item?.id || !file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const processed = await convertImageToWebp(file);
      const fd = new FormData();
      fd.append("file", processed.file);
      fd.append("version", String(item.version ?? 1));
      await adminApi(`/media/${item.id}`, { method: "PUT", body: fd });
      const reval = await triggerFrontendRevalidate({ scope: "media" });
      await loadMedia();
      if (refsById[item.id]) {
        await inspectReferences(item.id);
      }
      setNotice(
        reval.ok
          ? "Photo replaced."
          : "Photo replaced. Website update is still finishing.",
      );
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({
          options: { scope: "media" },
          error: reval.error,
          label: "Replaced · update pending",
        });
      }
    } catch (e) {
      if (e.status === 409) {
        setError("Someone else updated this photo. Refreshing the list...");
        await loadMedia();
      } else {
        setError(e.message || "Could not replace photo.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function inspectReferences(id) {
    setError("");
    try {
      const refs = await adminApi(`/media/${id}/references`);
      setRefsById((prev) => ({ ...prev, [id]: refs }));
    } catch (e) {
      setError(e.message || "Could not check where this photo is used.");
    }
  }

  async function handleDelete(id) {
    if (!window.confirm("Delete this photo permanently?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/media/${id}`, { method: "DELETE" });
      await loadMedia();
      setNotice("Photo deleted.");
    } catch (e) {
      setError(e.message || "This photo is still being used on the website.");
      if (e.status === 409) {
        await inspectReferences(id);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Media Library</h1>
          <p className={styles.panelSub}>
            Upload, replace, and organize photos for your website.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Website updated.");
        }}
      />

      {canWrite && (
        <form id="upload" onSubmit={handleUpload} className={styles.card}>
          <h2>Upload Photo</h2>
          <div className={styles.row3}>
            <label className={styles.fieldLabel}>
              Choose photo
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
            </label>
            <label className={styles.fieldLabel}>
              Section
              <select className={styles.select} value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="tours">Tours</option>
                <option value="destinations">Destinations</option>
                <option value="promotions">Offers</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Type
              <select className={styles.select} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="cover">Cover photo</option>
                <option value="gallery">Gallery photo</option>
                <option value="banner">Offer banner</option>
              </select>
            </label>
          </div>
          <div className={styles.row2} style={{ marginTop: 10 }}>
            <label className={styles.fieldLabel}>
              Description
              <input
                className={styles.input}
                value={alt}
                onChange={(e) => setAlt(e.target.value)}
                placeholder="Short description of what is in the photo"
              />
            </label>
            <label className={styles.fieldLabel}>
              Visibility
              <select className={styles.select} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="published">Public</option>
                <option value="draft">Hidden (staff only)</option>
              </select>
            </label>
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="submit" className={styles.btnPrimary} disabled={busy}>
              {busy ? "Uploading..." : "Upload Photo"}
            </button>
          </div>
        </form>
      )}

      <div className={styles.mediaGrid}>
        {items.map((item) => {
          const refs = refsById[item.id];
          return (
            <div key={item.id} className={styles.mediaCard}>
              <div className={styles.mediaThumb}>
                <img
                  src={item.url?.startsWith("/assets/") ? item.url : `/api/admin/media/${item.id}/raw`}
                  alt={item.alt || "Photo"}
                />
              </div>
              <div className={styles.mediaMeta}>
                <strong>{item.alt || "Untitled photo"}</strong>
                <small>
                  {item.width}×{item.height} · {Math.round((item.sizeBytes || 0) / 1024)} KB ·{" "}
                  {item.status === "published" ? "Public" : "Hidden"}
                </small>
                <details>
                  <summary>Photo options</summary>
                {refs && (
                  <div style={{ display: "grid", gap: 4 }}>
                    <small className={styles.badge}>
                      Destinations: {refs.destinations} · Tours: {refs.packages} · Offers: {refs.promotions} · Pages: {refs.cmsDocuments}
                    </small>
                    {Array.isArray(refs.items) && refs.items.length > 0 && (
                      <div style={{ display: "grid", gap: 2, fontSize: "0.75rem", color: "#475569" }}>
                        {refs.items.map((ref, idx) => (
                          <div key={`${ref.ownerType}-${ref.ownerId}-${ref.scope}-${idx}`}>
                            <strong>[{ref.scope === "live" ? "Live" : "Draft"}]</strong>{" "}
                            {OWNER_LABELS[ref.ownerType] || ref.ownerType}: {ref.title || ref.slug}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className={styles.btnRow}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => inspectReferences(item.id)}
                  >
                    Used on
                  </button>
                  {canWrite && (
                    <>
                      <label className={styles.btnSecondary} style={{ cursor: "pointer" }}>
                        Replace
                        <input
                          type="file"
                          hidden
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) handleReplace(item, f);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className={styles.btnDanger}
                        disabled={busy}
                        onClick={() => handleDelete(item.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
                </details>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
