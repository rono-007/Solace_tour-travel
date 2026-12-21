"use client";

import { useEffect, useState } from "react";
import { adminApi, triggerFrontendRevalidate } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import { buildPublicTourFallback } from "../../lib/seo-metadata";
import CmsReviewModal from "./cms-review-modal";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import styles from "./admin.module.css";

function makeBlankTour(destinations = [], categories = []) {
  return {
    id: null,
    version: 1,
    slug: "",
    title: "",
    destinationId: destinations[0]?.id || "",
    classification: "international",
    format: "private",
    categoryIds: categories[0]?.id ? [categories[0].id] : [],
    summary: "",
    description: "",
    days: 3,
    nights: 2,
    minTravellers: 1,
    maxTravellers: 20,
    minDepartureTravellers: 1,
    travellerRules: {
      adultsMin: 1,
      childrenAllowed: true,
      infantsAllowed: true,
      countChildrenTowardOccupancy: true,
      countInfantsTowardOccupancy: false,
    },
    itinerary: [
      { day: 1, title: "Arrival", description: "Private airport transfer and check-in." },
      { day: 2, title: "Guided Exploration", description: "Local highlights at an unhurried pace." },
      { day: 3, title: "Departure", description: "Morning breakfast and transfer." },
    ],
    inclusions: ["Handpicked stays with breakfast", "Private local transfers"],
    exclusions: ["International airfare", "Personal expenses"],
    coverImageId: null,
    coverImageUrl: "",
    gallery: [],
    themeKey: "solace",
    seo: { ...EMPTY_SEO },
    isSample: true,
    isFeatured: false,
    status: "draft",
    hasUnpublishedChanges: false,
    deletedAt: null,
  };
}

function hydrateTourForm(pkg) {
  const source = pkg.draft ? { ...pkg, ...pkg.draft } : pkg;
  return {
    id: pkg.id,
    version: pkg.version,
    slug: source.slug || "",
    title: source.title || "",
    destinationId: source.destinationId || "",
    classification: source.classification || "international",
    format: source.format || "private",
    categoryIds: Array.isArray(source.categoryIds) ? source.categoryIds : [],
    summary: source.summary || "",
    description: source.description || "",
    days: source.days ?? 1,
    nights: source.nights ?? 0,
    minTravellers: source.minTravellers ?? 1,
    maxTravellers: source.maxTravellers ?? 50,
    minDepartureTravellers: source.minDepartureTravellers ?? 1,
    travellerRules: {
      adultsMin: source.travellerRules?.adultsMin ?? 1,
      childrenAllowed: source.travellerRules?.childrenAllowed !== false,
      infantsAllowed: source.travellerRules?.infantsAllowed !== false,
      countChildrenTowardOccupancy: source.travellerRules?.countChildrenTowardOccupancy !== false,
      countInfantsTowardOccupancy: source.travellerRules?.countInfantsTowardOccupancy === true,
    },
    itinerary: Array.isArray(source.itinerary) ? source.itinerary : [],
    inclusions: Array.isArray(source.inclusions) ? source.inclusions : [],
    exclusions: Array.isArray(source.exclusions) ? source.exclusions : [],
    coverImageId: source.coverImageId ?? null,
    coverImageUrl: pkg.coverImage?.url || "",
    gallery: Array.isArray(source.gallery) ? source.gallery : [],
    themeKey: source.themeKey || "solace",
    seo: { ...EMPTY_SEO, ...(source.seo || {}) },
    isSample: Boolean(source.isSample),
    isFeatured: Boolean(source.isFeatured),
    status: pkg.status || "draft",
    hasUnpublishedChanges: Boolean(pkg.hasUnpublishedChanges),
    deletedAt: pkg.deletedAt ?? null,
  };
}

function TourPackageThumbnail({ imageId, title, canReadMedia }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [imageId]);

  const showImg = Boolean(imageId && canReadMedia && !failed);

  return (
    <div className={styles.tourThumb} aria-hidden="true">
      {(!showImg || !loaded) && (
        <svg
          className={styles.tourThumbFallback}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#173d32"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 19L9.5 8.5L14 15L17 11L21 19H3Z" />
          <circle cx="17.5" cy="6.5" r="1.5" />
        </svg>
      )}
      {showImg && (
        <img
          src={`/api/admin/media/${encodeURIComponent(imageId)}/raw`}
          alt={title ? `${title} thumbnail` : "Tour thumbnail"}
          loading="lazy"
          style={loaded ? undefined : { position: "absolute", width: 1, height: 1, opacity: 0 }}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0) {
              setLoaded(true);
            } else {
              setFailed(true);
            }
          }}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

