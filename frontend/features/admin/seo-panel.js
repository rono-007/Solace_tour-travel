"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  adminApi,
  adminApiWithMeta,
  triggerFrontendRevalidate,
} from "./admin-api";
import { useAdminBreadcrumb, useAdminUnsavedGuard } from "./admin-context";
import CmsReviewModal from "./cms-review-modal";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import { computeCmsRevisionDiff, computeTourRevisionDiff } from "../../lib/cms-diff";
import {
  buildPublicPageFallback,
  buildPublicTourFallback,
  DEFAULT_SITE_ORIGIN,
  resolveEffectiveMetadata,
} from "../../lib/seo-metadata";
import styles from "./admin.module.css";

const PAGE_LIMIT = 25;

function stableJson(value) {
  return JSON.stringify(value ?? {});
}

function getEffectiveSeoFromRecord(kind, item) {
  if (!item) return { ...EMPTY_SEO };
  if (kind === "pages") {
    return {
      ...EMPTY_SEO,
      ...(item.draftSeo || item.seo || {}),
    };
  }
  const source = item.draft ? { ...item, ...item.draft } : item;
  return {
    ...EMPTY_SEO,
    ...(source.seo || {}),
  };
}

function formatEpochShort(epochSeconds) {
  if (typeof epochSeconds !== "number" || !Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return "";
  }
  return new Date(epochSeconds * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function SeoPanel({ staff, siteUrl = DEFAULT_SITE_ORIGIN }) {
  const router = useRouter();
  const perms = new Set(staff?.permissions || []);
  const canCmsRead = perms.has("cms:read");
  const canCmsWrite = perms.has("cms:write");
  const canCmsPublish = perms.has("cms:publish");
  const canToursRead = perms.has("tours:read");
  const canToursWrite = perms.has("tours:write");
  const canToursPublish = perms.has("tours:publish");

  const initialScope = canCmsRead ? "pages" : canToursRead ? "tours" : "none";

  const [scope, setScope] = useState(initialScope); // "pages" | "tours" | "none"
  const [view, setView] = useState("list"); // "list" | "editor"
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "unpublished" | "noindex" | "inherited"
  const [toursPage, setToursPage] = useState(1);

  const [pages, setPages] = useState([]);
  const [tours, setTours] = useState([]);
  const [toursMeta, setToursMeta] = useState({ total: 0, page: 1, limit: PAGE_LIMIT, totalPages: 1 });
  const [destinations, setDestinations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [redirectsCount, setRedirectsCount] = useState(0);

  const [listStatus, setListStatus] = useState("loading"); // "loading" | "ok" | "error"
  const [listError, setListError] = useState("");

  // Inline Quick Edit state
  const [quickEdit, setQuickEdit] = useState(null);
  // { kind, id, version, title, publicPath, fallback, raw, baseSeo, seoTitle, metaDescription }
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState("");

  // Full Record Editor state
  const [selected, setSelected] = useState(null);
  // { kind, id, title, slug, draftTitle, draftSlug, version, status, hasUnpublishedChanges, publishedAt, updatedAt, raw }
  const [seo, setSeo] = useState({ ...EMPTY_SEO });
  const [baselineSeo, setBaselineSeo] = useState({ ...EMPTY_SEO });
  const [revisions, setRevisions] = useState([]);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflictReloadNeeded, setConflictReloadNeeded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Unsaved-changes guard modal state
  const [unsavedPrompt, setUnsavedPrompt] = useState(null); // { action: fn, label: string }
  const savedScrollYRef = useRef(0);

  useAdminBreadcrumb(
    "SEO",
    view === "editor" && selected
      ? selected.draftTitle || selected.title
      : scope === "tours"
        ? "Tour Catalogue"
        : "Pages",
  );

  const isEditorDirty =
    view === "editor" &&
    Boolean(selected) &&
    stableJson(seo) !== stableJson(baselineSeo);

  const isQuickEditDirty =
    view === "list" &&
    Boolean(quickEdit) &&
    ((quickEdit.seoTitle || "") !== (quickEdit.initialSeoTitle || "") ||
      (quickEdit.metaDescription || "") !== (quickEdit.initialMetaDescription || ""));

  const hasUnsavedWork = isEditorDirty || isQuickEditDirty;

  // Browser tab unload guard
  useEffect(() => {
    if (!hasUnsavedWork) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedWork]);

  // Sidebar / global route navigation guard
  useAdminUnsavedGuard(hasUnsavedWork, (href) => {
    setUnsavedPrompt({
      label: "leave SEO Studio",
      action: () => router.push(href),
    });
  });

  // Load reference lookups + pages summary + redirects + tour count once
  async function loadLookupsAndPages() {
    const [pageList, destList, catList, redirectList, tourCountRes] = await Promise.all([
      canCmsRead ? adminApi("/cms/documents?kind=page") : Promise.resolve([]),
      canToursRead ? adminApi("/destinations?limit=50").catch(() => []) : Promise.resolve([]),
      canToursRead ? adminApi("/destinations/categories").catch(() => []) : Promise.resolve([]),
      canCmsRead ? adminApi("/cms/redirects").catch(() => []) : Promise.resolve([]),
      canToursRead ? adminApiWithMeta("/tours?page=1&limit=1").catch(() => ({ meta: null })) : Promise.resolve({ meta: null }),
    ]);
    setPages(Array.isArray(pageList) ? pageList : []);
    setDestinations(Array.isArray(destList) ? destList : []);
    setCategories(Array.isArray(catList) ? catList : []);
    setRedirectsCount(Array.isArray(redirectList) ? redirectList.length : 0);
    if (tourCountRes?.meta?.total !== undefined && scope !== "tours") {
      setToursMeta((prev) => ({ ...prev, total: tourCountRes.meta.total }));
    }
  }

  async function loadToursPage({
    page = toursPage,
    q = searchQuery,
    filter = filterMode,
  } = {}) {
    if (!canToursRead) return;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(PAGE_LIMIT));
    if (q.trim()) params.set("q", q.trim());
    if (filter === "unpublished") params.set("hasDraft", "true");
    if (filter === "noindex") params.set("visibility", "noindex");
    if (filter === "inherited") params.set("visibility", "inheritedTitle");

    const { data, meta } = await adminApiWithMeta(`/tours?${params.toString()}`);
    const rows = Array.isArray(data) ? data : [];
    setTours(rows);
    setToursMeta(
      meta || {
        total: rows.length,
        page,
        limit: PAGE_LIMIT,
        totalPages: 1,
      },
    );
  }

  async function refreshActiveList({
    nextScope = scope,
    nextPage = toursPage,
    nextQuery = searchQuery,
    nextFilter = filterMode,
  } = {}) {
    if (nextScope === "none") {
      setListStatus("ok");
      return;
    }
    setListStatus("loading");
    setListError("");
    try {
      if (nextScope === "tours") {
        await Promise.all([
          loadToursPage({ page: nextPage, q: nextQuery, filter: nextFilter }),
          destinations.length === 0 ? loadLookupsAndPages() : Promise.resolve(),
        ]);
      } else {
        await loadLookupsAndPages();
      }
      setListStatus("ok");
    } catch (e) {
      setListError(e.message || "Failed to load SEO records.");
      setListStatus("error");
    }
  }

  useEffect(() => {
    refreshActiveList({ nextScope: initialScope });
  }, []);

  // Debounced search handler on tours/pages when searchInput changes
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput === searchQuery) return;
      const runSearch = () => {
        setSearchQuery(searchInput);
        setToursPage(1);
        if (scope === "tours" && view === "list") {
          refreshActiveList({
            nextScope: "tours",
            nextPage: 1,
            nextQuery: searchInput,
            nextFilter: filterMode,
          });
        }
      };
      if (isQuickEditDirty) {
        setUnsavedPrompt({
          label: "update search",
          action: () => {
            setQuickEdit(null);
            runSearch();
          },
        });
      } else {
        setQuickEdit(null);
        runSearch();
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  async function openRecordEditor(kind, id) {
    savedScrollYRef.current = typeof window !== "undefined" ? window.scrollY : 0;
    setLoadingRecord(true);
    setError("");
    setNotice("");
    setConflictReloadNeeded(false);
    setPendingRevalidate(null);
    setQuickEdit(null);

    try {
      if (kind === "pages") {
        const [detail, revs] = await Promise.all([
          adminApi(`/cms/documents/${id}`),
          adminApi(`/cms/documents/${id}/revisions`).catch(() => []),
        ]);
        const source = detail.draft || detail.published || {};
        const initialSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
        setSelected({
          kind: "pages",
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
          draftTitle: detail.draftTitle || detail.title,
          draftSlug: detail.draftSlug || detail.slug,
          version: detail.version,
          status: detail.status,
          hasUnpublishedChanges: Boolean(detail.hasUnpublishedChanges),
          publishedAt: detail.publishedAt,
          updatedAt: detail.updatedAt,
          raw: detail,
        });
        setSeo(initialSeo);
        setBaselineSeo(initialSeo);
        setRevisions(Array.isArray(revs) ? revs : []);
      } else {
        const [detail, revs] = await Promise.all([
          adminApi(`/tours/${id}`),
          adminApi(`/tours/${id}/revisions`).catch(() => []),
        ]);
        const source = detail.draft ? { ...detail, ...detail.draft } : detail;
        const initialSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
        setSelected({
          kind: "tours",
          id: detail.id,
          title: detail.title,
          slug: detail.slug,
          draftTitle: source.title || detail.title,
          draftSlug: source.slug || detail.slug,
          version: detail.version,
          status: detail.status,
          hasUnpublishedChanges: Boolean(detail.hasUnpublishedChanges),
          publishedAt: detail.publishedAt,
          updatedAt: detail.updatedAt,
          raw: detail,
        });
        setSeo(initialSeo);
        setBaselineSeo(initialSeo);
        setRevisions(Array.isArray(revs) ? revs : []);
      }
      setView("editor");
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0 });
      }
    } catch (e) {
      setError(e.message || "Could not load SEO details.");
    } finally {
      setLoadingRecord(false);
    }
  }

  function returnToList() {
    setView("list");
    setError("");
    setConflictReloadNeeded(false);
    refreshActiveList({
      nextScope: scope,
      nextPage: toursPage,
      nextQuery: searchQuery,
      nextFilter: filterMode,
    });
    if (typeof window !== "undefined") {
      const targetY = savedScrollYRef.current;
      requestAnimationFrame(() => window.scrollTo(0, targetY));
    }
  }

  function requestGuardedAction(label, action) {
    if (!hasUnsavedWork) {
      action();
      return;
    }
    setUnsavedPrompt({ label, action });
  }

  async function startQuickEdit(kind, item) {
    const start = async () => {
      setQuickError("");
      setQuickBusy(true);
      try {
        if (kind === "pages") {
          const detail = await adminApi(`/cms/documents/${item.id}`);
          const source = detail.draft || detail.published || {};
          const currentSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
          const fallback = buildPublicPageFallback(detail);
          setQuickEdit({
            kind: "pages",
            id: detail.id,
            version: detail.version,
            title: detail.draftTitle || detail.title,
            publicPath: fallback.path,
            fallback,
            raw: detail,
            baseSeo: currentSeo,
            seoTitle: currentSeo.seoTitle || "",
            metaDescription: currentSeo.metaDescription || "",
            initialSeoTitle: currentSeo.seoTitle || "",
            initialMetaDescription: currentSeo.metaDescription || "",
          });
        } else {
          const detail = await adminApi(`/tours/${item.id}`);
          const source = detail.draft ? { ...detail, ...detail.draft } : detail;
          const currentSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
          const fallback = buildPublicTourFallback(detail, {
            destinations,
            categories,
          });
          setQuickEdit({
            kind: "tours",
            id: detail.id,
            version: detail.version,
            title: source.title || detail.title,
            publicPath: fallback.path,
            fallback,
            raw: detail,
            baseSeo: currentSeo,
            seoTitle: currentSeo.seoTitle || "",
            metaDescription: currentSeo.metaDescription || "",
            initialSeoTitle: currentSeo.seoTitle || "",
            initialMetaDescription: currentSeo.metaDescription || "",
          });
        }
      } catch (e) {
        setError(e.message || "Could not open Quick Edit.");
      } finally {
        setQuickBusy(false);
      }
    };

    if (isQuickEditDirty && quickEdit?.id !== item.id) {
      setUnsavedPrompt({
        label: `switch Quick Edit to "${item.draftTitle || item.title}"`,
        action: start,
      });
      return;
    }
    await start();
  }

  async function saveQuickEditDraft() {
    if (!quickEdit) return false;
    setQuickBusy(true);
    setQuickError("");
    setError("");
    try {
      const nextSeo = {
        ...quickEdit.baseSeo,
        seoTitle: quickEdit.seoTitle,
        metaDescription: quickEdit.metaDescription,
      };
      if (quickEdit.kind === "pages") {
        const raw = quickEdit.raw;
        const source = raw.draft || raw.published || {};
        await adminApi(`/cms/documents/${quickEdit.id}`, {
          method: "PUT",
          body: {
            version: quickEdit.version,
            title: raw.draftTitle || raw.title,
            slug: raw.draftSlug || raw.slug,
            createRedirectOnSlugChange:
              raw.draft?.createRedirectOnSlugChange ?? true,
            content: source.content || { schemaVersion: 1, sections: [] },
            seo: nextSeo,
            summary: "Quick-edited SEO title & description",
          },
        });
      } else {
        const raw = quickEdit.raw;
        const isLive = raw.status === "published";
        await adminApi(`/tours/${quickEdit.id}`, {
          method: "PATCH",
          body: {
            version: quickEdit.version,
            seo: nextSeo,
            saveAsDraft: isLive,
            revisionSummary: "Quick-edited tour SEO title & description",
          },
        });
      }
      setNotice(
        `Saved SEO draft for "${quickEdit.title}" without altering live content or unrelated draft fields.`,
      );
      setQuickEdit(null);
      await refreshActiveList({
        nextScope: scope,
        nextPage: toursPage,
        nextQuery: searchQuery,
        nextFilter: filterMode,
      });
      return true;
    } catch (e) {
      setQuickError(
        e.status === 409
          ? "Version conflict detected: another staff member modified this record. Your inputs are preserved below — copy or cancel to reload."
          : e.message || "Failed to save Quick Edit draft.",
      );
      return false;
    } finally {
      setQuickBusy(false);
    }
  }

  // Computes snapshots for Review & Publish modal (both Pages and Tours)
  const pageLiveSnapshot =
    selected?.kind === "pages"
      ? {
          exists:
            selected.raw.status === "published" && Boolean(selected.raw.published),
          title: selected.raw.title,
          slug: selected.raw.slug,
          publicPath:
            selected.raw.slug === "home" ? "/" : `/${selected.raw.slug}`,
          sections: selected.raw.published?.content?.sections || [],
          seo: selected.raw.published?.seo || {},
        }
      : { exists: false };

  const pageDraftSnapshot =
    selected?.kind === "pages"
      ? {
          title: selected.draftTitle || selected.title,
          slug: selected.draftSlug || selected.slug,
          publicPath:
            (selected.draftSlug || selected.slug) === "home"
              ? "/"
              : `/${selected.draftSlug || selected.slug}`,
          createRedirectOnSlugChange:
            selected.raw.draft?.createRedirectOnSlugChange ?? true,
          sections:
            (selected.raw.draft || selected.raw.published)?.content?.sections ||
            [],
          seo,
        }
      : {};

  const tourFallback =
    selected?.kind === "tours"
      ? buildPublicTourFallback(
          {
            ...selected.raw,
            draft: selected.raw.draft
              ? { ...selected.raw.draft, seo }
              : { seo },
          },
          { destinations, categories },
        )
      : null;

  const tourLiveSnapshot =
    selected?.kind === "tours"
      ? {
          ...selected.raw,
          publicPath: buildPublicTourFallback(selected.raw, {
            destinations,
            categories,
          }).path,
        }
      : {};

  const tourDraftSnapshot =
    selected?.kind === "tours"
      ? {
          ...(selected.raw.draft
            ? { ...selected.raw, ...selected.raw.draft }
            : selected.raw),
          publicPath: tourFallback?.path,
          seo,
        }
      : {};

  const activeDiff =
    selected?.kind === "pages"
      ? computeCmsRevisionDiff(pageLiveSnapshot, pageDraftSnapshot)
      : selected?.kind === "tours"
        ? computeTourRevisionDiff(tourLiveSnapshot, tourDraftSnapshot, {
            destinations,
            categories,
          })
        : null;

  const hasPendingNonSeoEdits = Boolean(activeDiff?.hasNonSeoChanges);

  const publishActionLabel = hasPendingNonSeoEdits
    ? selected?.kind === "pages"
      ? "Publish page revision"
      : "Publish tour revision"
    : "Publish SEO";

  async function saveEditorSeo(publishLive = false) {
    if (!selected) return false;
    setBusy(true);
    setError("");
    setNotice("");
    setConflictReloadNeeded(false);
    setPendingRevalidate(null);

    try {
      if (selected.kind === "pages") {
        const source = selected.raw.draft || selected.raw.published || {};
        const draftSlug = selected.draftSlug || selected.slug;
        const draftTitle = selected.draftTitle || selected.title;
        const saved = await adminApi(`/cms/documents/${selected.id}`, {
          method: "PUT",
          body: {
            version: selected.version,
            title: draftTitle,
            slug: draftSlug,
            createRedirectOnSlugChange:
              selected.raw.draft?.createRedirectOnSlugChange ?? true,
            content: source.content || { schemaVersion: 1, sections: [] },
            seo,
            summary: publishLive
              ? hasPendingNonSeoEdits
                ? "Published page revision from SEO Studio"
                : "Updated SEO & published"
              : "Updated SEO draft",
          },
        });

        if (publishLive && canCmsPublish) {
          await adminApi(`/cms/documents/${selected.id}/publish`, {
            method: "POST",
            body: { version: saved.version },
          });
          const publicPath = draftSlug === "home" ? "/" : `/${draftSlug}`;
          const revalOpts = {
            scope: "cms_page",
            slug: draftSlug,
            previousSlug:
              selected.raw.slug !== draftSlug ? selected.raw.slug : undefined,
            path: publicPath,
          };
          const reval = await triggerFrontendRevalidate(revalOpts);
          setReviewOpen(false);
          if (reval.ok) {
            setNotice(
              hasPendingNonSeoEdits
                ? "Page revision (including SEO) published live."
                : "Page SEO published live.",
            );
          } else {
            setPendingRevalidate({
              options: revalOpts,
              error: reval.error,
              label: "Published · refresh pending",
            });
            setNotice("Published · refresh pending");
          }
        } else {
          setNotice("Page SEO saved as draft.");
        }
        await reloadSelectedRecord("pages", selected.id);
        return true;
      }

      // Tours
      const isLive = selected.status === "published";
      const patched = await adminApi(`/tours/${selected.id}`, {
        method: "PATCH",
        body: {
          version: selected.version,
          seo,
          saveAsDraft: isLive && !publishLive,
          revisionSummary: publishLive
            ? "Updated tour SEO live"
            : "Saved tour SEO draft",
        },
      });

      if (publishLive && canToursPublish) {
        await adminApi(`/tours/${selected.id}/publish`, {
          method: "POST",
          body: { version: patched.version },
        });
        const revalOpts = {
          scope: "catalogue",
          path: tourFallback?.path || "/",
        };
        const reval = await triggerFrontendRevalidate(revalOpts);
        setReviewOpen(false);
        if (reval.ok) {
          setNotice(
            hasPendingNonSeoEdits
              ? "Tour revision (including SEO) published live."
              : "Tour SEO published live.",
          );
        } else {
          setPendingRevalidate({
            options: revalOpts,
            error: reval.error,
            label: "Published · refresh pending",
          });
          setNotice("Published · refresh pending");
        }
      } else {
        setNotice(
          isLive
            ? "Tour SEO staged as draft without changing live tour."
            : "Tour SEO saved as draft.",
        );
      }
      await reloadSelectedRecord("tours", selected.id);
      return true;
    } catch (e) {
      if (e.status === 409) {
        setConflictReloadNeeded(true);
        setError(
          "Version conflict detected: another staff member updated this record. Your unsaved SEO edits are preserved — review or reload before retrying.",
        );
      } else {
        setError(
          e.message ||
            "Failed to save SEO changes. Your inputs remain available.",
        );
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function reloadSelectedRecord(kind, id) {
    if (kind === "pages") {
      const [detail, revs] = await Promise.all([
        adminApi(`/cms/documents/${id}`),
        adminApi(`/cms/documents/${id}/revisions`).catch(() => []),
      ]);
      const source = detail.draft || detail.published || {};
      const nextSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
      setSelected({
        kind: "pages",
        id: detail.id,
        title: detail.title,
        slug: detail.slug,
        draftTitle: detail.draftTitle || detail.title,
        draftSlug: detail.draftSlug || detail.slug,
        version: detail.version,
        status: detail.status,
        hasUnpublishedChanges: Boolean(detail.hasUnpublishedChanges),
        publishedAt: detail.publishedAt,
        updatedAt: detail.updatedAt,
        raw: detail,
      });
      setSeo(nextSeo);
      setBaselineSeo(nextSeo);
      setRevisions(Array.isArray(revs) ? revs : []);
    } else {
      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${id}`),
        adminApi(`/tours/${id}/revisions`).catch(() => []),
      ]);
      const source = detail.draft ? { ...detail, ...detail.draft } : detail;
      const nextSeo = { ...EMPTY_SEO, ...(source.seo || {}) };
      setSelected({
        kind: "tours",
        id: detail.id,
        title: detail.title,
        slug: detail.slug,
        draftTitle: source.title || detail.title,
        draftSlug: source.slug || detail.slug,
        version: detail.version,
        status: detail.status,
        hasUnpublishedChanges: Boolean(detail.hasUnpublishedChanges),
        publishedAt: detail.publishedAt,
        updatedAt: detail.updatedAt,
        raw: detail,
      });
      setSeo(nextSeo);
      setBaselineSeo(nextSeo);
      setRevisions(Array.isArray(revs) ? revs : []);
    }
    setConflictReloadNeeded(false);
  }

  async function restoreRevisionAsDraft(revisionId) {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (selected.kind === "pages") {
        await adminApi(`/cms/documents/${selected.id}/restore`, {
          method: "POST",
          body: { version: selected.version, revisionId },
        });
      } else {
        await adminApi(`/tours/${selected.id}/revisions/restore`, {
          method: "POST",
          body: { version: selected.version, revisionId },
        });
      }
      await reloadSelectedRecord(selected.kind, selected.id);
      setNotice("Revision restored as a new draft. Live content remains unchanged.");
    } catch (e) {
      setError(e.message || "Could not restore revision.");
    } finally {
      setBusy(false);
    }
  }

  function handleScopeSwitch(nextScope) {
    if (nextScope === scope) return;
    requestGuardedAction(`switch to ${nextScope === "tours" ? "Tours" : "Pages"}`, () => {
      setQuickEdit(null);
      setScope(nextScope);
      setToursPage(1);
      setError("");
      setNotice("");
      refreshActiveList({
        nextScope,
        nextPage: 1,
        nextQuery: searchQuery,
        nextFilter: filterMode,
      });
    });
  }

  function handleFilterChange(nextFilter) {
    if (nextFilter === filterMode) return;
    requestGuardedAction("change filter", () => {
      setQuickEdit(null);
      setFilterMode(nextFilter);
      setToursPage(1);
      if (scope === "tours") {
        refreshActiveList({
          nextScope: "tours",
          nextPage: 1,
          nextQuery: searchQuery,
          nextFilter,
        });
      }
    });
  }

  function handlePageStep(nextPage) {
    requestGuardedAction(`go to page ${nextPage}`, () => {
      setQuickEdit(null);
      setToursPage(nextPage);
      refreshActiveList({
        nextScope: "tours",
        nextPage,
        nextQuery: searchQuery,
        nextFilter: filterMode,
      });
    });
  }

  async function handleUnsavedSaveAndContinue() {
    if (!unsavedPrompt) return;
    const saved =
      view === "editor"
        ? await saveEditorSeo(false)
        : await saveQuickEditDraft();
    if (saved) {
      const fn = unsavedPrompt.action;
      setUnsavedPrompt(null);
      fn();
    } else {
      // Keep prompt closed so user sees inline conflict/error banner & preserved inputs
      setUnsavedPrompt(null);
    }
  }

  function handleUnsavedDiscardAndContinue() {
    if (!unsavedPrompt) return;
    const fn = unsavedPrompt.action;
    setSeo(baselineSeo);
    setQuickEdit(null);
    setUnsavedPrompt(null);
    fn();
  }

  // Filter pages client-side cleanly
  const normalizedQ = searchQuery.trim().toLowerCase();
  const filteredPages = pages.filter((p) => {
    const itemSeo = getEffectiveSeoFromRecord("pages", p);
    if (filterMode === "unpublished" && !p.hasUnpublishedChanges && p.status !== "draft") {
      return false;
    }
    if (filterMode === "noindex" && !itemSeo.noindex) {
      return false;
    }
    if (filterMode === "inherited" && Boolean(itemSeo.seoTitle)) {
      return false;
    }
    if (normalizedQ) {
      const haystack = [
        p.title,
        p.draftTitle,
        p.slug,
        p.draftSlug,
        itemSeo.seoTitle,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(normalizedQ)) return false;
    }
    return true;
  });

  const activeRows = scope === "tours" ? tours : filteredPages;

  if (scope === "none") {
    return (
      <div className={styles.card}>
        <h1>SEO &amp; Search Visibility</h1>
        <p className={styles.panelSub}>
          Your staff account does not have read access to CMS pages or tours.
        </p>
      </div>
    );
  }

  // Editor metadata resolution for focused view
  const editorFallback =
    selected?.kind === "pages"
      ? buildPublicPageFallback({
          ...selected.raw,
          draftTitle: selected.draftTitle,
          draftSlug: selected.draftSlug,
          draft: {
            ...(selected.raw.draft || {}),
            seo,
          },
        })
      : selected?.kind === "tours"
        ? tourFallback
        : null;

  const editorResolved =
    selected && editorFallback
      ? resolveEffectiveMetadata({
          seo,
          fallback: editorFallback,
          siteUrl,
          status: selected.status,
        })
      : null;

  const canWriteSelected =
    selected?.kind === "pages" ? canCmsWrite : canToursWrite;
  const canPublishSelected =
    selected?.kind === "pages" ? canCmsPublish : canToursPublish;
  const saveStateLabel = isEditorDirty
    ? "Unsaved changes"
    : selected?.status === "published" && !selected?.hasUnpublishedChanges
      ? "Published"
      : "Draft saved";

  return (
    <div className={styles.formGrid}>
      {view === "list" ? (
        <>
          <div className={styles.panelHeader}>
            <div>
              <h1>SEO Studio</h1>
              <p className={styles.panelSub}>
                Find any page or tour package, Quick Edit search titles and descriptions, or inspect full social and canonical settings.
              </p>
            </div>
            <div className={styles.btnRow}>
              <Link href="/admin/settings#redirects" className={styles.btnSecondary}>
                URL Redirects ({redirectsCount})
              </Link>
            </div>
          </div>

          {error && <div className={styles.alertError}>{error}</div>}
          {notice && <div className={styles.alertSuccess}>{notice}</div>}
          <RevalidatePendingBanner
            pending={pendingRevalidate}
            onResolved={() => {
              setPendingRevalidate(null);
              setNotice("Published live and frontend cache refreshed.");
            }}
          />

          <div className={styles.card}>
            <div className={styles.seoToolbarRow} style={{ marginBottom: 14 }}>
              <div className={styles.tabBar} role="tablist" aria-label="Content type">
                {canCmsRead && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === "pages"}
                    className={
                      scope === "pages" ? styles.tabBtnActive : styles.tabBtn
                    }
                    onClick={() => handleScopeSwitch("pages")}
                  >
                    Pages ({pages.length})
                  </button>
                )}
                {canToursRead && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === "tours"}
                    className={
                      scope === "tours" ? styles.tabBtnActive : styles.tabBtn
                    }
                    onClick={() => handleScopeSwitch("tours")}
                  >
                    Tours ({toursMeta.total})
                  </button>
                )}
              </div>

              <form
                className={styles.btnRow}
                onSubmit={(e) => {
                  e.preventDefault();
                  const apply = () => {
                    setQuickEdit(null);
                    setSearchQuery(searchInput);
                    setToursPage(1);
                    if (scope === "tours") {
                      refreshActiveList({
                        nextScope: "tours",
                        nextPage: 1,
                        nextQuery: searchInput,
                        nextFilter: filterMode,
                      });
                    }
                  };
                  requestGuardedAction("search records", apply);
                }}
                style={{ flex: "1 1 280px", maxWidth: 420 }}
              >
                <input
                  type="search"
                  aria-label="Search title, slug, or destination"
                  className={styles.input}
                  style={{ flex: 1 }}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={`Search ${scope === "tours" ? "all tours by title, slug, or destination" : "pages by title or slug"}…`}
                />
                <button type="submit" className={styles.btnSecondary}>
                  Search
                </button>
              </form>
            </div>

            <div className={styles.seoFilterBar} role="group" aria-label="SEO filters">
              {[
                ["all", "All records"],
                ["unpublished", "Unpublished changes"],
                ["noindex", "Hidden from search"],
                ["inherited", "Inherited titles"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filterMode === key}
                  className={
                    filterMode === key
                      ? `${styles.seoFilterChip} ${styles.seoFilterChipActive}`
                      : styles.seoFilterChip
                  }
                  onClick={() => handleFilterChange(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {listStatus === "loading" ? (
            <div className={styles.card}>
              <p className={styles.panelSub}>Loading SEO catalogue…</p>
            </div>
          ) : listStatus === "error" ? (
            <div className={styles.alertError}>
              <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                <span>{listError || "Could not load records."}</span>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => refreshActiveList()}
                >
                  Retry
                </button>
              </div>
            </div>
          ) : activeRows.length === 0 ? (
            <div className={styles.emptyState}>
              <p style={{ margin: "0 0 10px" }}>
                No {scope === "tours" ? "tour packages" : "pages"} match your current search or filter.
              </p>
              {(searchInput || filterMode !== "all") && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => {
                    requestGuardedAction("clear filters", () => {
                      setSearchInput("");
                      setSearchQuery("");
                      setFilterMode("all");
                      setToursPage(1);
                      setQuickEdit(null);
                      if (scope === "tours") {
                        refreshActiveList({
                          nextScope: "tours",
                          nextPage: 1,
                          nextQuery: "",
                          nextFilter: "all",
                        });
                      }
                    });
                  }}
                >
                  Clear search &amp; filters
                </button>
              )}
            </div>
          ) : (
            <div className={styles.seoTable}>
              {activeRows.map((item) => {
                const isPage = scope === "pages";
                const itemSeo = getEffectiveSeoFromRecord(scope, item);
                const fallback = isPage
                  ? buildPublicPageFallback(item)
                  : buildPublicTourFallback(item, { destinations, categories });
                const resolved = resolveEffectiveMetadata({
                  seo: itemSeo,
                  fallback,
                  siteUrl,
                  status: item.status,
                });
                const displayTitle = isPage
                  ? item.draftTitle || item.title
                  : item.draft?.title || item.title;
                const canWriteItem = isPage ? canCmsWrite : canToursWrite;
                const isQuickOpen = quickEdit?.id === item.id;

                return (
                  <article key={item.id} className={styles.seoRowCard}>
                    <div className={styles.seoRowMain}>
                      <div>
                        <div className={styles.seoRowTitle}>{displayTitle}</div>
                        <span className={styles.seoPathCode}>{fallback.path}</span>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div className={styles.btnRow} style={{ gap: 6, marginBottom: 3 }}>
                          <small style={{ fontWeight: 600, color: "var(--pine-deep)" }}>
                            Effective SEO title
                          </small>
                          <span className={resolved.titleInherited ? styles.badge : styles.badgeDraft}>
                            {resolved.titleInherited ? "Inherited" : "Custom"}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 13,
                            color: "var(--ink)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={resolved.title}
                        >
                          {resolved.title}
                        </div>
                      </div>

                      <div className={styles.btnRow}>
                        <span
                          className={
                            resolved.noindex ? styles.badgeWarn : styles.badgeLive
                          }
                        >
                          {resolved.noindex ? "Hidden from search" : "Visible in search"}
                        </span>
                        <span
                          className={
                            item.status === "published" && !item.hasUnpublishedChanges
                              ? styles.badgeLive
                              : styles.badgeDraft
                          }
                        >
                          {item.hasUnpublishedChanges
                            ? "Staged draft"
                            : item.status}
                        </span>
                      </div>

                      <div className={styles.btnRow}>
                        {canWriteItem && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={quickBusy && !isQuickOpen}
                            onClick={() =>
                              isQuickOpen
                                ? requestGuardedAction("cancel Quick Edit", () => {
                                    setQuickEdit(null);
                                    setQuickError("");
                                  })
                                : startQuickEdit(scope, item)
                            }
                          >
                            {isQuickOpen ? "Close Quick Edit" : "Quick Edit"}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          disabled={loadingRecord}
                          onClick={() =>
                            requestGuardedAction(
                              `open "${displayTitle}"`,
                              () => openRecordEditor(scope, item.id),
                            )
                          }
                        >
                          {canWriteItem ? "Edit SEO" : "Inspect SEO"}
                        </button>
                      </div>
                    </div>

                    {isQuickOpen && quickEdit && (
                      <div className={styles.seoQuickEditBox} aria-label={`Quick Edit SEO for ${quickEdit.title}`}>
                        <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                          <strong>Quick Edit SEO — {quickEdit.title}</strong>
                          <small className={styles.panelSub}>
                            Saves a draft without overwriting live content or pending itinerary/page drafts.
                          </small>
                        </div>

                        {quickError && <div className={styles.alertError}>{quickError}</div>}

                        <label className={styles.fieldLabel}>
                          <span className={styles.seoFieldHeader}>
                            <span>Search Title (SEO Title)</span>
                            {quickEdit.seoTitle && (
                              <button
                                type="button"
                                className={styles.linkResetBtn}
                                onClick={() =>
                                  setQuickEdit((prev) => ({ ...prev, seoTitle: "" }))
                                }
                              >
                                Restore default
                              </button>
                            )}
                          </span>
                          <input
                            className={styles.input}
                            maxLength={160}
                            value={quickEdit.seoTitle}
                            onChange={(e) =>
                              setQuickEdit((prev) => ({
                                ...prev,
                                seoTitle: e.target.value,
                              }))
                            }
                            placeholder={quickEdit.fallback.title}
                          />
                        </label>

                        <label className={styles.fieldLabel}>
                          <span className={styles.seoFieldHeader}>
                            <span>Meta Description</span>
                            {quickEdit.metaDescription && (
                              <button
                                type="button"
                                className={styles.linkResetBtn}
                                onClick={() =>
                                  setQuickEdit((prev) => ({
                                    ...prev,
                                    metaDescription: "",
                                  }))
                                }
                              >
                                Restore default
                              </button>
                            )}
                          </span>
                          <textarea
                            className={styles.textarea}
                            rows={2}
                            maxLength={320}
                            value={quickEdit.metaDescription}
                            onChange={(e) =>
                              setQuickEdit((prev) => ({
                                ...prev,
                                metaDescription: e.target.value,
                              }))
                            }
                            placeholder={quickEdit.fallback.description}
                          />
                        </label>

                        <div className={styles.btnRow}>
                          <button
                            type="button"
                            className={styles.btnPrimary}
                            disabled={quickBusy}
                            onClick={saveQuickEditDraft}
                          >
                            {quickBusy ? "Saving..." : "Save draft"}
                          </button>
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={quickBusy}
                            onClick={() =>
                              requestGuardedAction("cancel Quick Edit", () => {
                                setQuickEdit(null);
                                setQuickError("");
                              })
                            }
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              {scope === "tours" && (
                <div className={styles.seoPagination}>
                  <small className={styles.panelSub}>
                    Page {toursMeta.page} of {toursMeta.totalPages} · {toursMeta.total} tour package(s)
                  </small>
                  <div className={styles.btnRow}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={toursMeta.page <= 1}
                      onClick={() => handlePageStep(toursMeta.page - 1)}
                    >
                      ← Previous
                    </button>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={toursMeta.page >= toursMeta.totalPages}
                      onClick={() => handlePageStep(toursMeta.page + 1)}
                    >
                      Next →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Focused Record Editor */
        <>
          <div className={styles.stickyEditorBar} role="region" aria-label="SEO editor controls">
            <div className={styles.stickyTitleBlock}>
              <div className={styles.btnRow} style={{ gap: 8 }}>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={() => requestGuardedAction("return to SEO list", returnToList)}
                >
                  ← Back to SEO List
                </button>
              </div>
              <div className={styles.stickyTitleRow}>
                <h2>{selected?.draftTitle || selected?.title || "SEO Record"}</h2>
                {selected && (
                  <>
                    <span
                      className={
                        selected.status === "published"
                          ? styles.badgeLive
                          : styles.badgeDraft
                      }
                    >
                      {selected.status}
                    </span>
                    <span
                      className={
                        saveStateLabel === "Published"
                          ? styles.badgeLive
                          : styles.badgeDraft
                      }
                    >
                      {saveStateLabel}
                    </span>
                  </>
                )}
              </div>
              <div className={styles.stickyMetaLine}>
                <span>{editorFallback?.path || "/"}</span>
                {selected && !isEditorDirty && (
                  <span>
                    · v{selected.version}
                    {selected.updatedAt ? ` · Saved ${formatEpochShort(selected.updatedAt)}` : ""}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.btnRow}>
              {selected && (
                <a
                  href={`/api/admin/preview?path=${encodeURIComponent(editorFallback?.path || "/")}`}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.btnSecondary}
                >
                  Preview Draft ↗
                </a>
              )}
              {canWriteSelected && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={busy}
                  onClick={() => saveEditorSeo(false)}
                >
                  Save Draft
                </button>
              )}
              {canPublishSelected && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy}
                  onClick={() => setReviewOpen(true)}
                >
                  Review &amp; publish
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className={styles.alertError}>
              <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                <span>{error}</span>
                {conflictReloadNeeded && selected && (
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => reloadSelectedRecord(selected.kind, selected.id)}
                  >
                    Reload latest version
                  </button>
                )}
              </div>
            </div>
          )}
          {notice && <div className={styles.alertSuccess}>{notice}</div>}
          <RevalidatePendingBanner
            pending={pendingRevalidate}
            onResolved={() => {
              setPendingRevalidate(null);
              setNotice("Published live and frontend cache refreshed.");
            }}
          />

          <div className={styles.seoEditorGrid}>
            <div className={styles.formGrid}>
              {hasPendingNonSeoEdits && (
                <div className={styles.alertWarn}>
                  <strong>Unpublished content changes also exist in this draft.</strong>
                  <div style={{ fontSize: "0.85rem", marginTop: 4 }}>
                    {selected?.kind === "pages"
                      ? "Review & publish will publish pending page edits (title, URL/redirect, or section changes) alongside SEO. Save Draft keeps your changes staged."
                      : `Review & publish will publish pending tour edits (${(activeDiff?.sectionChanges || [])
                          .map((c) => c.label)
                          .slice(0, 4)
                          .join(", ")}) alongside SEO. Save Draft keeps live tour pages unchanged.`}
                  </div>
                </div>
              )}

              <SeoFieldsEditor
                value={seo}
                showStructuredData={selected?.kind === "pages"}
                entityLabel={selected?.kind === "tours" ? "Tour" : "Page"}
                fallback={editorFallback}
                siteUrl={siteUrl}
                recordStatus={selected?.status || "draft"}
                readOnly={!canWriteSelected}
                onPickOgImage={() => setPickerOpen(true)}
                onChange={setSeo}
              />
            </div>

            <aside className={styles.seoPublishSidebar} aria-label="Publish and revision summary">
              <div className={styles.editorCard}>
                <h3 style={{ marginTop: 0 }}>Publication &amp; Visibility</h3>
                <div className={styles.formGrid} style={{ gap: 10 }}>
                  <div className={styles.miniMetric}>
                    <small>Live route</small>
                    <strong style={{ fontSize: 13.5, wordBreak: "break-all" }}>
                      {editorResolved?.origin}
                      {editorFallback?.path || "/"}
                    </strong>
                  </div>

                  <div className={styles.row2}>
                    <div className={styles.miniMetric}>
                      <small>Search visibility</small>
                      <strong style={{ fontSize: 13.5 }}>
                        {editorResolved?.noindex ? "Hidden" : "Visible"}
                      </strong>
                    </div>
                    <div className={styles.miniMetric}>
                      <small>Sitemap</small>
                      <strong style={{ fontSize: 13.5 }}>
                        {editorResolved?.inSitemap ? "Included" : "Excluded"}
                      </strong>
                    </div>
                  </div>

                  {!canWriteSelected && (
                    <p className={styles.panelSub}>
                      Read-only access: editing or publishing requires {selected?.kind === "tours" ? "tours:write / tours:publish" : "cms:write / cms:publish"}.
                    </p>
                  )}

                  {canWriteSelected && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={busy}
                      onClick={() => saveEditorSeo(false)}
                    >
                      {busy ? "Saving..." : "Save Draft"}
                    </button>
                  )}
                  {canPublishSelected && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy}
                      onClick={() => setReviewOpen(true)}
                    >
                      Review &amp; publish
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.secondaryCard}>
                <h3 style={{ marginTop: 0 }}>Revisions ({revisions.length})</h3>
                {revisions.length === 0 ? (
                  <p className={styles.panelSub}>No revisions recorded yet.</p>
                ) : (
                  <div className={styles.listStack}>
                    {revisions.slice(0, 6).map((rev) => (
                      <div key={rev.id} className={styles.listItem}>
                        <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                          <strong>Rev #{rev.revisionNumber}</strong>
                          <small>{formatEpochShort(rev.createdAt)}</small>
                        </div>
                        <small>{rev.summary || "Saved revision"}</small>
                        {canWriteSelected && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            style={{ marginTop: 4, justifySelf: "start" }}
                            disabled={busy}
                            onClick={() =>
                              requestGuardedAction(
                                `restore revision #${rev.revisionNumber}`,
                                () => restoreRevisionAsDraft(rev.id),
                              )
                            }
                          >
                            Restore as New Draft
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </>
      )}

      {/* Unsaved-Changes Confirmation Modal */}
      {unsavedPrompt && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved SEO changes"
        >
          <div className={styles.modalPanel} style={{ maxWidth: 500 }}>
            <h2 style={{ marginTop: 0 }}>Unsaved SEO Changes</h2>
            <p className={styles.panelSub}>
              Save your SEO changes as a draft before you {unsavedPrompt.label}?
            </p>
            <div className={styles.btnRow} style={{ justifyContent: "flex-end", marginTop: 16 }}>
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => setUnsavedPrompt(null)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={handleUnsavedDiscardAndContinue}
              >
                Discard
              </button>
              {(canCmsWrite || canToursWrite) && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy || quickBusy}
                  onClick={handleUnsavedSaveAndContinue}
                >
                  Save draft
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {selected && (
        <CmsReviewModal
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          onConfirmPublish={() => saveEditorSeo(true)}
          kind={selected.kind}
          canPublish={canPublishSelected}
          busy={busy}
          actionLabel={publishActionLabel}
          live={selected.kind === "pages" ? pageLiveSnapshot : tourLiveSnapshot}
          draft={selected.kind === "pages" ? pageDraftSnapshot : tourDraftSnapshot}
          lookups={{ destinations, categories }}
        />
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(media) =>
          setSeo((prev) => ({
            ...prev,
            ogImageMediaId: media.id,
            ogImageUrl: media.url,
          }))
        }
      />
    </div>
  );
}
