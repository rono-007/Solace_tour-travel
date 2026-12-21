"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

export default function PromotionsPanel({ staff }) {
  const canWrite = new Set(staff?.permissions || []).has("promotions:write");

  const [promotions, setPromotions] = useState([]);
  const [packages, setPackages] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    id: null,
    version: 1,
    packageId: "",
    categoryId: "",
    bannerImageId: null,
    headline: "",
    message: "",
    placement: "homepage",
    priority: 10,
    enabled: false,
    startsAtDate: new Date().toISOString().slice(0, 10),
    endsAtDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  useAdminBreadcrumb("Promotions", form.id ? form.headline || "Edit Promotion" : "New Promotion");

  async function loadAll() {
    setError("");
    try {
      const [promos, pkgs, cats] = await Promise.all([
        adminApi("/promotions?limit=50"),
        adminApi("/tours?limit=50"),
        adminApi("/destinations/categories"),
      ]);
      const pList = Array.isArray(pkgs) ? pkgs : [];
      const cList = Array.isArray(cats) ? cats : [];
      setPromotions(Array.isArray(promos) ? promos : []);
      setPackages(pList);
      setCategories(cList);
      setForm((prev) => ({
        ...prev,
        packageId: prev.packageId || pList[0]?.id || "",
        categoryId: prev.categoryId || cList[0]?.id || "",
      }));
    } catch (e) {
      setError(e.message || "Failed to load promotions.");
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const startsAt = Math.floor(new Date(`${form.startsAtDate}T00:00:00Z`).getTime() / 1000);
      const endsAt = Math.floor(new Date(`${form.endsAtDate}T23:59:59Z`).getTime() / 1000);
      if (!form.id) {
        await adminApi("/promotions", {
          method: "POST",
          body: {
            packageId: form.packageId,
            categoryId: form.categoryId,
            bannerImageId: form.bannerImageId || null,
            headline: form.headline.trim(),
            message: form.message.trim(),
            placement: "homepage",
            priority: Number(form.priority || 0),
            enabled: Boolean(form.enabled),
            startsAt,
            endsAt,
          },
        });
        setNotice("Promotion created.");
      } else {
        await adminApi(`/promotions/${form.id}`, {
          method: "PATCH",
          body: {
            version: form.version,
            headline: form.headline.trim(),
            message: form.message.trim(),
            priority: Number(form.priority || 0),
            enabled: Boolean(form.enabled),
            bannerImageId: form.bannerImageId || null,
            startsAt,
            endsAt,
          },
        });
        setNotice("Promotion updated.");
      }
      const revalOpts = { scope: "promotions", path: "/" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll();
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Saved · refresh pending" });
      }
    } catch (e) {
      setError(e.message || "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Promotions & Special Offers</h1>
          <p className={styles.panelSub}>
            Schedule homepage promotional offer toasts tied to published tour packages.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() =>
              setForm((prev) => ({
                ...prev,
                id: null,
                version: 1,
                headline: "",
                message: "",
                enabled: false,
                bannerImageId: null,
              }))
            }
          >
            + New Promotion
          </button>
        )}
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Promotions cache refreshed.");
        }}
      />

      <div className={styles.splitLayout}>
        <div className={styles.card}>
          <h3>Promotions ({promotions.length})</h3>
          <div className={styles.listStack}>
            {promotions.map((p) => (
              <button
                key={p.id}
                type="button"
                className={
                  form.id === p.id ? `${styles.listItem} ${styles.listItemActive}` : styles.listItem
                }
                onClick={() =>
                  setForm({
                    id: p.id,
                    version: p.version,
                    packageId: p.packageId,
                    categoryId: p.categoryId,
                    bannerImageId: p.bannerImageId ?? null,
                    headline: p.headline,
                    message: p.message,
                    placement: p.placement || "homepage",
                    priority: p.priority ?? 0,
                    enabled: Boolean(p.enabled),
                    startsAtDate: new Date((p.startsAt || 0) * 1000).toISOString().slice(0, 10),
                    endsAtDate: new Date((p.endsAt || 0) * 1000).toISOString().slice(0, 10),
                  })
                }
              >
                <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                  <strong>{p.headline}</strong>
                  <span className={p.enabled ? styles.badgeLive : styles.badgeDraft}>
                    {p.enabled ? "Enabled" : "Paused"}
                  </span>
                </div>
                <small>{p.message}</small>
              </button>
            ))}
          </div>
        </div>

        <form className={styles.card} onSubmit={handleSubmit}>
          <h2>{form.id ? `Edit ${form.headline}` : "Create Promotion"}</h2>
          <div className={styles.formGrid}>
            <div className={styles.row2}>
              <label className={styles.fieldLabel}>
                Linked Package
                <select
                  className={styles.select}
                  disabled={Boolean(form.id)}
                  value={form.packageId}
                  onChange={(e) => setForm({ ...form, packageId: e.target.value })}
                >
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Linked Category
                <select
                  className={styles.select}
                  disabled={Boolean(form.id)}
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={styles.fieldLabel}>
              Headline
              <input
                className={styles.input}
                required
                value={form.headline}
                onChange={(e) => setForm({ ...form, headline: e.target.value })}
              />
            </label>
            <label className={styles.fieldLabel}>
              Promo Message
              <textarea
                className={styles.textarea}
                required
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
              />
            </label>
            <div className={styles.row3}>
              <label className={styles.fieldLabel}>
                Start Date
                <input
                  className={styles.input}
                  type="date"
                  value={form.startsAtDate}
                  onChange={(e) => setForm({ ...form, startsAtDate: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                End Date
                <input
                  className={styles.input}
                  type="date"
                  value={form.endsAtDate}
                  onChange={(e) => setForm({ ...form, endsAtDate: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Priority
                <input
                  className={styles.input}
                  type="number"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                />
              </label>
            </div>
            <div className={styles.btnRow}>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
                Enabled on live homepage
              </label>
              <button type="button" className={styles.btnSecondary} onClick={() => setPickerOpen(true)}>
                {form.bannerImageId ? "Change Banner Image" : "Optional Banner Image"}
              </button>
            </div>
            {canWrite && (
              <button type="submit" className={styles.btnPrimary} disabled={busy}>
                {busy ? "Saving..." : form.id ? "Update Promotion" : "Create Promotion"}
              </button>
            )}
          </div>
        </form>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(media) => setForm((prev) => ({ ...prev, bannerImageId: media.id }))}
      />
    </div>
  );
}
