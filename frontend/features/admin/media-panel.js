"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import { convertImageToWebp, formatKb } from "./convert-to-webp";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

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

  useAdminBreadcrumb("Media", "Asset Library");

  async function loadMedia() {
    setError("");
    try {
      const data = await adminApi("/media?limit=50");
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message || "Failed to load media library.");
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
      setNotice(
        processed.converted
          ? `Converted to WebP (${formatKb(processed.originalBytes)} → ${formatKb(processed.finalBytes)}) and uploaded to Neon Object Storage.`
          : "Image uploaded to Neon Object Storage.",
      );
    } catch (e) {
      setError(e.message || "Upload failed.");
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
      const webpSuffix = processed.converted
        ? ` (WebP: ${formatKb(processed.originalBytes)} → ${formatKb(processed.finalBytes)})`
        : "";
      setNotice(
        reval.ok
          ? `Image replaced under a new immutable object key${webpSuffix} and cache refreshed.`
          : `Image replaced under a new immutable object key${webpSuffix} (cache refresh pending: ${reval.error}).`,
      );
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({
          options: { scope: "media" },
          error: reval.error,
          label: "Replaced · refresh pending",
        });
      }
    } catch (e) {
      if (e.status === 409) {
        setError(
          "Version conflict: another editor modified or replaced this image. Reloading latest asset versions...",
        );
        await loadMedia();
      } else {
        setError(e.message || "Replacement failed.");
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
      setError(e.message || "Could not check references.");
    }
  }

  async function handleDelete(id) {
    if (!window.confirm("Delete this image from Neon Object Storage and D1?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/media/${id}`, { method: "DELETE" });
      await loadMedia();
      setNotice("Image deleted.");
    } catch (e) {
      setError(e.message || "Delete blocked while referenced.");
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
          <h1>Media Library (Neon Object Storage)</h1>
          <p className={styles.panelSub}>
            Upload JPEG, PNG, WebP, or AVIF images, replace assets safely, and verify dependencies before deletion.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Image cache refreshed.");
        }}
      />

      {canWrite && (
        <form onSubmit={handleUpload} className={styles.card}>
          <h2>Upload Image</h2>
          <div className={styles.row3}>
            <label className={styles.fieldLabel}>
              Image File
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
            </label>
            <label className={styles.fieldLabel}>
              Folder
              <select className={styles.select} value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="tours">tours</option>
                <option value="destinations">destinations</option>
                <option value="promotions">promotions</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Kind
              <select className={styles.select} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="cover">cover</option>
                <option value="gallery">gallery</option>
                <option value="banner">banner</option>
              </select>
            </label>
          </div>
          <div className={styles.row2} style={{ marginTop: 10 }}>
            <label className={styles.fieldLabel}>
              Alt Text
              <input
                className={styles.input}
                value={alt}
                onChange={(e) => setAlt(e.target.value)}
                placeholder="Descriptive alt text for accessibility and SEO"
              />
            </label>
            <label className={styles.fieldLabel}>
              Visibility
              <select className={styles.select} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="published">published</option>
                <option value="draft">draft (admin-only)</option>
              </select>
            </label>
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="submit" className={styles.btnPrimary} disabled={busy}>
              {busy ? "Uploading..." : "Upload Image"}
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
                <img src={`/api/admin/media/${item.id}/raw`} alt={item.alt || "Media asset"} />
              </div>
              <div className={styles.mediaMeta}>
                <strong>{item.alt || "Untitled asset"}</strong>
                <small>
                  {item.width}x{item.height} · {Math.round((item.sizeBytes || 0) / 1024)} KB · {item.status}
                </small>
                <small style={{ wordBreak: "break-all" }}>{item.url}</small>
                {refs && (
                  <div style={{ display: "grid", gap: 4 }}>
                    <small className={styles.badge}>
                      Refs — Dest: {refs.destinations}, Pkg: {refs.packages}, Promo: {refs.promotions}, CMS: {refs.cmsDocuments}
                    </small>
                    {Array.isArray(refs.items) && refs.items.length > 0 && (
                      <div style={{ display: "grid", gap: 2, fontSize: "0.75rem", color: "#475569" }}>
                        {refs.items.map((ref, idx) => (
                          <div key={`${ref.ownerType}-${ref.ownerId}-${ref.scope}-${idx}`}>
                            <strong>[{ref.scope === "live" ? "Live" : "Draft"}]</strong>{" "}
                            {ref.ownerType}: {ref.title || ref.slug || ref.ownerId}
                            {ref.slug ? ` (/${ref.slug})` : ""}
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
                    Refs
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
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
