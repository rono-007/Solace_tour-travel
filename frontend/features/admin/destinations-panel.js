"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import styles from "./admin.module.css";

const EMPTY_DEST = {
  id: null,
  version: 1,
  slug: "",
  name: "",
  country: "",
  region: "",
  classification: "international",
  summary: "",
  description: "",
  coverImageId: null,
  status: "draft",
  seo: { ...EMPTY_SEO },
  deletedAt: null,
};

const EMPTY_CAT = {
  id: null,
  version: 1,
  slug: "",
  label: "",
  caption: "",
  icon: "compass",
  sortOrder: 0,
  status: "published",
  seo: { ...EMPTY_SEO },
};

export default function DestinationsPanel({ staff }) {
  const canWrite = new Set(staff?.permissions || []).has("destinations:write");
  const [tab, setTab] = useState("destinations");
  const [destinations, setDestinations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [destForm, setDestForm] = useState(EMPTY_DEST);
  const [catForm, setCatForm] = useState(EMPTY_CAT);
  const [showDeleted, setShowDeleted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  useAdminBreadcrumb(
    "Destinations",
    tab === "categories"
      ? catForm.id
        ? catForm.label || "Edit Category"
        : "Tour Categories"
      : destForm.id
        ? destForm.name || "Edit Destination"
        : "All Destinations"
  );

  async function loadData() {
    setError("");
    try {
      const [d, c] = await Promise.all([
        adminApi(`/destinations?limit=50&includeDeleted=${showDeleted}`),
        adminApi("/destinations/categories"),
      ]);
      setDestinations(Array.isArray(d) ? d : []);
      setCategories(Array.isArray(c) ? c : []);
    } catch (e) {
      setError(e.message || "Failed to load destinations and categories.");
    }
  }

  useEffect(() => {
    loadData();
  }, [showDeleted]);

  async function saveDestination(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        slug: destForm.slug.trim(),
        name: destForm.name.trim(),
        country: destForm.country.trim(),
        region: destForm.region.trim(),
        classification: destForm.classification,
        summary: destForm.summary.trim(),
        description: destForm.description.trim(),
        coverImageId: destForm.coverImageId || null,
        seo: destForm.seo,
        status: destForm.status,
      };
      if (!destForm.id) {
        const created = await adminApi("/destinations", {
          method: "POST",
          body: payload,
        });
        setDestForm({ ...EMPTY_DEST, ...created, seo: { ...EMPTY_SEO, ...(created.seo || {}) } });
        setNotice("Destination created.");
      } else {
        const updated = await adminApi(`/destinations/${destForm.id}`, {
          method: "PATCH",
          body: { version: destForm.version, ...payload },
        });
        setDestForm({ ...EMPTY_DEST, ...updated, seo: { ...EMPTY_SEO, ...(updated.seo || {}) } });
        setNotice("Destination updated.");
      }
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadData();
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Saved · refresh pending" });
      }
    } catch (e) {
      setError(e.message || "Could not save destination.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteDestination(id) {
    if (!window.confirm("Soft delete this destination?")) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/destinations/${id}`, { method: "DELETE" });
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      setDestForm(EMPTY_DEST);
      await loadData();
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Destination deleted.");
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Deleted · refresh pending" });
        setNotice("Deleted · refresh pending");
      }
    } catch (e) {
      setError(e.message || "Delete failed.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreDestination(id, version) {
    setBusy(true);
    setError("");
    try {
      const restored = await adminApi(`/destinations/${id}/restore`, {
        method: "POST",
        body: { version },
      });
      setDestForm({ ...EMPTY_DEST, ...restored });
      await loadData();
      setNotice("Destination restored as draft.");
    } catch (e) {
      setError(e.message || "Restore failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        slug: catForm.slug.trim(),
        label: catForm.label.trim(),
        caption: catForm.caption.trim(),
        icon: catForm.icon.trim() || "compass",
        sortOrder: Number(catForm.sortOrder || 0),
        seo: catForm.seo,
        status: catForm.status,
      };
      if (!catForm.id) {
        const created = await adminApi("/destinations/categories", {
          method: "POST",
          body: payload,
        });
        setCatForm({ ...EMPTY_CAT, ...created, seo: { ...EMPTY_SEO, ...(created.seo || {}) } });
        setNotice("Category created.");
      } else {
        const updated = await adminApi(`/destinations/categories/${catForm.id}`, {
          method: "PATCH",
          body: { version: catForm.version, ...payload },
        });
        setCatForm({ ...EMPTY_CAT, ...updated, seo: { ...EMPTY_SEO, ...(updated.seo || {}) } });
        setNotice("Category updated.");
      }
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadData();
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Saved · refresh pending" });
      }
    } catch (e) {
      setError(e.message || "Could not save category.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Destinations & Categories</h1>
          <p className={styles.panelSub}>
            Manage tour destinations, travel styles, cover imagery, and taxonomy SEO.
          </p>
        </div>
        <div className={styles.tabBar} style={{ borderBottom: 0, marginBottom: 0 }}>
          <button
            type="button"
            className={tab === "destinations" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn}
            onClick={() => setTab("destinations")}
          >
            Destinations ({destinations.length})
          </button>
          <button
            type="button"
            className={tab === "categories" ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn}
            onClick={() => setTab("categories")}
          >
            Tour Categories ({categories.length})
          </button>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Catalogue cache refreshed.");
        }}
      />

      {tab === "destinations" ? (
        <div className={styles.splitLayout}>
          <div className={styles.card}>
            <div className={styles.panelHeader} style={{ marginBottom: 10 }}>
              <strong>Destinations</strong>
              {canWrite && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setDestForm(EMPTY_DEST)}
                >
                  + New
                </button>
              )}
            </div>
            <label className={styles.checkboxRow} style={{ marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
              />
              Include deleted
            </label>
            <div className={styles.listStack}>
              {destinations.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={
                    destForm.id === d.id
                      ? `${styles.listItem} ${styles.listItemActive}`
                      : styles.listItem
                  }
                  onClick={() =>
                    setDestForm({ ...EMPTY_DEST, ...d, seo: { ...EMPTY_SEO, ...(d.seo || {}) } })
                  }
                >
                  <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                    <strong>{d.name}</strong>
                    <span className={d.status === "published" ? styles.badgeLive : styles.badgeDraft}>
                      {d.status}
                    </span>
                  </div>
                  <small>/{d.slug} · {d.classification}</small>
                </button>
              ))}
            </div>
          </div>

          <form className={styles.card} onSubmit={saveDestination}>
            <h2>{destForm.id ? `Edit ${destForm.name}` : "New Destination"}</h2>
            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Name
                  <input
                    className={styles.input}
                    value={destForm.name}
                    onChange={(e) => setDestForm({ ...destForm, name: e.target.value })}
                    required
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Slug
                  <input
                    className={styles.input}
                    value={destForm.slug}
                    onChange={(e) =>
                      setDestForm({ ...destForm, slug: e.target.value.toLowerCase() })
                    }
                    required
                  />
                </label>
              </div>
              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Country
                  <input
                    className={styles.input}
                    value={destForm.country}
                    onChange={(e) => setDestForm({ ...destForm, country: e.target.value })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Region
                  <input
                    className={styles.input}
                    value={destForm.region}
                    onChange={(e) => setDestForm({ ...destForm, region: e.target.value })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Classification
                  <select
                    className={styles.select}
                    value={destForm.classification}
                    onChange={(e) =>
                      setDestForm({ ...destForm, classification: e.target.value })
                    }
                  >
                    <option value="domestic">domestic</option>
                    <option value="international">international</option>
                  </select>
                </label>
              </div>
              <label className={styles.fieldLabel}>
                Summary
                <input
                  className={styles.input}
                  value={destForm.summary}
                  onChange={(e) => setDestForm({ ...destForm, summary: e.target.value })}
                  required
                />
              </label>
              <label className={styles.fieldLabel}>
                Description
                <textarea
                  className={styles.textarea}
                  rows={4}
                  value={destForm.description}
                  onChange={(e) =>
                    setDestForm({ ...destForm, description: e.target.value })
                  }
                  required
                />
              </label>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Status
                  <select
                    className={styles.select}
                    value={destForm.status}
                    onChange={(e) => setDestForm({ ...destForm, status: e.target.value })}
                  >
                    <option value="draft">draft</option>
                    <option value="published">published</option>
                    <option value="archived">archived</option>
                  </select>
                </label>
                <div className={styles.fieldLabel}>
                  Cover Image
                  <div className={styles.btnRow}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setPickerOpen(true)}
                    >
                      {destForm.coverImageId ? "Change Image" : "Pick Image"}
                    </button>
                    {destForm.coverImageId && (
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => setDestForm({ ...destForm, coverImageId: null })}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className={styles.card}>
                <h3>SEO Overrides</h3>
                <SeoFieldsEditor
                  value={destForm.seo}
                  onChange={(seo) => setDestForm({ ...destForm, seo })}
                />
              </div>

              {canWrite && (
                <div className={styles.btnRow}>
                  {destForm.deletedAt ? (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy}
                      onClick={() => restoreDestination(destForm.id, destForm.version)}
                    >
                      Restore Destination
                    </button>
                  ) : (
                    <>
                      <button type="submit" className={styles.btnPrimary} disabled={busy}>
                        {busy ? "Saving..." : destForm.id ? "Save Destination" : "Create Destination"}
                      </button>
                      {destForm.id && (
                        <button
                          type="button"
                          className={styles.btnDanger}
                          disabled={busy}
                          onClick={() => deleteDestination(destForm.id)}
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </form>
        </div>
      ) : (
        <div className={styles.splitLayout}>
          <div className={styles.card}>
            <div className={styles.panelHeader} style={{ marginBottom: 10 }}>
              <strong>Tour Categories</strong>
              {canWrite && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setCatForm(EMPTY_CAT)}
                >
                  + New
                </button>
              )}
            </div>
            <div className={styles.listStack}>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={
                    catForm.id === c.id
                      ? `${styles.listItem} ${styles.listItemActive}`
                      : styles.listItem
                  }
                  onClick={() =>
                    setCatForm({ ...EMPTY_CAT, ...c, seo: { ...EMPTY_SEO, ...(c.seo || {}) } })
                  }
                >
                  <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                    <strong>{c.label}</strong>
                    <span className={c.status === "published" ? styles.badgeLive : styles.badgeDraft}>
                      {c.status}
                    </span>
                  </div>
                  <small>/{c.slug} · Order: {c.sortOrder}</small>
                </button>
              ))}
            </div>
          </div>

          <form className={styles.card} onSubmit={saveCategory}>
            <h2>{catForm.id ? `Edit ${catForm.label}` : "New Tour Category"}</h2>
            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Label
                  <input
                    className={styles.input}
                    value={catForm.label}
                    onChange={(e) => setCatForm({ ...catForm, label: e.target.value })}
                    required
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Slug
                  <input
                    className={styles.input}
                    value={catForm.slug}
                    onChange={(e) =>
                      setCatForm({ ...catForm, slug: e.target.value.toLowerCase() })
                    }
                    required
                  />
                </label>
              </div>
              <label className={styles.fieldLabel}>
                Caption
                <input
                  className={styles.input}
                  value={catForm.caption}
                  onChange={(e) => setCatForm({ ...catForm, caption: e.target.value })}
                />
              </label>
              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Emblem / Icon key
                  <input
                    className={styles.input}
                    value={catForm.icon}
                    onChange={(e) => setCatForm({ ...catForm, icon: e.target.value })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Sort Order
                  <input
                    className={styles.input}
                    type="number"
                    min={0}
                    max={1000}
                    value={catForm.sortOrder}
                    onChange={(e) =>
                      setCatForm({ ...catForm, sortOrder: Number(e.target.value) })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Status
                  <select
                    className={styles.select}
                    value={catForm.status}
                    onChange={(e) => setCatForm({ ...catForm, status: e.target.value })}
                  >
                    <option value="published">published</option>
                    <option value="draft">draft</option>
                    <option value="archived">archived</option>
                  </select>
                </label>
              </div>
              <div className={styles.card}>
                <h3>SEO Overrides</h3>
                <SeoFieldsEditor
                  value={catForm.seo}
                  onChange={(seo) => setCatForm({ ...catForm, seo })}
                />
              </div>
              {canWrite && (
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {busy ? "Saving..." : catForm.id ? "Save Category" : "Create Category"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(media) => setDestForm((prev) => ({ ...prev, coverImageId: media.id }))}
      />
    </div>
  );
}
