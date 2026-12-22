"use client";

import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { convertImageToWebp } from "./convert-to-webp";
import styles from "./admin.module.css";

export default function MediaPickerModal({
  open,
  onClose,
  onSelect,
  title = "Choose a Photo",
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadAlt, setUploadAlt] = useState("");
  const [uploadFolder, setUploadFolder] = useState("tours");

  async function loadMedia() {
    setLoading(true);
    setError("");
    try {
      const data = await adminApi("/media?limit=50");
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message || "Could not load photos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) loadMedia();
  }, [open]);

  async function handleQuickUpload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form?.elements?.file;
    const file = fileInput?.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const processed = await convertImageToWebp(file);
      const fd = new FormData();
      fd.append("file", processed.file);
      fd.append("folder", uploadFolder);
      fd.append("kind", "cover");
      fd.append("alt", uploadAlt.trim() || processed.file.name);
      fd.append("status", "published");
      const created = await adminApi("/media", { method: "POST", body: fd });
      setUploadAlt("");
      form?.reset();
      await loadMedia();
      if (created?.id) {
        onSelect(created);
        onClose();
      }
    } catch (e) {
      setError(e.message || "Could not upload photo.");
    } finally {
      setUploading(false);
    }
  }

  if (!open) return null;

  return (
    <div className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-label={title}>
      <div className={styles.modalPanel}>
        <div className={styles.panelHeader} style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button type="button" className={styles.btnSecondary} onClick={onClose}>
            Close
          </button>
        </div>

        {error && <div className={styles.alertError} style={{ marginBottom: 12 }}>{error}</div>}

        <form onSubmit={handleQuickUpload} className={styles.card} style={{ marginBottom: 16 }}>
          <strong style={{ display: "block", marginBottom: 8 }}>Upload a new photo</strong>
          <div className={styles.row3}>
            <label className={styles.fieldLabel}>
              Choose photo
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
            </label>
            <label className={styles.fieldLabel}>
              Section
              <select
                className={styles.select}
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
              >
                <option value="tours">Tours</option>
                <option value="destinations">Destinations</option>
                <option value="promotions">Offers</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Description
              <input
                className={styles.input}
                value={uploadAlt}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder="Short description of what is in the photo"
              />
            </label>
          </div>
          <div style={{ marginTop: 10 }}>
            <button type="submit" className={styles.btnPrimary} disabled={uploading}>
              {uploading ? "Uploading..." : "Upload & use photo"}
            </button>
          </div>
        </form>

        {loading ? (
          <p>Loading photos...</p>
        ) : (
          <div className={styles.mediaGrid}>
            {items.map((item) => (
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
                    {item.width}×{item.height} · {item.status === "published" ? "Public" : "Hidden"}
                  </small>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                  >
                    Select
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
