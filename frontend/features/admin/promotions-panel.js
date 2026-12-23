"use client";

import { useEffect, useMemo, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import styles from "./admin.module.css";

function isoDateDaysFromNow(days = 0) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function pickDefaultPair(packages, categories) {
  const withCat =
    packages.find(
      (pkg) => pkg.status === "published" && Array.isArray(pkg.categoryIds) && pkg.categoryIds.length > 0,
    ) ||
    packages.find((pkg) => Array.isArray(pkg.categoryIds) && pkg.categoryIds.length > 0) ||
    packages[0];

  const packageId = withCat?.id || "";
  const allowedIds = new Set(withCat?.categoryIds || []);
  const matchingCat = categories.find((c) => allowedIds.has(c.id)) || categories[0];
  return {
    packageId,
    categoryId: matchingCat?.id || "",
  };
}

function promotionToForm(promo) {
  return {
    id: promo.id,
    version: promo.version || 1,
    packageId: promo.packageId,
    categoryId: promo.categoryId,
    bannerImageId: promo.bannerImageId ?? null,
    headline: promo.headline || "",
    message: promo.message || "",
    placement: promo.placement || "homepage",
    priority: Number.isFinite(Number(promo.priority)) ? Number(promo.priority) : 0,
    enabled: Boolean(promo.enabled),
    startsAtDate: promo.startsAt ? new Date(promo.startsAt * 1000).toISOString().slice(0, 10) : isoDateDaysFromNow(0),
    endsAtDate: promo.endsAt ? new Date(promo.endsAt * 1000).toISOString().slice(0, 10) : isoDateDaysFromNow(30),
  };
}

export default function PromotionsPanel({ staff }) {
  const canWrite = new Set(staff?.permissions || []).has("promotions:write");

  const [promotions, setPromotions] = useState([]);
  const [packages, setPackages] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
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
    startsAtDate: isoDateDaysFromNow(0),
    endsAtDate: isoDateDaysFromNow(30),
  });
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);

  useAdminBreadcrumb(
    "Content",
    form.id ? form.headline || "Edit Promotion" : "Promotions",
  );

  async function loadAll(preferredPromoId = null) {
    setError("");
    try {
      const [promos, firstPagePkgs, cats] = await Promise.all([
        adminApi("/promotions"),
        adminApi("/tours?limit=50&page=1"),
        adminApi("/destinations/categories"),
      ]);
      const pList = Array.isArray(firstPagePkgs) ? [...firstPagePkgs] : [];
      if (pList.length === 50) {
        for (let page = 2; page <= 10; page += 1) {
          const nextBatch = await adminApi(`/tours?limit=50&page=${page}`);
          if (!Array.isArray(nextBatch) || nextBatch.length === 0) break;
          pList.push(...nextBatch);
          if (nextBatch.length < 50) break;
        }
      }
      const promoList = Array.isArray(promos) ? promos : [];
      const cList = Array.isArray(cats) ? cats : [];
      setPromotions(promoList);
      setPackages(pList);
      setCategories(cList);

      const defaults = pickDefaultPair(pList, cList);
      setForm((prev) => {
        const targetId = preferredPromoId || prev.id;
        if (targetId) {
          const matched = promoList.find((item) => item.id === targetId);
          if (matched) return promotionToForm(matched);
        }
        const selectedPkg = pList.find((p) => p.id === prev.packageId);
        if (selectedPkg) {
          const allowed = new Set(selectedPkg.categoryIds || []);
          const validCategory =
            allowed.has(prev.categoryId)
              ? prev.categoryId
              : cList.find((c) => allowed.has(c.id))?.id || prev.categoryId || defaults.categoryId;
          return {
            ...prev,
            packageId: selectedPkg.id,
            categoryId: validCategory,
          };
        }
        return {
          ...prev,
          packageId: defaults.packageId,
          categoryId: defaults.categoryId,
        };
      });
    } catch (e) {
      setError(e.message || "Failed to load promotions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const selectedPackage = useMemo(
    () => packages.find((pkg) => pkg.id === form.packageId) || null,
    [packages, form.packageId],
  );

  const [bannerPreviewUrl, setBannerPreviewUrl] = useState("");

  const availableCategories = useMemo(() => {
    if (!selectedPackage) return categories;
    const allowed = new Set(selectedPackage.categoryIds || []);
    return categories.filter((cat) => allowed.has(cat.id));
  }, [categories, selectedPackage]);

  function handlePackageChange(nextPackageId) {
    const pkg = packages.find((item) => item.id === nextPackageId);
    const allowed = new Set(pkg?.categoryIds || []);
    const nextCategoryId = allowed.has(form.categoryId)
      ? form.categoryId
      : categories.find((c) => allowed.has(c.id))?.id || "";
    setForm((prev) => ({
      ...prev,
      packageId: nextPackageId,
      categoryId: nextCategoryId,
    }));
  }

  function startNewPromotion() {
    const defaults = pickDefaultPair(packages, categories);
    setError("");
    setNotice("");
    setBannerPreviewUrl("");
    setForm({
      id: null,
      version: 1,
      packageId: defaults.packageId,
      categoryId: defaults.categoryId,
      bannerImageId: null,
      headline: "",
      message: "",
      placement: "homepage",
      priority: 10,
      enabled: false,
      startsAtDate: isoDateDaysFromNow(0),
      endsAtDate: isoDateDaysFromNow(30),
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canWrite) return;
    setError("");
    setNotice("");

    const headline = form.headline.trim();
    const message = form.message.trim();
    if (headline.length < 2) {
      setError("Headline must be at least 2 characters.");
      return;
    }
    if (message.length < 2) {
      setError("Promo message must be at least 2 characters.");
      return;
    }
    if (!form.packageId || !form.categoryId) {
      setError("Select a tour package that has at least one linked category.");
      return;
    }
    if (!form.startsAtDate || !form.endsAtDate) {
      setError("Both Start Date and End Date are required.");
      return;
    }
    const startsAt = Math.floor(new Date(`${form.startsAtDate}T00:00:00Z`).getTime() / 1000);
    const endsAt = Math.floor(new Date(`${form.endsAtDate}T23:59:59Z`).getTime() / 1000);
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
      setError("End Date must be on or after Start Date.");
      return;
    }

    const parsedPriority = Number.parseInt(String(form.priority ?? 0), 10);
    const priority = Number.isFinite(parsedPriority)
      ? Math.max(0, Math.min(1000, parsedPriority))
      : 0;

    setBusy(true);
    try {
      let saved = null;
      if (!form.id) {
        saved = await adminApi("/promotions", {
          method: "POST",
          body: {
            packageId: form.packageId,
            categoryId: form.categoryId,
            bannerImageId: form.bannerImageId || null,
            headline,
            message,
            placement: "homepage",
            priority,
            enabled: Boolean(form.enabled),
            startsAt,
            endsAt,
          },
        });
        setNotice("Promotion created.");
      } else {
        saved = await adminApi(`/promotions/${form.id}`, {
          method: "PATCH",
          body: {
            version: form.version,
            packageId: form.packageId,
            categoryId: form.categoryId,
            headline,
            message,
            priority,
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
      await loadAll(saved?.id || form.id);
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Saved · refresh pending",
        });
      }
    } catch (e) {
      setError(e.message || "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!canWrite || !form.id) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/promotions/${form.id}`, { method: "DELETE" });
      const revalOpts = { scope: "promotions", path: "/" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      startNewPromotion();
      setEditing(false);
      setNotice("Promotion deleted.");
      await loadAll();
      if (reval.ok) {
        setPendingRevalidate(null);
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Deleted · refresh pending",
        });
      }
    } catch (e) {
      setError(e.message || "Failed to delete promotion.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Promotions</h1>
          <p className={styles.panelSub}>
            Choose a tour and schedule when its offer appears.
          </p>
        </div>
        {canWrite && (
          <button type="button" className={styles.btnSecondary} onClick={() => { startNewPromotion(); setEditing(true); }}>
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

      <div className={editing ? styles.splitLayout : styles.formGrid}>
        <div className={styles.card}>
          <h3>Promotions ({promotions.length})</h3>
          {loading ? (
            <p className={styles.muted}>Loading promotions...</p>
          ) : promotions.length === 0 ? (
            <p className={styles.muted}>No promotions created yet.</p>
          ) : (
            <div className={styles.listStack}>
              {promotions.map((p) => {
                const pkgTitle = packages.find((pkg) => pkg.id === p.packageId)?.title;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={
                      form.id === p.id ? `${styles.listItem} ${styles.listItemActive}` : styles.listItem
                    }
                    onClick={() => {
                      setError("");
                      setNotice("");
                      setBannerPreviewUrl("");
                      setEditing(true);
                      setForm(promotionToForm(p));
                    }}
                  >
                    <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                      <strong>{p.headline}</strong>
                      <span className={p.enabled ? styles.badgeLive : styles.badgeDraft}>
                        {p.enabled ? "Enabled" : "Paused"}
                      </span>
                    </div>
                    <small>{p.message}</small>
                    {pkgTitle && (
                      <small style={{ display: "block", marginTop: 4, opacity: 0.72 }}>
                        Tour: {pkgTitle}
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {editing && <form className={styles.card} onSubmit={handleSubmit}>
          <h2>{form.id ? `Edit ${form.headline || "Promotion"}` : "Create Promotion"}</h2>
          <div className={styles.formGrid}>
            <div className={styles.row2}>
              <label className={styles.fieldLabel}>
                Linked Package
                <select
                  className={styles.select}
                  value={form.packageId}
                  onChange={(e) => handlePackageChange(e.target.value)}
                >
                  {packages.length === 0 && <option value="">No tours available</option>}
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.title} {pkg.status !== "published" ? `(${pkg.status})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Linked Category
                <select
                  className={styles.select}
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  disabled={availableCategories.length === 0}
                >
                  {availableCategories.length === 0 && (
                    <option value="">No linked category on this tour</option>
                  )}
                  {availableCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {selectedPackage && selectedPackage.status !== "published" && (
              <div className={styles.alertError}>
                This tour is currently <strong>{selectedPackage.status}</strong>. You can save the promotion now,
                but it will only appear on the live public website once this tour is published.
              </div>
            )}

            {selectedPackage && availableCategories.length === 0 && (
              <div className={styles.alertError}>
                The selected tour has no linked category yet. Link a category in the Tours editor first.
              </div>
            )}

            <label className={styles.fieldLabel}>
              Headline
              <input
                className={styles.input}
                required
                minLength={2}
                maxLength={160}
                placeholder="e.g. Early Bird Sikkim Escape — Save 15%"
                value={form.headline}
                onChange={(e) => setForm({ ...form, headline: e.target.value })}
              />
            </label>
            <label className={styles.fieldLabel}>
              Promo Message
              <textarea
                className={styles.textarea}
                required
                minLength={2}
                maxLength={400}
                placeholder="Highlight the special deal details shown in the flyer banner and navbar deal bar."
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
                  required
                  value={form.startsAtDate}
                  onChange={(e) => setForm({ ...form, startsAtDate: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                End Date
                <input
                  className={styles.input}
                  type="date"
                  required
                  value={form.endsAtDate}
                  onChange={(e) => setForm({ ...form, endsAtDate: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Priority (0–1000)
                <input
                  className={styles.input}
                  type="number"
                  min={0}
                  max={1000}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                />
              </label>
            </div>

            {form.bannerImageId && (
              <div className={styles.card} style={{ padding: 12 }}>
                <div className={styles.btnRow} style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <div className={styles.btnRow} style={{ alignItems: "center" }}>
                    <img
                      src={bannerPreviewUrl || `/api/admin/media/${form.bannerImageId}/raw`}
                      alt="Selected flyer banner"
                      style={{
                        width: 88,
                        height: 54,
                        objectFit: "cover",
                        borderRadius: 8,
                        border: "1px solid var(--line, #e2e2d8)",
                      }}
                    />
                    <span className={styles.muted}>Flyer banner attached</span>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => {
                        setBannerPreviewUrl("");
                        setForm((prev) => ({ ...prev, bannerImageId: null }));
                      }}
                    >
                      Remove Image
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className={styles.btnRow}>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
                Enabled on live website
              </label>
              <button type="button" className={styles.btnSecondary} onClick={() => setPickerOpen(true)}>
                {form.bannerImageId ? "Change Flyer Image" : "Optional Flyer Image"}
              </button>
            </div>
            {canWrite && (
              <div className={styles.btnRow}>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={busy || availableCategories.length === 0}
                >
                  {busy ? "Saving..." : form.id ? "Update Promotion" : "Create Promotion"}
                </button>
                {form.id && (
                  <button
                    type="button"
                    className={styles.btnDanger || styles.btnSecondary}
                    disabled={busy}
                    onClick={handleDelete}
                  >
                    Delete Promotion
                  </button>
                )}
              </div>
            )}
          </div>
        </form>}
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(media) => {
          setBannerPreviewUrl(media?.url?.startsWith("/assets/") ? media.url : "");
          setForm((prev) => ({ ...prev, bannerImageId: media.id }));
        }}
      />
    </div>
  );
}