export default function ToursPanel({ staff, initialTourId = "", siteUrl = "https://solacetour.in" }) {
  const perms = new Set(staff?.permissions || []);
  const canWrite = perms.has("tours:write");
  const canPublish = perms.has("tours:publish");
  const canRestore = perms.has("tours:restore");
  const canReadMedia = perms.has("media:read");

  const [packages, setPackages] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(() => makeBlankTour());
  const [activeTab, setActiveTab] = useState("details");
  const [revisions, setRevisions] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [pickerTarget, setPickerTarget] = useState(null); // "cover" | "gallery" | "seoOg"
  const [liveDetail, setLiveDetail] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  useAdminBreadcrumb("Tours", form.id ? form.title || "Edit Tour" : "New Tour Package");

  async function loadAll(keepId = selectedId) {
    setLoading(true);
    setError("");
    try {
      const [pkgs, dests, cats] = await Promise.all([
        adminApi(`/tours?limit=50&includeDeleted=${includeDeleted}`),
        adminApi("/destinations?limit=50"),
        adminApi("/destinations/categories"),
      ]);
      const pkgList = Array.isArray(pkgs) ? pkgs : [];
      const destList = Array.isArray(dests) ? dests : [];
      const catList = Array.isArray(cats) ? cats : [];
      setPackages(pkgList);
      setDestinations(destList);
      setCategories(catList);

      if (keepId) {
        const detail = await adminApi(`/tours/${keepId}`);
        setSelectedId(keepId);
        setLiveDetail(detail);
        setForm(hydrateTourForm(detail));
        const revs = await adminApi(`/tours/${keepId}/revisions`).catch(() => []);
        setRevisions(Array.isArray(revs) ? revs : []);
      } else if (pkgList[0]) {
        const detail = await adminApi(`/tours/${pkgList[0].id}`);
        setSelectedId(pkgList[0].id);
        setLiveDetail(detail);
        setForm(hydrateTourForm(detail));
        const revs = await adminApi(`/tours/${pkgList[0].id}/revisions`).catch(() => []);
        setRevisions(Array.isArray(revs) ? revs : []);
      } else {
        setLiveDetail(null);
        setForm(makeBlankTour(destList, catList));
      }
      setDirty(false);
    } catch (e) {
      setError(e.message || "Failed to load tours.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll(initialTourId || null);
  }, [includeDeleted, initialTourId]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function selectTour(id) {
    if (dirty && !window.confirm("Discard unsaved changes on the current tour?")) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${id}`),
        adminApi(`/tours/${id}/revisions`).catch(() => []),
      ]);
      setSelectedId(id);
      setLiveDetail(detail);
      setForm(hydrateTourForm(detail));
      setRevisions(Array.isArray(revs) ? revs : []);
      setDirty(false);
    } catch (e) {
      setError(e.message || "Could not load package.");
    } finally {
      setBusy(false);
    }
  }

  function startNewTour() {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setSelectedId(null);
    setLiveDetail(null);
    setForm(makeBlankTour(destinations, categories));
    setRevisions([]);
    setDirty(false);
    setNotice("");
    setError("");
  }

  function updateForm(patch) {
    setForm((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }

  function buildPayload(asPublished = false) {
    const itinerary = (form.itinerary || []).map((item, idx) => ({
      day: idx + 1,
      title: String(item.title || "").trim() || `Day ${idx + 1}`,
      description: String(item.description || "").trim() || "Guided day.",
    }));

    return {
      slug: form.slug.trim(),
      title: form.title.trim(),
      destinationId: form.destinationId,
      classification: form.classification,
      format: form.format,
      categoryIds: form.categoryIds,
      summary: form.summary.trim(),
      description: form.description.trim(),
      days: Number(form.days),
      nights: Number(form.nights),
      minTravellers: Number(form.minTravellers),
      maxTravellers: Number(form.maxTravellers),
      minDepartureTravellers: Number(form.minDepartureTravellers),
      travellerRules: form.travellerRules,
      itinerary,
      inclusions: (form.inclusions || []).map((s) => s.trim()).filter(Boolean),
      exclusions: (form.exclusions || []).map((s) => s.trim()).filter(Boolean),
      coverImageId: form.coverImageId || null,
      gallery: (form.gallery || []).map((g) => ({
        mediaId: g.mediaId,
        alt: g.alt || "",
        focalX: g.focalX ?? 0.5,
        focalY: g.focalY ?? 0.5,
      })),
      themeKey: form.themeKey,
      seo: form.seo,
      isSample: Boolean(form.isSample),
      isFeatured: Boolean(form.isFeatured),
      status: asPublished ? "published" : form.status === "published" ? "published" : "draft",
    };
  }

  async function saveDraft() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = buildPayload(false);
      if (!form.id) {
        const created = await adminApi("/tours", {
          method: "POST",
          body: { ...payload, status: "draft" },
        });
        setSelectedId(created.id);
        await loadAll(created.id);
        setNotice("Tour created as draft.");
      } else {
        const isLive = form.status === "published";
        await adminApi(`/tours/${form.id}`, {
          method: "PATCH",
          body: {
            version: form.version,
            ...payload,
            saveAsDraft: isLive,
            revisionSummary: isLive ? "Saved draft edits" : "Updated draft",
          },
        });
        await loadAll(form.id);
        setNotice(
          isLive
            ? "Draft edits saved separately without altering the live published tour."
            : "Tour draft saved.",
        );
      }
    } catch (e) {
      setError(
        e.status === 409
          ? "Edit conflict (version changed in another session). Reload this tour before saving."
          : e.message || "Failed to save tour.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveAndPublish() {
    if (!canPublish) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let targetId = form.id;
      if (!targetId) {
        const created = await adminApi("/tours", {
          method: "POST",
          body: { ...buildPayload(true), status: "published" },
        });
        targetId = created.id;
      } else {
        // Save staged changes first then promote via /publish
        const payload = buildPayload(form.status === "published");
        const patched = await adminApi(`/tours/${targetId}`, {
          method: "PATCH",
          body: {
            version: form.version,
            ...payload,
            saveAsDraft: form.status === "published",
            revisionSummary: "Prepared for publish",
          },
        });
        await adminApi(`/tours/${targetId}/publish`, {
          method: "POST",
          body: { version: patched.version },
        });
      }
      setReviewOpen(false);
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll(targetId);
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Tour published live and frontend cache revalidated.");
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Published · refresh pending" });
        setNotice("Published · refresh pending");
      }
    } catch (e) {
      setError(e.message || "Failed to publish tour.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive() {
    if (!form.id) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${form.id}/archive`, { method: "POST" });
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll(form.id);
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Tour archived from public listings.");
      } else {
        setPendingRevalidate({ options: revalOpts, error: reval.error, label: "Archived · refresh pending" });
        setNotice("Archived · refresh pending");
      }
    } catch (e) {
      setError(e.message || "Archive failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!form.id || !window.confirm("Soft delete this tour package?")) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${form.id}`, { method: "DELETE" });
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await loadAll(null);
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Tour moved to deleted.");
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

  async function handleRestoreDeleted(id) {
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${id}/restore`, { method: "POST" });
      await loadAll(id);
      setNotice("Tour restored as draft.");
    } catch (e) {
      setError(e.message || "Restore failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreRevision(revisionId) {
    if (!form.id) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${form.id}/revisions/restore`, {
        method: "POST",
        body: { revisionId, version: form.version },
      });
      await loadAll(form.id);
      setNotice("Revision restored into draft.");
    } catch (e) {
      setError(e.message || "Revision restore failed.");
    } finally {
      setBusy(false);
    }
  }

  function moveItineraryDay(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= form.itinerary.length) return;
    const next = [...form.itinerary];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateForm({
      itinerary: next.map((d, i) => ({ ...d, day: i + 1 })),
    });
  }

  const destSlug =
    destinations.find((d) => d.id === form.destinationId)?.slug || "sikkim";
  const catSlug =
    categories.find((c) => form.categoryIds.includes(c.id))?.slug || "honeymoon";
  const previewHref = form.slug
    ? `/api/admin/preview?path=${encodeURIComponent(`/tours/${catSlug}/${destSlug}/${form.slug}`)}`
    : "/api/admin/preview?path=/";

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Tours Catalogue</h1>
          <p className={styles.panelSub}>
            Edit itineraries, traveller rules, media, SEO overrides, drafts, and revisions.
          </p>
        </div>
        <div className={styles.btnRow}>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={includeDeleted}
              onChange={(e) => setIncludeDeleted(e.target.checked)}
            />
            Show deleted
          </label>
          {canWrite && (
            <button type="button" className={styles.btnPrimary} onClick={startNewTour}>
              + New Tour Package
            </button>
          )}
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}
      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Tour catalogue cache refreshed.");
        }}
      />

      <div className={styles.splitLayout}>
        <div className={styles.card}>
          <h3>Packages ({packages.length})</h3>
          {loading ? (
            <p>Loading...</p>
          ) : packages.length === 0 ? (
            <div className={styles.emptyState}>No tour packages found.</div>
          ) : (
            <div className={styles.listStack}>
              {packages.map((p) => {
                const dest = destinations.find((d) => d.id === p.destinationId);
                const thumbId =
                  p.draft?.coverImageId || p.coverImageId || dest?.coverImageId || null;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectTour(p.id)}
                    className={
                      selectedId === p.id
                        ? `${styles.listItem} ${styles.listItemActive}`
                        : styles.listItem
                    }
                  >
                    <div className={styles.tourRowItem}>
                      <TourPackageThumbnail
                        imageId={thumbId}
                        title={p.title}
                        canReadMedia={canReadMedia}
                      />
                      <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
                        <div className={styles.btnRow} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                          <strong style={{ fontSize: 13.5, lineHeight: 1.3 }}>{p.title}</strong>
                          <span
                            className={
                              p.status === "published" ? styles.badgeLive : styles.badgeDraft
                            }
                          >
                            {p.status}
                          </span>
                        </div>
                        <small style={{ color: "var(--muted)", fontSize: 11.5 }}>
                          {dest?.name || "Unassigned destination"} · {p.days}D/{p.nights}N ·{" "}
                          {p.format === "shared" ? "Shared" : "Private"}
                          {p.hasUnpublishedChanges ? " · Staged draft" : ""}
                        </small>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--pine)" }}>
                          <span>/{p.slug}</span>
                          <span style={{ fontWeight: 600 }}>
                            {selectedId === p.id ? "Editing" : "Edit →"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className={styles.editorCard}>
          <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontFamily: "var(--font-serif)", fontWeight: 400, fontSize: 24, color: "var(--pine)" }}>
                {form.id ? form.title || "Edit Tour" : "New Tour Package"}
              </h2>
              <small>
                {form.id
                  ? `Status: ${form.status} · Version ${form.version}${form.hasUnpublishedChanges ? " · Has staged unpublished draft" : ""}`
                  : "Creating new draft"}
              </small>
            </div>
            <div className={styles.btnRow}>
              {form.id && (
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.btnSecondary}
                >
                  Open Draft Preview ↗
                </a>
              )}
              {form.deletedAt ? (
                canRestore && (
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={busy}
                    onClick={() => handleRestoreDeleted(form.id)}
                  >
                    Restore Deleted Tour
                  </button>
                )
              ) : (
                <>
                  {canWrite && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={busy}
                      onClick={saveDraft}
                    >
                      {form.status === "published" ? "Save Draft Changes" : "Save Draft"}
                    </button>
                  )}
                  {canPublish && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy}
                      onClick={() => setReviewOpen(true)}
                    >
                      Review &amp; publish
                    </button>
                  )}
                  {canPublish && form.id && form.status === "published" && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={busy}
                      onClick={handleArchive}
                    >
                      Archive
                    </button>
                  )}
                  {canWrite && form.id && (
                    <button
                      type="button"
                      className={styles.btnDanger}
                      disabled={busy}
                      onClick={handleDelete}
                    >
                      Delete
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {form.status === "published" && (
            <div className={styles.alertWarn} style={{ marginBottom: 14 }}>
              Live published tour: &quot;Save Draft Changes&quot; keeps the current live itinerary visible to visitors until you click &quot;Publish Live&quot;.
            </div>
          )}

          <div className={styles.tabBar}>
            {[
              ["details", "Overview & Rules"],
              ["itinerary", `Itinerary (${form.itinerary.length})`],
              ["inclusions", "Inclusions & Media"],
              ["seo", "SEO Overrides"],
              ["revisions", `Revisions (${revisions.length})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={
                  activeTab === key ? `${styles.tabBtn} ${styles.tabBtnActive}` : styles.tabBtn
                }
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === "details" && (
            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Package Title
                  <input
                    className={styles.input}
                    value={form.title}
                    onChange={(e) => updateForm({ title: e.target.value })}
                    required
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Public URL Slug
                  <input
                    className={styles.input}
                    value={form.slug}
                    onChange={(e) => updateForm({ slug: e.target.value.toLowerCase() })}
                    placeholder="sikkim-mountain-escape-5-days"
                    required
                  />
                </label>
              </div>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Destination
                  <select
                    className={styles.select}
                    value={form.destinationId}
                    onChange={(e) => updateForm({ destinationId: e.target.value })}
                  >
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.classification})
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.fieldLabel}>
                  Classification
                  <select
                    className={styles.select}
                    value={form.classification}
                    onChange={(e) => updateForm({ classification: e.target.value })}
                  >
                    <option value="domestic">Domestic</option>
                    <option value="international">International</option>
                  </select>
                </label>
                <label className={styles.fieldLabel}>
                  Format
                  <select
                    className={styles.select}
                    value={form.format}
                    onChange={(e) => updateForm({ format: e.target.value })}
                  >
                    <option value="private">Private & flexible</option>
                    <option value="shared">Shared group</option>
                  </select>
                </label>
              </div>

              <div>
                <span className={styles.fieldLabel} style={{ marginBottom: 6 }}>
                  Tour Categories (styles)
                </span>
                <div className={styles.btnRow}>
                  {categories.map((cat) => {
                    const checked = form.categoryIds.includes(cat.id);
                    return (
                      <label key={cat.id} className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...form.categoryIds, cat.id]
                              : form.categoryIds.filter((x) => x !== cat.id);
                            updateForm({ categoryIds: next });
                          }}
                        />
                        {cat.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className={styles.fieldLabel}>
                Short Summary
                <input
                  className={styles.input}
                  value={form.summary}
                  maxLength={320}
                  onChange={(e) => updateForm({ summary: e.target.value })}
                />
              </label>

              <label className={styles.fieldLabel}>
                Detailed Description
                <textarea
                  className={styles.textarea}
                  rows={4}
                  value={form.description}
                  onChange={(e) => updateForm({ description: e.target.value })}
                />
              </label>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Days
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={60}
                    value={form.days}
                    onChange={(e) => updateForm({ days: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Nights
                  <input
                    className={styles.input}
                    type="number"
                    min={0}
                    max={60}
                    value={form.nights}
                    onChange={(e) => updateForm({ nights: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Theme Key
                  <select
                    className={styles.select}
                    value={form.themeKey}
                    onChange={(e) => updateForm({ themeKey: e.target.value })}
                  >
                    <option value="solace">solace</option>
                    <option value="alpine">alpine</option>
                    <option value="lagoon">lagoon</option>
                    <option value="terracotta">terracotta</option>
                    <option value="heritage">heritage</option>
                  </select>
                </label>
              </div>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Min Travellers / Enquiry
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={50}
                    value={form.minTravellers}
                    onChange={(e) => updateForm({ minTravellers: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Max Travellers / Enquiry
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={100}
                    value={form.maxTravellers}
                    onChange={(e) => updateForm({ maxTravellers: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Min Departure Group Size
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={100}
                    value={form.minDepartureTravellers}
                    onChange={(e) =>
                      updateForm({ minDepartureTravellers: Number(e.target.value) })
                    }
                  />
                </label>
              </div>

              <div className={styles.card}>
                <h3>Traveller Counting & Age Rules</h3>
                <div className={styles.row3}>
                  <label className={styles.fieldLabel}>
                    Minimum Adults
                    <input
                      className={styles.input}
                      type="number"
                      min={1}
                      max={50}
                      value={form.travellerRules.adultsMin}
                      onChange={(e) =>
                        updateForm({
                          travellerRules: {
                            ...form.travellerRules,
                            adultsMin: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={form.travellerRules.childrenAllowed}
                      onChange={(e) =>
                        updateForm({
                          travellerRules: {
                            ...form.travellerRules,
                            childrenAllowed: e.target.checked,
                          },
                        })
                      }
                    />
                    Children allowed
                  </label>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={form.travellerRules.infantsAllowed}
                      onChange={(e) =>
                        updateForm({
                          travellerRules: {
                            ...form.travellerRules,
                            infantsAllowed: e.target.checked,
                          },
                        })
                      }
                    />
                    Infants allowed
                  </label>
                </div>
                <div className={styles.row2} style={{ marginTop: 10 }}>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={form.travellerRules.countChildrenTowardOccupancy}
                      onChange={(e) =>
                        updateForm({
                          travellerRules: {
                            ...form.travellerRules,
                            countChildrenTowardOccupancy: e.target.checked,
                          },
                        })
                      }
                    />
                    Count children toward occupancy
                  </label>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={form.travellerRules.countInfantsTowardOccupancy}
                      onChange={(e) =>
                        updateForm({
                          travellerRules: {
                            ...form.travellerRules,
                            countInfantsTowardOccupancy: e.target.checked,
                          },
                        })
                      }
                    />
                    Count infants toward occupancy
                  </label>
                </div>
              </div>

              <div className={styles.row2}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={form.isSample}
                    onChange={(e) => updateForm({ isSample: e.target.checked })}
                  />
                  Sample itinerary banner
                </label>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => updateForm({ isFeatured: e.target.checked })}
                  />
                  Featured package
                </label>
              </div>
            </div>
          )}

          {activeTab === "itinerary" && (
            <div className={styles.formGrid}>
              <div className={styles.panelHeader}>
                <small>Days must match {form.days} days when published.</small>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() =>
                    updateForm({
                      itinerary: [
                        ...form.itinerary,
                        {
                          day: form.itinerary.length + 1,
                          title: `Day ${form.itinerary.length + 1}`,
                          description: "",
                        },
                      ],
                    })
                  }
                >
                  + Add Day
                </button>
              </div>
              {form.itinerary.map((dayItem, idx) => (
                <div key={idx} className={styles.card}>
                  <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
                    <strong>Day {idx + 1}</strong>
                    <div className={styles.btnRow}>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={idx === 0}
                        onClick={() => moveItineraryDay(idx, -1)}
                      >
                        Move Up
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={idx === form.itinerary.length - 1}
                        onClick={() => moveItineraryDay(idx, 1)}
                      >
                        Move Down
                      </button>
                      <button
                        type="button"
                        className={styles.btnDanger}
                        onClick={() =>
                          updateForm({
                            itinerary: form.itinerary
                              .filter((_, i) => i !== idx)
                              .map((item, k) => ({ ...item, day: k + 1 })),
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <div className={styles.formGrid}>
                    <label className={styles.fieldLabel}>
                      Day Title
                      <input
                        className={styles.input}
                        value={dayItem.title}
                        onChange={(e) => {
                          const next = [...form.itinerary];
                          next[idx] = { ...dayItem, title: e.target.value };
                          updateForm({ itinerary: next });
                        }}
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Day Description
                      <textarea
                        className={styles.textarea}
                        value={dayItem.description}
                        onChange={(e) => {
                          const next = [...form.itinerary];
                          next[idx] = { ...dayItem, description: e.target.value };
                          updateForm({ itinerary: next });
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "inclusions" && (
            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Inclusions (one per line)
                  <textarea
                    className={styles.textarea}
                    rows={7}
                    value={(form.inclusions || []).join("\n")}
                    onChange={(e) =>
                      updateForm({ inclusions: e.target.value.split("\n") })
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Exclusions (one per line)
                  <textarea
                    className={styles.textarea}
                    rows={7}
                    value={(form.exclusions || []).join("\n")}
                    onChange={(e) =>
                      updateForm({ exclusions: e.target.value.split("\n") })
                    }
                  />
                </label>
              </div>

              <div className={styles.card}>
                <h3>Cover Image & Gallery</h3>
                <div className={styles.btnRow} style={{ marginBottom: 12 }}>
                  <span>
                    Cover Image ID: {form.coverImageId || "None (uses fallback landscape)"}
                  </span>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setPickerTarget("cover")}
                  >
                    Choose Cover Image
                  </button>
                  {form.coverImageId && (
                    <button
                      type="button"
                      className={styles.btnGhost}
                      onClick={() => updateForm({ coverImageId: null, coverImageUrl: "" })}
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className={styles.panelHeader}>
                  <strong>Gallery Images ({form.gallery.length})</strong>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setPickerTarget("gallery")}
                  >
                    + Add Gallery Image
                  </button>
                </div>
                <div className={styles.listStack} style={{ marginTop: 10 }}>
                  {form.gallery.map((g, idx) => (
                    <div key={`${g.mediaId}-${idx}`} className={styles.row3}>
                      <img
                        src={`/api/admin/media/${g.mediaId}/raw`}
                        alt={g.alt || "Gallery"}
                        style={{ width: 96, height: 64, objectFit: "cover", borderRadius: 8 }}
                      />
                      <label className={styles.fieldLabel}>
                        Alt text
                        <input
                          className={styles.input}
                          value={g.alt || ""}
                          onChange={(e) => {
                            const next = [...form.gallery];
                            next[idx] = { ...g, alt: e.target.value };
                            updateForm({ gallery: next });
                          }}
                        />
                      </label>
                      <div className={styles.btnRow}>
                        <label className={styles.fieldLabel} style={{ width: 70 }}>
                          Focal X
                          <input
                            className={styles.input}
                            type="number"
                            step="0.1"
                            min={0}
                            max={1}
                            value={g.focalX ?? 0.5}
                            onChange={(e) => {
                              const next = [...form.gallery];
                              next[idx] = { ...g, focalX: Number(e.target.value) };
                              updateForm({ gallery: next });
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className={styles.btnDanger}
                          onClick={() =>
                            updateForm({
                              gallery: form.gallery.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "seo" && (
            <SeoFieldsEditor
              value={form.seo}
              entityLabel="Tour"
              siteUrl={siteUrl}
              recordStatus={form.status}
              fallback={buildPublicTourFallback(form, {
                destinations,
                categories,
              })}
              onChange={(seo) => updateForm({ seo })}
              onPickOgImage={() => setPickerTarget("seoOg")}
            />
          )}

          {activeTab === "revisions" && (
            <div className={styles.listStack}>
              {revisions.length === 0 ? (
                <p>No immutable revisions recorded yet.</p>
              ) : (
                revisions.map((rev) => (
                  <div key={rev.id} className={styles.card}>
                    <div className={styles.panelHeader}>
                      <div>
                        <strong>Revision #{rev.revisionNumber}</strong>
                        <p style={{ margin: "2px 0" }}>{rev.summary}</p>
                        <small>
                          {new Date(rev.createdAt * 1000).toLocaleString()}
                        </small>
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          disabled={busy}
                          onClick={() => handleRestoreRevision(rev.id)}
                        >
                          Restore as New Revision
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      <MediaPickerModal
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        onSelect={(media) => {
          if (pickerTarget === "cover") {
            updateForm({ coverImageId: media.id, coverImageUrl: media.url });
          } else if (pickerTarget === "gallery") {
            updateForm({
              gallery: [
                ...form.gallery,
                {
                  mediaId: media.id,
                  alt: media.alt || "",
                  focalX: media.focalX ?? 0.5,
                  focalY: media.focalY ?? 0.5,
                },
              ],
            });
          } else if (pickerTarget === "seoOg") {
            updateForm({
              seo: {
                ...form.seo,
                ogImageMediaId: media.id,
                ogImageUrl: media.url,
              },
            });
          }
        }}
      />

      <CmsReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onConfirmPublish={saveAndPublish}
        kind="tours"
        canPublish={canPublish}
        busy={busy}
        actionLabel={form.status === "published" ? "Publish Tour Revision" : "Publish Tour Live"}
        live={
          liveDetail
            ? {
                ...liveDetail,
                publicPath: buildPublicTourFallback(liveDetail, {
                  destinations,
                  categories,
                }).path,
              }
            : { status: "draft" }
        }
        draft={{
          ...form,
          publicPath: buildPublicTourFallback(form, {
            destinations,
            categories,
          }).path,
        }}
        lookups={{ destinations, categories }}
      />
    </div>
  );
}
