"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  adminApi,
  adminApiWithMeta,
  triggerFrontendRevalidate,
} from "./admin-api";
import { useAdminBreadcrumb, useAdminUnsavedGuard } from "./admin-context";
import CmsReviewModal from "./cms-review-modal";
import { convertImageToWebp } from "./convert-to-webp";
import MediaPickerModal from "./media-picker";
import RevalidatePendingBanner from "./revalidate-banner";
import SeoFieldsEditor, { EMPTY_SEO } from "./seo-fields";
import { buildPublicTourFallback, DEFAULT_SITE_ORIGIN } from "../../lib/seo-metadata";
import styles from "./admin.module.css";

function stableSnapshot(value) {
  return JSON.stringify(value ?? null);
}

function slugifyLabel(raw) {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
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

async function fetchAllPaginated(basePath) {
  const sep = basePath.includes("?") ? "&" : "?";
  const all = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, meta } = await adminApiWithMeta(
      `${basePath}${sep}limit=50&page=${page}`,
    );
    const rows = Array.isArray(data) ? data : [];
    all.push(...rows);
    const hasNext =
      meta && typeof meta.hasNextPage === "boolean"
        ? meta.hasNextPage
        : rows.length === 50;
    if (!hasNext) break;
  }
  return all;
}

const EMPTY_DESTINATION_FORM = {
  id: null,
  version: 1,
  slug: "",
  name: "",
  country: "",
  region: "",
  classification: "domestic",
  summary: "",
  description: "",
  coverImageId: null,
  coverImageUrl: "",
  status: "draft",
  seo: { ...EMPTY_SEO },
  deletedAt: null,
  updatedAt: null,
};

const EMPTY_CATEGORY_FORM = {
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

function makeBlankTour(destination = null, categories = []) {
  const defaultDays = 5;
  const destId = destination?.id || "";
  return {
    id: null,
    version: 1,
    slug: "",
    title: "",
    destinationId: destId,
    classification: destination?.classification || "domestic",
    format: "private",
    categoryIds: categories[0]?.id ? [categories[0].id] : [],
    summary: "",
    description: "",
    days: defaultDays,
    nights: defaultDays - 1,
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
      { day: 1, title: "Arrival", description: "" },
      { day: 2, title: "Day 2", description: "" },
      { day: 3, title: "Day 3", description: "" },
      { day: 4, title: "Day 4", description: "" },
      { day: 5, title: "Departure", description: "" },
    ],
    inclusions: ["Handpicked stays with breakfast", "Private local transfers"],
    exclusions: ["Airfare", "Personal expenses"],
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
    updatedAt: null,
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
      countChildrenTowardOccupancy:
        source.travellerRules?.countChildrenTowardOccupancy !== false,
      countInfantsTowardOccupancy:
        source.travellerRules?.countInfantsTowardOccupancy === true,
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
    updatedAt: pkg.updatedAt ?? null,
  };
}

function hydrateDestinationForm(dest) {
  return {
    ...EMPTY_DESTINATION_FORM,
    ...dest,
    coverImageUrl: dest.coverImage?.url || "",
    seo: { ...EMPTY_SEO, ...(dest.seo || {}) },
  };
}

export function CatalogueThumbnail({
  imageId,
  directUrl = "",
  title = "",
  canReadMedia = false,
  size = "sm",
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [imageId, directUrl]);

  const resolvedSrc = useMemo(() => {
    if (directUrl && (directUrl.startsWith("/assets/") || /^https?:\/\//i.test(directUrl))) {
      return directUrl;
    }
    if (imageId && canReadMedia) {
      return `/api/admin/media/${encodeURIComponent(imageId)}/raw`;
    }
    if (directUrl && canReadMedia && directUrl.startsWith("/api/v1/media/")) {
      return directUrl.replace("/api/v1/media/", "/api/admin/media/") + "/raw";
    }
    return "";
  }, [imageId, directUrl, canReadMedia]);

  const showImg = Boolean(resolvedSrc && !failed);
  const boxClass =
    size === "lg" ? styles.catCoverPreview : styles.tourThumb;

  return (
    <div
      className={boxClass}
      style={size === "md" ? { width: 68, height: 54 } : undefined}
      aria-hidden="true"
    >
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
          src={resolvedSrc}
          alt={title ? `${title} photo` : "Cover photo"}
          loading="lazy"
          style={
            loaded
              ? undefined
              : { position: "absolute", width: 1, height: 1, opacity: 0 }
          }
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

function validateTourForm(form, { forPublish = false } = {}) {
  const errors = {};
  const title = (form.title || "").trim();
  const slug = (form.slug || "").trim();
  const summary = (form.summary || "").trim();
  const description = (form.description || "").trim();
  const days = Number(form.days);
  const nights = Number(form.nights);
  const minTravellers = Number(form.minTravellers);
  const maxTravellers = Number(form.maxTravellers);
  const minDeparture = Number(form.minDepartureTravellers);
  const adultsMin = Number(form.travellerRules?.adultsMin ?? 1);
  const itinerary = Array.isArray(form.itinerary) ? form.itinerary : [];
  const inclusions = (form.inclusions || []).map((s) => s.trim()).filter(Boolean);

  if (title.length < 2) {
    errors.title = "Enter a tour name (at least 2 characters).";
  } else if (title.length > 160) {
    errors.title = "Keep the tour name under 160 characters.";
  }

  if (!slug) {
    errors.slug = "Enter a web address for this tour (for example, sikkim-mountain-escape).";
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    errors.slug = "Use lowercase letters, numbers, and single hyphens only (no spaces).";
  }

  if (!form.destinationId) {
    errors.destinationId = "Choose a destination for this tour.";
  }

  if (!Array.isArray(form.categoryIds) || form.categoryIds.length === 0) {
    errors.categoryIds = "Choose at least one trip category.";
  }

  if (!summary) {
    errors.summary = "Add a short summary so travellers see what this trip offers.";
  } else if (summary.length > 320) {
    errors.summary = "Keep the short summary under 320 characters.";
  }

  if (!description) {
    errors.description = "Add a full trip overview describing the experience.";
  }

  if (!Number.isInteger(days) || days < 1 || days > 60) {
    errors.days = "Number of days must be a whole number between 1 and 60.";
  }

  if (!Number.isInteger(nights) || nights < 0 || nights > 60) {
    errors.nights = "Number of nights must be 0 or higher.";
  } else if (Number.isInteger(days) && nights > days) {
    errors.nights = `Number of nights (${nights}) cannot be more than number of days (${days}).`;
  }

  if (itinerary.length > days && Number.isInteger(days) && days >= 1) {
    errors.itinerary = `You have ${itinerary.length} itinerary days, which is more than the ${days}-day trip duration.`;
  } else if (forPublish && itinerary.length !== days) {
    const missing = Math.max(0, days - itinerary.length);
    errors.itinerary =
      missing > 0
        ? `Add ${missing} more ${missing === 1 ? "day" : "days"} so every day of this ${days}-day tour is described before publishing.`
        : `Itinerary days (${itinerary.length}) must match the trip duration (${days} days) before publishing.`;
  }

  itinerary.forEach((dayItem, idx) => {
    const dayTitle = String(dayItem?.title || "").trim();
    const dayDesc = String(dayItem?.description || "").trim();
    if (!dayTitle) {
      errors[`itinerary.${idx}.title`] = `Enter a title for Day ${idx + 1}.`;
    } else if (dayTitle.length > 120) {
      errors[`itinerary.${idx}.title`] = `Keep Day ${idx + 1} title under 120 characters.`;
    }
    if (!dayDesc) {
      errors[`itinerary.${idx}.description`] = `Describe what happens on Day ${idx + 1}.`;
    } else if (dayDesc.length > 1500) {
      errors[`itinerary.${idx}.description`] = `Keep Day ${idx + 1} details under 1,500 characters.`;
    }
  });

  if (forPublish && inclusions.length === 0) {
    errors.inclusions = "List at least one included item before publishing this tour.";
  }

  if (!Number.isInteger(minTravellers) || minTravellers < 1 || minTravellers > 50) {
    errors.minTravellers = "Minimum travellers must be between 1 and 50.";
  }
  if (!Number.isInteger(maxTravellers) || maxTravellers < 1 || maxTravellers > 100) {
    errors.maxTravellers = "Maximum travellers must be between 1 and 100.";
  } else if (Number.isInteger(minTravellers) && minTravellers > maxTravellers) {
    errors.minTravellers = "Minimum travellers cannot be higher than maximum travellers.";
  }
  if (!Number.isInteger(minDeparture) || minDeparture < 1 || minDeparture > 100) {
    errors.minDepartureTravellers = "Minimum departure group size must be between 1 and 100.";
  }
  if (!Number.isInteger(adultsMin) || adultsMin < 1 || adultsMin > 50) {
    errors.adultsMin = "Minimum adults must be between 1 and 50.";
  } else if (Number.isInteger(maxTravellers) && adultsMin > maxTravellers) {
    errors.adultsMin = "Minimum adults cannot exceed maximum travellers per enquiry.";
  }

  return errors;
}

function validateDestinationForm(destForm) {
  const errors = {};
  if ((destForm.name || "").trim().length < 2) {
    errors.name = "Enter a destination name (at least 2 characters).";
  }
  const slug = (destForm.slug || "").trim();
  if (!slug) {
    errors.slug = "Enter a web address for this destination.";
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    errors.slug = "Use lowercase letters, numbers, and hyphens only.";
  }
  if (!(destForm.summary || "").trim()) {
    errors.summary = "Add a short tagline for this destination.";
  }
  if (!(destForm.description || "").trim()) {
    errors.description = "Add an overview describing this destination.";
  }
  return errors;
}

function mapServerFieldErrors(fields) {
  if (!fields || typeof fields !== "object") return {};
  const mapped = {};
  for (const [key, messages] of Object.entries(fields)) {
    const first = Array.isArray(messages) ? messages[0] : String(messages || "");
    if (!first) continue;
    if (key === "travellerRules.adultsMin") {
      mapped.adultsMin = first;
    } else {
      mapped[key] = first;
    }
  }
  return mapped;
}

export default function TourCataloguePanel({
  staff,
  initialDestinationId = "",
  initialTourId = "",
  initialQuery = "",
  initialView = "",
  siteUrl = DEFAULT_SITE_ORIGIN,
}) {
  const router = useRouter();
  const perms = useMemo(() => new Set(staff?.permissions || []), [staff]);
  const canReadTours = perms.has("tours:read");
  const canWriteTours = perms.has("tours:write");
  const canPublishTours = perms.has("tours:publish");
  const canRestoreTours = perms.has("tours:restore");
  const canReadDestinations = perms.has("destinations:read");
  const canWriteDestinations = perms.has("destinations:write");
  const canReadMedia = perms.has("media:read");
  const canWriteMedia = perms.has("media:write");

  // Navigation screens:
  // "destinations" | "destination" | "tour-editor" | "destination-form" | "categories"
  const [screen, setScreen] = useState(
    !canReadDestinations && canReadTours
      ? "tours-flat"
      : initialView === "categories"
        ? "categories"
        : "destinations",
  );
  const [returnTarget, setReturnTarget] = useState("destinations"); // "destinations" | "destination"
  const [destFormReturn, setDestFormReturn] = useState("destinations"); // "destinations" | "destination"

  // Lists & lookups
  const [destinations, setDestinations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedDestId, setSelectedDestId] = useState("");
  const [destTours, setDestTours] = useState([]);
  const [destToursLoading, setDestToursLoading] = useState(false);

  // Search state (persisted on return)
  const [searchInput, setSearchInput] = useState(initialQuery || "");
  const [searchQuery, setSearchQuery] = useState(initialQuery || "");
  const [searchTours, setSearchTours] = useState([]);
  const [searchToursLoading, setSearchToursLoading] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);

  // Tour editor state
  const [tourForm, setTourForm] = useState(() => makeBlankTour());
  const [tourBaseline, setTourBaseline] = useState(() => makeBlankTour());
  const [tourLiveDetail, setTourLiveDetail] = useState(null);
  const [tourRevisions, setTourRevisions] = useState([]);
  const [tourSlugTouched, setTourSlugTouched] = useState(false);
  const [tourErrors, setTourErrors] = useState({});
  const [travellerRulesOpen, setTravellerRulesOpen] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [conflictReloadNeeded, setConflictReloadNeeded] = useState(false);

  // Destination editor state
  const [destForm, setDestForm] = useState(EMPTY_DESTINATION_FORM);
  const [destBaseline, setDestBaseline] = useState(EMPTY_DESTINATION_FORM);
  const [destSlugTouched, setDestSlugTouched] = useState(false);
  const [destErrors, setDestErrors] = useState({});
  const [destSeoOpen, setDestSeoOpen] = useState(false);

  // Category editor state
  const [catForm, setCatForm] = useState(EMPTY_CATEGORY_FORM);

  // Shared UI & feedback state
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [permanentDeleteModal, setPermanentDeleteModal] = useState(null);
  const [pendingRevalidate, setPendingRevalidate] = useState(null);
  const [pickerTarget, setPickerTarget] = useState(null); // "tourCover" | "tourGallery" | "tourOg" | "destCover"
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverDragTarget, setCoverDragTarget] = useState("");
  const [unsavedPrompt, setUnsavedPrompt] = useState(null); // { label, onContinue, onSaveAndContinue }

  // Saved scroll positions to restore when navigating back
  const scrollPositionsRef = useRef({
    destinations: 0,
    destination: 0,
  });

  const selectedDestination = useMemo(
    () => destinations.find((d) => d.id === selectedDestId) || null,
    [destinations, selectedDestId],
  );

  const isTourDirty =
    screen === "tour-editor" &&
    canWriteTours &&
    stableSnapshot(tourForm) !== stableSnapshot(tourBaseline);

  const isDestDirty =
    screen === "destination-form" &&
    canWriteDestinations &&
    stableSnapshot(destForm) !== stableSnapshot(destBaseline);

  const hasUnsavedWork = isTourDirty || isDestDirty;

  // Dynamic breadcrumb
  const breadcrumbItem = useMemo(() => {
    if (screen === "categories") return "Travel styles";
    if (screen === "destination-form") {
      return destForm.id ? `${destForm.name || "Edit"} › Details` : "Add destination";
    }
    if (screen === "destination" && selectedDestination) {
      return selectedDestination.name;
    }
    if (screen === "tour-editor") {
      const dest = destinations.find((d) => d.id === tourForm.destinationId);
      const tourTitle = tourForm.title?.trim() || "New tour";
      return dest ? `${dest.name} › ${tourTitle}` : tourTitle;
    }
    return "";
  }, [screen, destForm.id, destForm.name, selectedDestination, destinations, tourForm.destinationId, tourForm.title]);

  useAdminBreadcrumb("Tour catalogue", breadcrumbItem);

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

  // Sidebar navigation guard
  useAdminUnsavedGuard(hasUnsavedWork, (href) => {
    setUnsavedPrompt({
      label: "leave this page",
      onSaveAndContinue: isTourDirty ? () => saveTourDraft({ afterSave: () => router.push(href) }) : () => saveDestinationForm({ afterSave: () => router.push(href) }),
      onContinue: () => {
        resetDirtyBaselines();
        router.push(href);
      },
    });
  });

  function resetDirtyBaselines() {
    setTourBaseline(tourForm);
    setDestBaseline(destForm);
  }

  function restoreScrollFor(targetScreen) {
    if (typeof window === "undefined") return;
    const y = scrollPositionsRef.current[targetScreen] ?? 0;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: "auto" });
    });
  }

  const refreshLookups = useCallback(async () => {
    if (!canReadDestinations && !canReadTours) {
      setLoading(false);
      return { destList: [], catList: [] };
    }
    const [destList, catList] = await Promise.all([
      canReadDestinations
        ? fetchAllPaginated(`/destinations?includeDeleted=${showDeleted}`)
        : Promise.resolve([]),
      canReadDestinations
        ? adminApi("/destinations/categories").catch(() => [])
        : Promise.resolve([]),
    ]);
    const cleanDests = Array.isArray(destList) ? destList : [];
    const cleanCats = Array.isArray(catList) ? catList : [];
    setDestinations(cleanDests);
    setCategories(cleanCats);
    return { destList: cleanDests, catList: cleanCats };
  }, [canReadDestinations, canReadTours, showDeleted]);

  const loadDestinationTours = useCallback(
    async (destId) => {
      if (!canReadTours) {
        setDestTours([]);
        return [];
      }
      setDestToursLoading(true);
      try {
        const query = destId
          ? `/tours?destinationId=${encodeURIComponent(destId)}&includeDeleted=${showDeleted}`
          : `/tours?includeDeleted=${showDeleted}`;
        const items = await fetchAllPaginated(query);
        setDestTours(items);
        return items;
      } catch (e) {
        setError(e.message || "Could not load tours for this destination.");
        return [];
      } finally {
        setDestToursLoading(false);
      }
    },
    [canReadTours, showDeleted],
  );

  // Initial load & deep link resolution
  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError("");
      try {
        const { destList } = await refreshLookups();
        if (!active) return;

        if (initialTourId && canReadTours) {
          const [detail, revs] = await Promise.all([
            adminApi(`/tours/${initialTourId}`),
            adminApi(`/tours/${initialTourId}/revisions`).catch(() => []),
          ]);
          if (!active) return;
          const hydrated = hydrateTourForm(detail);
          setTourLiveDetail(detail);
          setTourForm(hydrated);
          setTourBaseline(hydrated);
          setTourSlugTouched(true);
          setTourRevisions(Array.isArray(revs) ? revs : []);
          if (hydrated.destinationId) {
            setSelectedDestId(hydrated.destinationId);
            setReturnTarget("destination");
            loadDestinationTours(hydrated.destinationId);
          } else {
            setReturnTarget("destinations");
          }
          setScreen("tour-editor");
        } else if (initialDestinationId && canReadDestinations) {
          const matched = destList.find(
            (d) =>
              d.id === initialDestinationId || d.slug === initialDestinationId,
          );
          if (matched) {
            setSelectedDestId(matched.id);
            setScreen("destination");
            await loadDestinationTours(matched.id);
          }
        } else if (!canReadDestinations && canReadTours) {
          await loadDestinationTours("");
          if (active) setScreen("tours-flat");
        }
      } catch (e) {
        if (active) setError(e.message || "Could not load tour catalogue.");
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [initialTourId, initialDestinationId, showDeleted]);

  // Live tour search on destination list screen (debounced)
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = setTimeout(async () => {
      setSearchQuery(trimmed);
      if (!canReadTours) {
        setSearchTours([]);
        return;
      }
      if (screen !== "destinations" && screen !== "tours-flat") return;
      if (!trimmed && screen === "destinations") {
        setSearchTours([]);
        setSearchToursLoading(false);
        return;
      }
      setSearchToursLoading(true);
      try {
        const items = await fetchAllPaginated(
          `/tours?q=${encodeURIComponent(trimmed)}&includeDeleted=${showDeleted}`,
        );
        setSearchTours(items);
      } catch {
        setSearchTours([]);
      } finally {
        setSearchToursLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput, canReadTours, screen, showDeleted]);

  function guardUnsaved(label, action) {
    if (!hasUnsavedWork) {
      action();
      return;
    }
    setUnsavedPrompt({
      label,
      onSaveAndContinue: isTourDirty
        ? () => saveTourDraft({ afterSave: action })
        : () => saveDestinationForm({ afterSave: action }),
      onContinue: () => {
        setUnsavedPrompt(null);
        resetDirtyBaselines();
        action();
      },
    });
  }

  async function openDestinationScreen(dest) {
    if (screen === "destinations" && typeof window !== "undefined") {
      scrollPositionsRef.current.destinations = window.scrollY;
    }
    setError("");
    setNotice("");
    setSelectedDestId(dest.id);
    setScreen("destination");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    await loadDestinationTours(dest.id);
  }

  async function openTourEditorById(tourId, originView = "destination") {
    if (screen === "destinations" && typeof window !== "undefined") {
      scrollPositionsRef.current.destinations = window.scrollY;
    } else if (screen === "destination" && typeof window !== "undefined") {
      scrollPositionsRef.current.destination = window.scrollY;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setTourErrors({});
    setConflictReloadNeeded(false);
    setTravellerRulesOpen(false);
    setSeoOpen(false);
    setRevisionsOpen(false);

    try {
      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${tourId}`),
        adminApi(`/tours/${tourId}/revisions`).catch(() => []),
      ]);
      const hydrated = hydrateTourForm(detail);
      setTourLiveDetail(detail);
      setTourForm(hydrated);
      setTourBaseline(hydrated);
      setTourSlugTouched(true);
      setTourRevisions(Array.isArray(revs) ? revs : []);
      if (hydrated.destinationId) {
        setSelectedDestId(hydrated.destinationId);
      }
      setReturnTarget(originView);
      setScreen("tour-editor");
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e.message || "Could not open tour.");
    } finally {
      setBusy(false);
    }
  }

  function startNewTourInDestination(dest = selectedDestination) {
    if (!canWriteTours) return;
    if (screen === "destination" && typeof window !== "undefined") {
      scrollPositionsRef.current.destination = window.scrollY;
    } else if (screen === "destinations" && typeof window !== "undefined") {
      scrollPositionsRef.current.destinations = window.scrollY;
    }
    const targetDest = dest || destinations[0] || null;
    const blank = makeBlankTour(targetDest, categories);
    setTourLiveDetail(null);
    setTourForm(blank);
    setTourBaseline(blank);
    setTourSlugTouched(false);
    setTourRevisions([]);
    setTourErrors({});
    setConflictReloadNeeded(false);
    setTravellerRulesOpen(false);
    setSeoOpen(false);
    setRevisionsOpen(false);
    setError("");
    setNotice("");
    if (targetDest) {
      setSelectedDestId(targetDest.id);
      setReturnTarget("destination");
    } else {
      setReturnTarget(canReadDestinations ? "destinations" : "tours-flat");
    }
    setScreen("tour-editor");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  async function duplicateTour(sourceTourOrId) {
    if (!canWriteTours) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const source =
        typeof sourceTourOrId === "string"
          ? hydrateTourForm(await adminApi(`/tours/${sourceTourOrId}`))
          : { ...sourceTourOrId };
      const copySuffix = Date.now().toString().slice(-4);
      const duplicated = {
        ...source,
        id: null,
        version: 1,
        title: `${source.title || "Tour"} (Copy)`,
        slug: `${(source.slug || slugifyLabel(source.title || "tour")).replace(/-copy(?:-\d+)?$/, "")}-copy-${copySuffix}`,
        status: "draft",
        hasUnpublishedChanges: false,
        deletedAt: null,
        updatedAt: null,
      };
      setTourLiveDetail(null);
      setTourForm(duplicated);
      setTourBaseline(makeBlankTour(selectedDestination, categories));
      setTourSlugTouched(false);
      setTourRevisions([]);
      setTourErrors({});
      setConflictReloadNeeded(false);
      setTravellerRulesOpen(false);
      setSeoOpen(false);
      setRevisionsOpen(false);
      if (duplicated.destinationId) {
        setSelectedDestId(duplicated.destinationId);
        setReturnTarget("destination");
      }
      setScreen("tour-editor");
      setNotice("Duplicated into a new draft. Adjust the tour name or days, then click Save draft.");
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e.message || "Could not duplicate tour.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadCoverPhotoDirect(file, target) {
    if (!file || !canWriteMedia) return;
    if (!file.type.startsWith("image/")) {
      setError("Please drop or choose an image file (JPG, PNG, or WebP).");
      return;
    }
    setCoverUploading(true);
    setError("");
    try {
      const processed = await convertImageToWebp(file);
      const fd = new FormData();
      fd.append("file", processed.file);
      fd.append("folder", target === "dest" ? "destinations" : "tours");
      fd.append("kind", "cover");
      const altBase = target === "dest" ? destForm.name : tourForm.title;
      fd.append("alt", (altBase || "").trim() || processed.file.name);
      fd.append("status", "published");
      const created = await adminApi("/media", { method: "POST", body: fd });
      if (created?.id) {
        if (target === "dest") {
          setDestForm((prev) => ({
            ...prev,
            coverImageId: created.id,
            coverImageUrl: created.url,
          }));
        } else {
          updateTourField({
            coverImageId: created.id,
            coverImageUrl: created.url,
          });
        }
        setNotice("Cover photo uploaded and attached.");
      }
    } catch (e) {
      setError(e.message || "Could not upload photo.");
    } finally {
      setCoverUploading(false);
      setCoverDragTarget("");
    }
  }

  function openDestinationForm(dest = null, returnTo = "destinations") {
    if (!canWriteDestinations) return;
    const hydrated = dest ? hydrateDestinationForm(dest) : { ...EMPTY_DESTINATION_FORM };
    setDestForm(hydrated);
    setDestBaseline(hydrated);
    setDestSlugTouched(Boolean(dest));
    setDestErrors({});
    setDestSeoOpen(false);
    setDestFormReturn(returnTo);
    setError("");
    setNotice("");
    setScreen("destination-form");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  function handleBackFromTourEditor() {
    guardUnsaved("leave this tour", async () => {
      if (!canReadDestinations) {
        setScreen("tours-flat");
        loadDestinationTours("");
        return;
      }
      if (returnTarget === "destination" && selectedDestId) {
        setScreen("destination");
        loadDestinationTours(selectedDestId);
        restoreScrollFor("destination");
      } else {
        setScreen("destinations");
        restoreScrollFor("destinations");
      }
    });
  }

  function handleBackToDestinations() {
    setError("");
    setNotice("");
    setScreen("destinations");
    restoreScrollFor("destinations");
  }

  function updateTourField(patch) {
    setTourForm((prev) => {
      const next = { ...prev, ...patch };
      if (
        "title" in patch &&
        !prev.id &&
        !tourSlugTouched
      ) {
        next.slug = slugifyLabel(patch.title);
      }
      return next;
    });
    const cleared = { ...tourErrors };
    for (const key of Object.keys(patch)) {
      delete cleared[key];
      if (key === "days" || key === "itinerary") delete cleared.itinerary;
      if (key === "days") delete cleared.nights;
      if (key === "maxTravellers") {
        delete cleared.minTravellers;
        delete cleared.adultsMin;
      }
    }
    setTourErrors(cleared);
  }

  function syncMissingItineraryDays() {
    const targetDays = Math.max(1, Math.min(60, Number(tourForm.days) || 1));
    const current = Array.isArray(tourForm.itinerary) ? [...tourForm.itinerary] : [];
    if (current.length >= targetDays) return;
    for (let i = current.length; i < targetDays; i += 1) {
      current.push({
        day: i + 1,
        title: i === 0 ? "Arrival" : i === targetDays - 1 ? "Departure" : `Day ${i + 1}`,
        description: "",
      });
    }
    updateTourField({ itinerary: current });
  }

  function moveItineraryDay(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= tourForm.itinerary.length) return;
    const next = [...tourForm.itinerary];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateTourField({
      itinerary: next.map((d, i) => ({ ...d, day: i + 1 })),
    });
  }

  function moveGalleryPhoto(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= tourForm.gallery.length) return;
    const next = [...tourForm.gallery];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateTourField({ gallery: next });
  }

  function buildTourPayload(asPublished = false) {
    const itinerary = (tourForm.itinerary || []).map((item, idx) => ({
      day: idx + 1,
      title: String(item.title || "").trim(),
      description: String(item.description || "").trim(),
    }));

    return {
      slug: tourForm.slug.trim(),
      title: tourForm.title.trim(),
      destinationId: tourForm.destinationId,
      classification: tourForm.classification,
      format: tourForm.format,
      categoryIds: tourForm.categoryIds,
      summary: tourForm.summary.trim(),
      description: tourForm.description.trim(),
      days: Number(tourForm.days),
      nights: Number(tourForm.nights),
      minTravellers: Number(tourForm.minTravellers),
      maxTravellers: Number(tourForm.maxTravellers),
      minDepartureTravellers: Number(tourForm.minDepartureTravellers),
      travellerRules: tourForm.travellerRules,
      itinerary,
      inclusions: (tourForm.inclusions || []).map((s) => s.trim()).filter(Boolean),
      exclusions: (tourForm.exclusions || []).map((s) => s.trim()).filter(Boolean),
      coverImageId: tourForm.coverImageId || null,
      gallery: (tourForm.gallery || []).map((g) => ({
        mediaId: g.mediaId,
        alt: g.alt || "",
        focalX: g.focalX ?? 0.5,
        focalY: g.focalY ?? 0.5,
      })),
      themeKey: tourForm.themeKey,
      seo: tourForm.seo,
      isSample: Boolean(tourForm.isSample),
      isFeatured: Boolean(tourForm.isFeatured),
      status: asPublished
        ? "published"
        : tourForm.status === "published"
          ? "published"
          : "draft",
    };
  }

  function applyValidationErrors(validationErrors) {
    setTourErrors(validationErrors);
    if (
      validationErrors.minTravellers ||
      validationErrors.maxTravellers ||
      validationErrors.minDepartureTravellers ||
      validationErrors.adultsMin
    ) {
      setTravellerRulesOpen(true);
    }
    if (typeof document !== "undefined") {
      window.requestAnimationFrame(() => {
        const firstErr = document.querySelector("[data-field-error='true']");
        if (firstErr && typeof firstErr.scrollIntoView === "function") {
          firstErr.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }
  }

  async function reloadTourFromServer(id = tourForm.id) {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${id}`),
        adminApi(`/tours/${id}/revisions`).catch(() => []),
      ]);
      const hydrated = hydrateTourForm(detail);
      setTourLiveDetail(detail);
      setTourForm(hydrated);
      setTourBaseline(hydrated);
      setTourRevisions(Array.isArray(revs) ? revs : []);
      setConflictReloadNeeded(false);
      setTourErrors({});
      setNotice("Reloaded the latest saved tour.");
    } catch (e) {
      setError(e.message || "Could not reload tour.");
    } finally {
      setBusy(false);
    }
  }

  async function saveTourDraft({ afterSave = null } = {}) {
    if (!canWriteTours) return false;
    const validation = validateTourForm(tourForm, { forPublish: false });
    if (Object.keys(validation).length > 0) {
      applyValidationErrors(validation);
      setError("Please fix the highlighted fields before saving.");
      setUnsavedPrompt(null);
      return false;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = buildTourPayload(false);
      let savedId = tourForm.id;
      if (!savedId) {
        const created = await adminApi("/tours", {
          method: "POST",
          body: { ...payload, status: "draft" },
        });
        savedId = created.id;
      } else {
        const isLive = tourForm.status === "published";
        await adminApi(`/tours/${savedId}`, {
          method: "PATCH",
          body: {
            version: tourForm.version,
            ...payload,
            saveAsDraft: isLive,
            revisionSummary: isLive ? "Saved draft edits" : "Updated draft",
          },
        });
      }

      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${savedId}`),
        adminApi(`/tours/${savedId}/revisions`).catch(() => []),
      ]);
      const hydrated = hydrateTourForm(detail);
      setTourLiveDetail(detail);
      setTourForm(hydrated);
      setTourBaseline(hydrated);
      setTourSlugTouched(true);
      setTourRevisions(Array.isArray(revs) ? revs : []);
      setConflictReloadNeeded(false);
      setTourErrors({});

      // Keep destination counts and active list fresh
      await refreshLookups();
      if (hydrated.destinationId) {
        setSelectedDestId(hydrated.destinationId);
        loadDestinationTours(hydrated.destinationId);
      }

      setNotice(
        hydrated.status === "published"
          ? "Draft saved. Live website visitors still see the published tour until you publish."
          : "Draft saved.",
      );

      if (typeof afterSave === "function") {
        setUnsavedPrompt(null);
        afterSave();
      }
      return true;
    } catch (e) {
      setUnsavedPrompt(null);
      if (e.status === 409) {
        setConflictReloadNeeded(true);
        setError(
          "Another staff member updated this tour while you were editing. Your unsaved edits are still intact — reload the latest version to compare before saving.",
        );
      } else {
        if (e.fields) applyValidationErrors(mapServerFieldErrors(e.fields));
        setError(e.message || "Could not save draft.");
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  function handleOpenReviewModal() {
    if (!canPublishTours) return;
    const validation = validateTourForm(tourForm, { forPublish: true });
    if (Object.keys(validation).length > 0) {
      applyValidationErrors(validation);
      setError("Please complete the highlighted fields before publishing.");
      return;
    }
    setError("");
    setReviewOpen(true);
  }

  async function publishTourLive() {
    if (!canPublishTours) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let targetId = tourForm.id;
      if (!targetId) {
        const created = await adminApi("/tours", {
          method: "POST",
          body: { ...buildTourPayload(true), status: "published" },
        });
        targetId = created.id;
      } else {
        const payload = buildTourPayload(tourForm.status === "published");
        const patched = await adminApi(`/tours/${targetId}`, {
          method: "PATCH",
          body: {
            version: tourForm.version,
            ...payload,
            saveAsDraft: tourForm.status === "published",
            revisionSummary: "Prepared for live publication",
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

      const [detail, revs] = await Promise.all([
        adminApi(`/tours/${targetId}`),
        adminApi(`/tours/${targetId}/revisions`).catch(() => []),
      ]);
      const hydrated = hydrateTourForm(detail);
      setTourLiveDetail(detail);
      setTourForm(hydrated);
      setTourBaseline(hydrated);
      setTourSlugTouched(true);
      setTourRevisions(Array.isArray(revs) ? revs : []);
      setConflictReloadNeeded(false);

      await refreshLookups();
      if (hydrated.destinationId) {
        setSelectedDestId(hydrated.destinationId);
        loadDestinationTours(hydrated.destinationId);
      }

      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Published live and refreshed the website catalogue.");
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Published · refresh pending",
        });
        setNotice("Published · refresh pending");
      }
    } catch (e) {
      setReviewOpen(false);
      if (e.status === 409) {
        setConflictReloadNeeded(true);
        setError(
          "Another staff member updated this tour before it could be published. Reload the latest version while keeping a note of your changes.",
        );
      } else {
        if (e.fields) applyValidationErrors(mapServerFieldErrors(e.fields));
        setError(e.message || "Could not publish tour.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveTour() {
    if (!tourForm.id || !canPublishTours) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${tourForm.id}/archive`, { method: "POST" });
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await reloadTourFromServer(tourForm.id);
      await refreshLookups();
      if (selectedDestId) loadDestinationTours(selectedDestId);
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice("Tour archived and removed from public pages.");
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Archived · refresh pending",
        });
      }
    } catch (e) {
      setError(e.message || "Could not archive tour.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTour() {
    if (!tourForm.id || !canWriteTours) return;
    if (!window.confirm(`Move "${tourForm.title}" to deleted tours?`)) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${tourForm.id}`, { method: "DELETE" });
      const revalOpts = { scope: "catalogue" };
      await triggerFrontendRevalidate(revalOpts);
      await refreshLookups();
      if (selectedDestId) {
        await loadDestinationTours(selectedDestId);
        setScreen("destination");
      } else {
        setScreen("destinations");
      }
      setNotice("Tour moved to deleted.");
    } catch (e) {
      setError(e.message || "Could not delete tour.");
    } finally {
      setBusy(false);
    }
  }

  function openPermanentDelete(kind, id, label) {
    if (!id) return;
    setError("");
    setPermanentDeleteModal({
      kind,
      id,
      label: label || (kind === "tour" ? "Untitled tour" : "Untitled destination"),
      step: 1,
      confirmInput: "",
    });
  }

  async function confirmPermanentDelete() {
    if (!permanentDeleteModal) return;
    const { kind, id, label, confirmInput } = permanentDeleteModal;
    if (confirmInput.trim() !== label.trim()) return;

    setBusy(true);
    setError("");
    try {
      const endpoint =
        kind === "tour" ? `/tours/${id}/permanent` : `/destinations/${id}/permanent`;
      await adminApi(endpoint, { method: "DELETE" });
      await triggerFrontendRevalidate({ scope: "catalogue" });
      await refreshLookups();
      setPermanentDeleteModal(null);

      if (kind === "tour") {
        if (screen === "tour-editor") {
          setTourForm(makeBlankTour());
          setTourBaseline(makeBlankTour());
          if (selectedDestId) {
            await loadDestinationTours(selectedDestId);
            setScreen("destination");
          } else {
            setScreen("destinations");
          }
        } else if (selectedDestId) {
          await loadDestinationTours(selectedDestId);
        }
        setNotice("Tour permanently deleted from database.");
      } else {
        setDestForm(EMPTY_DESTINATION_FORM);
        setDestBaseline(EMPTY_DESTINATION_FORM);
        setSelectedDestId("");
        setScreen("destinations");
        setNotice("Destination permanently deleted from database.");
      }
    } catch (e) {
      setError(e.message || `Could not permanently delete ${kind}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreDeletedTour(id) {
    if (!canRestoreTours) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${id}/restore`, { method: "POST" });
      await refreshLookups();
      if (screen === "tour-editor") {
        await reloadTourFromServer(id);
      } else if (selectedDestId) {
        await loadDestinationTours(selectedDestId);
      }
      setNotice("Tour restored as a draft.");
    } catch (e) {
      setError(e.message || "Could not restore tour.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreRevision(revisionId) {
    if (!tourForm.id || !canWriteTours) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/tours/${tourForm.id}/revisions/restore`, {
        method: "POST",
        body: { revisionId, version: tourForm.version },
      });
      await reloadTourFromServer(tourForm.id);
      setNotice("Selected version restored into your draft.");
    } catch (e) {
      setError(
        e.status === 409
          ? "Tour changed in another session. Reload the latest version first."
          : e.message || "Could not restore version.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveDestinationForm({ statusOverride = null, afterSave = null } = {}) {
    if (!canWriteDestinations) return false;
    const errs = validateDestinationForm(destForm);
    if (Object.keys(errs).length > 0) {
      setDestErrors(errs);
      setError("Please fix the highlighted fields.");
      setUnsavedPrompt(null);
      return false;
    }

    const nextStatus = statusOverride || destForm.status || "draft";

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
        status: nextStatus,
      };
      let saved;
      if (!destForm.id) {
        saved = await adminApi("/destinations", { method: "POST", body: payload });
      } else {
        saved = await adminApi(`/destinations/${destForm.id}`, {
          method: "PATCH",
          body: { version: destForm.version, ...payload },
        });
      }
      const hydrated = hydrateDestinationForm(saved);
      setDestForm(hydrated);
      setDestBaseline(hydrated);
      setDestSlugTouched(true);
      setDestErrors({});

      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await refreshLookups();
      setSelectedDestId(saved.id);

      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice(
          nextStatus === "published"
            ? "Destination published live."
            : nextStatus === "draft"
              ? "Destination saved as draft."
              : destForm.id
                ? "Destination updated."
                : "Destination added.",
        );
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Saved · refresh pending",
        });
      }

      if (typeof afterSave === "function") {
        setUnsavedPrompt(null);
        afterSave();
      } else if (destFormReturn === "destination") {
        setScreen("destination");
        await loadDestinationTours(saved.id);
      } else if (!destForm.id) {
        // After adding a new destination, open it straight away so agent can add its first tour!
        setScreen("destination");
        await loadDestinationTours(saved.id);
      }
      return true;
    } catch (e) {
      setUnsavedPrompt(null);
      if (e.fields) setDestErrors(mapServerFieldErrors(e.fields));
      setError(
        e.status === 409
          ? "Someone else updated this destination while you were editing."
          : e.message || "Could not save destination.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function publishDestinationQuick(dest) {
    if (!dest?.id || !canWriteDestinations) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/destinations/${dest.id}`, {
        method: "PATCH",
        body: { version: dest.version, status: "published" },
      });
      const revalOpts = { scope: "catalogue" };
      const reval = await triggerFrontendRevalidate(revalOpts);
      await refreshLookups();
      if (reval.ok) {
        setPendingRevalidate(null);
        setNotice(`${dest.name} is now published live.`);
      } else {
        setPendingRevalidate({
          options: revalOpts,
          error: reval.error,
          label: "Published · refresh pending",
        });
      }
    } catch (e) {
      setError(
        e.status === 409
          ? "Someone else updated this destination. Refresh and try again."
          : e.message || "Could not publish destination.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDestination() {
    if (!destForm.id || !canWriteDestinations) return;
    if (!window.confirm(`Delete "${destForm.name}"?`)) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/destinations/${destForm.id}`, { method: "DELETE" });
      await triggerFrontendRevalidate({ scope: "catalogue" });
      await refreshLookups();
      setDestForm(EMPTY_DESTINATION_FORM);
      setDestBaseline(EMPTY_DESTINATION_FORM);
      setSelectedDestId("");
      setScreen("destinations");
      setNotice("Destination moved to deleted.");
    } catch (e) {
      setError(e.message || "Could not delete destination.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreDestination() {
    if (!destForm.id || !canWriteDestinations) return;
    setBusy(true);
    setError("");
    try {
      const restored = await adminApi(`/destinations/${destForm.id}/restore`, {
        method: "POST",
        body: { version: destForm.version },
      });
      await refreshLookups();
      const hydrated = hydrateDestinationForm(restored);
      setDestForm(hydrated);
      setDestBaseline(hydrated);
      setNotice("Destination restored as a draft.");
    } catch (e) {
      setError(e.message || "Could not restore destination.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(event) {
    event.preventDefault();
    if (!canWriteDestinations) return;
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
        setCatForm({ ...EMPTY_CATEGORY_FORM, ...created, seo: { ...EMPTY_SEO, ...(created.seo || {}) } });
        setNotice("Travel style added.");
      } else {
        const updated = await adminApi(`/destinations/categories/${catForm.id}`, {
          method: "PATCH",
          body: { version: catForm.version, ...payload },
        });
        setCatForm({ ...EMPTY_CATEGORY_FORM, ...updated, seo: { ...EMPTY_SEO, ...(updated.seo || {}) } });
        setNotice("Travel style updated.");
      }
      await triggerFrontendRevalidate({ scope: "catalogue" });
      await refreshLookups();
    } catch (e) {
      setError(e.message || "Could not save travel style.");
    } finally {
      setBusy(false);
    }
  }

  // Filtered destination list for search
  const filteredDestinations = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return destinations;
    return destinations.filter(
      (d) =>
        (d.name || "").toLowerCase().includes(q) ||
        (d.country || "").toLowerCase().includes(q) ||
        (d.region || "").toLowerCase().includes(q) ||
        (d.slug || "").toLowerCase().includes(q),
    );
  }, [destinations, searchInput]);

  const activeDestMap = useMemo(
    () => new Map(destinations.map((d) => [d.id, d])),
    [destinations],
  );

  const destSlug =
    activeDestMap.get(tourForm.destinationId)?.slug || "sikkim";
  const catSlug =
    categories.find((c) => tourForm.categoryIds.includes(c.id))?.slug || "honeymoon";
  const previewHref = tourForm.slug
    ? `/api/admin/preview?path=${encodeURIComponent(`/tours/${catSlug}/${destSlug}/${tourForm.slug}`)}`
    : "/api/admin/preview?path=/";

  const liveDestCount = (d) =>
    typeof d.tourCount === "number" ? d.tourCount : 0;

  if (!canReadDestinations && !canReadTours) {
    return (
      <div className={styles.catWorkspace}>
        <div className={styles.card}>
          <h2>Tour catalogue unavailable</h2>
          <p className={styles.panelSub}>
            Your staff role does not include access to destinations or tour packages.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.catWorkspace}>
      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className={styles.alertSuccess} role="status">
          {notice}
        </div>
      )}

      <RevalidatePendingBanner
        pending={pendingRevalidate}
        onResolved={() => {
          setPendingRevalidate(null);
          setNotice("Website catalogue refreshed.");
        }}
      />

      {/* ============================================================
          SCREEN 1: DESTINATION LIST + CROSS-CATALOGUE SEARCH
      ============================================================ */}
      {screen === "destinations" && (
        <>
          <div className={styles.panelHeader}>
            <div>
              <h1>Tour catalogue</h1>
              <p className={styles.panelSub}>
                Open a destination to view and edit its tours, or search for a tour or place.
              </p>
            </div>
            {canWriteDestinations && (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => openDestinationForm(null, "destinations")}
              >
                Add destination
              </button>
            )}
          </div>

          <div className={styles.catSearchRow}>
            <div className={styles.catSearchBox}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#526657"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                className={styles.catSearchInput}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search destinations or tour names (e.g. Sikkim, Mountain Escape)..."
                aria-label="Search destinations and tours"
              />
              {searchInput && (
                <button
                  type="button"
                  className={styles.catSearchClear}
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput("");
                    setSearchQuery("");
                    setSearchTours([]);
                  }}
                >
                  ×
                </button>
              )}
            </div>

            {canReadDestinations && (
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => {
                  setError("");
                  setNotice("");
                  setScreen("categories");
                }}
              >
                Travel styles ({categories.length})
              </button>
            )}

            {(canWriteDestinations || canRestoreTours) && (
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={showDeleted}
                  onChange={(e) => setShowDeleted(e.target.checked)}
                />
                Show deleted
              </label>
            )}
          </div>

          {loading ? (
            <div className={styles.card}>Loading destinations…</div>
          ) : (
            <>
              {/* Matching Tours when searching */}
              {searchQuery && canReadTours && (
                <section aria-label="Matching tours">
                  <h2 className={styles.catListSectionTitle}>
                    Matching tours ({searchToursLoading ? "…" : searchTours.length})
                  </h2>
                  {searchToursLoading ? (
                    <div className={styles.card}>Searching tours…</div>
                  ) : searchTours.length === 0 ? (
                    <div className={styles.secondaryCard}>
                      No tours matched &ldquo;{searchQuery}&rdquo;.
                    </div>
                  ) : (
                    <div className={styles.catDividerList}>
                      {searchTours.map((tour) => {
                        const dest = activeDestMap.get(tour.destinationId);
                        const displayTitle = tour.draft?.title || tour.title;
                        const displayDays = tour.draft?.days ?? tour.days;
                        const displayNights = tour.draft?.nights ?? tour.nights;
                        const thumbId =
                          tour.draft?.coverImageId ||
                          tour.coverImageId ||
                          dest?.coverImageId ||
                          null;
                        const thumbUrl = tour.coverImage?.url || dest?.coverImage?.url || "";
                        return (
                          <button
                            key={tour.id}
                            type="button"
                            className={styles.catListRow}
                            onClick={() => openTourEditorById(tour.id, "destinations")}
                          >
                            <div className={styles.catRowLead}>
                              <CatalogueThumbnail
                                imageId={thumbId}
                                directUrl={thumbUrl}
                                title={displayTitle}
                                canReadMedia={canReadMedia}
                              />
                              <div className={styles.catRowBody}>
                                <div className={styles.catRowTitleLine}>
                                  <span className={styles.catRowTitle}>{displayTitle}</span>
                                  <span
                                    className={
                                      tour.status === "published"
                                        ? styles.badgeLive
                                        : styles.badgeDraft
                                    }
                                  >
                                    {tour.status === "published"
                                      ? tour.hasUnpublishedChanges
                                        ? "Live · Draft waiting"
                                        : "Published"
                                      : tour.status === "archived"
                                        ? "Archived"
                                        : "Draft"}
                                  </span>
                                </div>
                                <span className={styles.catRowMeta}>
                                  {dest?.name || "Destination"} · {displayDays}{" "}
                                  {displayDays === 1 ? "day" : "days"},{" "}
                                  {displayNights}{" "}
                                  {displayNights === 1 ? "night" : "nights"}
                                </span>
                              </div>
                            </div>
                            <div className={styles.catRowEnd}>
                              <span className={styles.catRowChevron}>
                                {canWriteTours ? "Open tour →" : "View →"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Destinations List */}
              <section aria-label="Destinations">
                {searchQuery && (
                  <h2 className={styles.catListSectionTitle}>
                    Destinations ({filteredDestinations.length})
                  </h2>
                )}
                {filteredDestinations.length === 0 ? (
                  <div className={styles.catEmptyCard}>
                    <h2>
                      {searchQuery
                        ? `No destinations match "${searchQuery}"`
                        : "No destinations yet"}
                    </h2>
                    <p className={styles.panelSub}>
                      {searchQuery
                        ? "Try another place name or clear the search box."
                        : "Add your first destination to begin organizing tour packages."}
                    </p>
                    {!searchQuery && canWriteDestinations && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => openDestinationForm(null, "destinations")}
                      >
                        Add destination
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={styles.catDividerList}>
                    {filteredDestinations.map((dest) => {
                      const count = liveDestCount(dest);
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          className={styles.catListRow}
                          onClick={() => openDestinationScreen(dest)}
                        >
                          <div className={styles.catRowLead}>
                            <CatalogueThumbnail
                              imageId={dest.coverImageId}
                              directUrl={dest.coverImage?.url || ""}
                              title={dest.name}
                              canReadMedia={canReadMedia}
                            />
                            <div className={styles.catRowBody}>
                              <div className={styles.catRowTitleLine}>
                                <span className={styles.catRowTitle}>{dest.name}</span>
                                {dest.deletedAt ? (
                                  <span className={styles.badgeWarn}>Deleted</span>
                                ) : dest.status !== "published" ? (
                                  <span className={styles.badgeDraft}>
                                    {dest.status === "archived" ? "Archived" : "Draft"}
                                  </span>
                                ) : null}
                              </div>
                              <span className={styles.catRowMeta}>
                                {[
                                  dest.country,
                                  dest.classification === "domestic"
                                    ? "Domestic"
                                    : "International",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </div>
                          </div>
                          <div className={styles.catRowEnd}>
                            {canReadTours && (
                              <span className={styles.catTourCount}>
                                {count} {count === 1 ? "tour" : "tours"}
                              </span>
                            )}
                            <span className={styles.catRowChevron}>Open →</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {/* ============================================================
          FALLBACK FLAT TOURS VIEW (for roles without destinations:read)
      ============================================================ */}
      {screen === "tours-flat" && (
        <>
          <div className={styles.panelHeader}>
            <div>
              <h1>Tour catalogue</h1>
              <p className={styles.panelSub}>
                Browse and edit tour packages.
              </p>
            </div>
            {canWriteTours && (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => startNewTourInDestination(null)}
              >
                Add tour
              </button>
            )}
          </div>
          <div className={styles.catSearchRow}>
            <div className={styles.catSearchBox}>
              <input
                type="search"
                className={styles.catSearchInput}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search tour names..."
                aria-label="Search tours"
              />
            </div>
          </div>
          {searchToursLoading || destToursLoading ? (
            <div className={styles.card}>Loading tours…</div>
          ) : (
            <div className={styles.catDividerList}>
              {(searchInput.trim() ? searchTours : destTours).map((tour) => {
                const displayTitle = tour.draft?.title || tour.title;
                return (
                  <button
                    key={tour.id}
                    type="button"
                    className={styles.catListRow}
                    onClick={() => openTourEditorById(tour.id, "tours-flat")}
                  >
                    <div className={styles.catRowLead}>
                      <CatalogueThumbnail
                        imageId={tour.draft?.coverImageId || tour.coverImageId}
                        directUrl={tour.coverImage?.url || ""}
                        title={displayTitle}
                        canReadMedia={canReadMedia}
                      />
                      <div className={styles.catRowBody}>
                        <span className={styles.catRowTitle}>{displayTitle}</span>
                        <span className={styles.catRowMeta}>
                          {tour.days} days · {tour.nights} nights · {tour.status}
                        </span>
                      </div>
                    </div>
                    <span className={styles.catRowChevron}>Open →</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ============================================================
          SCREEN 2: DESTINATION DETAIL & ITS TOURS
      ============================================================ */}
      {screen === "destination" && selectedDestination && (
        <>
          <button
            type="button"
            className={styles.catBackBtn}
            onClick={handleBackToDestinations}
          >
            ← All destinations
          </button>

          <div className={styles.catDestBanner}>
            <div className={styles.catDestIdentity}>
              <CatalogueThumbnail
                imageId={selectedDestination.coverImageId}
                directUrl={selectedDestination.coverImage?.url || ""}
                title={selectedDestination.name}
                canReadMedia={canReadMedia}
                size="md"
              />
              <div className={styles.catDestTitleWrap}>
                <div className={styles.catDestTitleRow}>
                  <h1>{selectedDestination.name}</h1>
                  {selectedDestination.status !== "published" && (
                    <span className={styles.badgeDraft}>
                      {selectedDestination.status}
                    </span>
                  )}
                  {canWriteDestinations && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() =>
                        openDestinationForm(selectedDestination, "destination")
                      }
                    >
                      Edit destination
                    </button>
                  )}
                  {canWriteDestinations &&
                    !selectedDestination.deletedAt &&
                    selectedDestination.status !== "published" && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={busy}
                        onClick={() => publishDestinationQuick(selectedDestination)}
                      >
                        {busy ? "Publishing..." : "Publish destination"}
                      </button>
                    )}
                </div>
                <div className={styles.catRowMeta}>
                  {[
                    selectedDestination.country,
                    selectedDestination.region,
                    selectedDestination.classification === "domestic"
                      ? "Domestic"
                      : "International",
                    canReadTours
                      ? `${destTours.length} ${destTours.length === 1 ? "tour" : "tours"}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {selectedDestination.summary && (
                  <p className={styles.panelSub} style={{ marginTop: 2 }}>
                    {selectedDestination.summary}
                  </p>
                )}
              </div>
            </div>

            {canWriteTours && destTours.length > 0 && (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => startNewTourInDestination(selectedDestination)}
              >
                Add tour to {selectedDestination.name}
              </button>
            )}
          </div>

          {!canReadTours ? (
            <div className={styles.secondaryCard}>
              <strong style={{ color: "var(--pine)" }}>
                Destination information
              </strong>
              <p className={styles.panelSub} style={{ marginTop: 6 }}>
                {selectedDestination.description}
              </p>
              <p className={styles.panelSub} style={{ marginTop: 10 }}>
                Tour packages for this destination are hidden because your role does not include tour access.
              </p>
            </div>
          ) : destToursLoading ? (
            <div className={styles.card}>Loading {selectedDestination.name} tours…</div>
          ) : destTours.length === 0 ? (
            <div className={styles.catEmptyCard}>
              <h2>No tours in {selectedDestination.name} yet</h2>
              <p className={styles.panelSub}>
                Create a trip package here and {selectedDestination.name} will be preselected for you.
              </p>
              {canWriteTours && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => startNewTourInDestination(selectedDestination)}
                >
                  Add the first tour
                </button>
              )}
            </div>
          ) : (
            <div className={styles.catDividerList}>
              {destTours.map((tour) => {
                const displayTitle = tour.draft?.title || tour.title;
                const displayDays = tour.draft?.days ?? tour.days;
                const displayNights = tour.draft?.nights ?? tour.nights;
                const displayFormat = tour.draft?.format || tour.format;
                const thumbId =
                  tour.draft?.coverImageId ||
                  tour.coverImageId ||
                  selectedDestination.coverImageId ||
                  null;
                const thumbUrl =
                  tour.coverImage?.url ||
                  selectedDestination.coverImage?.url ||
                  "";

                if (tour.deletedAt) {
                  return (
                    <div
                      key={tour.id}
                      className={`${styles.catListRow} ${styles.catListRowStatic}`}
                    >
                      <div className={styles.catRowLead}>
                        <CatalogueThumbnail
                          imageId={thumbId}
                          directUrl={thumbUrl}
                          title={displayTitle}
                          canReadMedia={canReadMedia}
                        />
                        <div className={styles.catRowBody}>
                          <div className={styles.catRowTitleLine}>
                            <span className={styles.catRowTitle}>{displayTitle}</span>
                            <span className={styles.badgeWarn}>Deleted</span>
                          </div>
                          <span className={styles.catRowMeta}>
                            {displayDays} days · {displayNights} nights
                          </span>
                        </div>
                      </div>
                      <div className={styles.btnRow}>
                        {canRestoreTours && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={busy}
                            onClick={() => handleRestoreDeletedTour(tour.id)}
                          >
                            Restore tour
                          </button>
                        )}
                        {canWriteTours && (
                          <button
                            type="button"
                            className={styles.btnDanger}
                            disabled={busy}
                            onClick={() =>
                              openPermanentDelete("tour", tour.id, displayTitle)
                            }
                          >
                            Delete permanently
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={tour.id}
                    className={`${styles.catListRow} ${styles.catListRowStatic}`}
                  >
                    <button
                      type="button"
                      className={styles.catRowLead}
                      style={{
                        border: 0,
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        color: "inherit",
                      }}
                      onClick={() => openTourEditorById(tour.id, "destination")}
                    >
                      <CatalogueThumbnail
                        imageId={thumbId}
                        directUrl={thumbUrl}
                        title={displayTitle}
                        canReadMedia={canReadMedia}
                      />
                      <div className={styles.catRowBody}>
                        <div className={styles.catRowTitleLine}>
                          <span className={styles.catRowTitle}>{displayTitle}</span>
                          <span
                            className={
                              tour.status === "published"
                                ? styles.badgeLive
                                : styles.badgeDraft
                            }
                          >
                            {tour.status === "published"
                              ? "Published"
                              : tour.status === "archived"
                                ? "Archived"
                                : "Draft"}
                          </span>
                          {tour.hasUnpublishedChanges && (
                            <span className={styles.badge}>Unpublished edits</span>
                          )}
                        </div>
                        <span className={styles.catRowMeta}>
                          {displayDays} {displayDays === 1 ? "day" : "days"} ·{" "}
                          {displayNights} {displayNights === 1 ? "night" : "nights"} ·{" "}
                          {displayFormat === "shared"
                            ? "Shared group"
                            : "Private & flexible"}
                        </span>
                      </div>
                    </button>
                    <div className={styles.catRowEnd}>
                      {canWriteTours && (
                        <button
                          type="button"
                          className={styles.btnGhost}
                          disabled={busy}
                          onClick={() => duplicateTour(tour.id)}
                          title="Create a new draft copy of this tour"
                        >
                          Duplicate
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => openTourEditorById(tour.id, "destination")}
                      >
                        {canWriteTours ? "Edit →" : "View →"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ============================================================
          SCREEN 3: SIMPLIFIED TRAVEL-AGENT TOUR EDITOR
      ============================================================ */}
      {screen === "tour-editor" && (
        <>
          <div className={styles.stickyEditorBar}>
            <div className={styles.stickyTitleBlock}>
              <button
                type="button"
                className={styles.catBackBtn}
                onClick={handleBackFromTourEditor}
              >
                ←{" "}
                {returnTarget === "destination" && selectedDestination
                  ? selectedDestination.name
                  : returnTarget === "destinations" && searchQuery
                    ? `Search results (${searchQuery})`
                    : "All destinations"}
              </button>
              <div className={styles.stickyTitleRow}>
                <h2>{tourForm.title?.trim() || "New tour"}</h2>
                <span
                  className={
                    tourForm.status === "published"
                      ? styles.badgeLive
                      : styles.badgeDraft
                  }
                >
                  {tourForm.status === "published"
                    ? "Published"
                    : tourForm.status === "archived"
                      ? "Archived"
                      : "Draft"}
                </span>
                {tourForm.hasUnpublishedChanges && (
                  <span className={styles.badge}>Unpublished edits</span>
                )}
                {isTourDirty ? (
                  <span className={styles.badgeDraft}>Unsaved changes</span>
                ) : tourForm.id ? (
                  <span className={styles.badge}>
                    {tourForm.status === "published" && !tourForm.hasUnpublishedChanges
                      ? "Up to date"
                      : "Draft saved"}
                  </span>
                ) : null}
              </div>
              <div className={styles.stickyMetaLine}>
                {tourForm.updatedAt && (
                  <span>Last saved {formatEpochShort(tourForm.updatedAt)}</span>
                )}
                {canWriteTours && !canPublishTours && (
                  <span>
                    Draft access only — an authorized publisher puts tours live.
                  </span>
                )}
              </div>
            </div>

            <div className={styles.btnRow}>
              {tourForm.id && canWriteTours && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={() =>
                    openPermanentDelete("tour", tourForm.id, tourForm.title)
                  }
                >
                  Delete
                </button>
              )}
              {tourForm.id && canWriteTours && !tourForm.deletedAt && (
                <button
                  type="button"
                  className={styles.btnGhost}
                  disabled={busy}
                  onClick={() => duplicateTour(tourForm)}
                >
                  Duplicate
                </button>
              )}
              {tourForm.id && (
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.btnGhost}
                  title={
                    isTourDirty
                      ? "Preview opens the last saved draft. Save draft first to include new edits."
                      : "Open draft preview in a new tab"
                  }
                >
                  Preview draft ↗
                </a>
              )}
              {tourForm.deletedAt ? (
                canRestoreTours && (
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={busy}
                    onClick={() => handleRestoreDeletedTour(tourForm.id)}
                  >
                    Restore tour
                  </button>
                )
              ) : canWriteTours ? (
                <>
                  <button
                    type="button"
                    className={canPublishTours ? styles.btnSecondary : styles.btnPrimary}
                    disabled={busy || conflictReloadNeeded}
                    onClick={() => saveTourDraft()}
                  >
                    {busy ? "Saving..." : "Save draft"}
                  </button>
                  {canPublishTours && (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy || conflictReloadNeeded}
                      onClick={handleOpenReviewModal}
                    >
                      Review &amp; publish
                    </button>
                  )}
                </>
              ) : (
                <span className={styles.badge}>Read-only view</span>
              )}
            </div>
          </div>

          {conflictReloadNeeded && (
            <div className={styles.alertError} role="alert">
              <div className={styles.panelHeader}>
                <span>
                  This tour was updated in another session. Your unsaved text is still on screen — reload the latest version before saving.
                </span>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => reloadTourFromServer()}
                >
                  Reload latest version
                </button>
              </div>
            </div>
          )}

          {tourForm.status === "published" && (
            <div className={styles.alertWarn}>
              This tour is live on the website. Clicking <strong>Save draft</strong> keeps your updates private until you publish via <strong>Review &amp; publish</strong>.
            </div>
          )}

          {/* GROUP 1: TRIP DETAILS */}
          <section className={styles.catGroupCard} aria-labelledby="trip-details-heading">
            <div className={styles.catGroupHeader}>
              <h2 id="trip-details-heading">Trip details</h2>
              <span className={styles.catGroupSub}>
                Basic information shown on the tour listing and package page.
              </span>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Tour name
                  <input
                    className={`${styles.input} ${tourErrors.title ? styles.catInputError : ""}`}
                    value={tourForm.title}
                    disabled={!canWriteTours}
                    aria-invalid={Boolean(tourErrors.title)}
                    onChange={(e) => updateTourField({ title: e.target.value })}
                    placeholder="e.g. Sikkim Mountain Escape"
                  />
                  {tourErrors.title && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.title}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  Destination
                  <select
                    className={`${styles.select} ${tourErrors.destinationId ? styles.catInputError : ""}`}
                    value={tourForm.destinationId}
                    disabled={!canWriteTours || (!canReadDestinations && destinations.length === 0)}
                    aria-invalid={Boolean(tourErrors.destinationId)}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const dest = activeDestMap.get(nextId);
                      updateTourField({
                        destinationId: nextId,
                        ...(dest?.classification
                          ? { classification: dest.classification }
                          : {}),
                      });
                    }}
                  >
                    <option value="">Select destination…</option>
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  {tourErrors.destinationId && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.destinationId}
                    </span>
                  )}
                </label>
              </div>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Number of days
                  <input
                    className={`${styles.input} ${tourErrors.days ? styles.catInputError : ""}`}
                    type="number"
                    min={1}
                    max={60}
                    disabled={!canWriteTours}
                    aria-invalid={Boolean(tourErrors.days)}
                    value={tourForm.days}
                    onChange={(e) => updateTourField({ days: Number(e.target.value) })}
                  />
                  {tourErrors.days && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.days}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  Number of nights
                  <input
                    className={`${styles.input} ${tourErrors.nights ? styles.catInputError : ""}`}
                    type="number"
                    min={0}
                    max={60}
                    disabled={!canWriteTours}
                    aria-invalid={Boolean(tourErrors.nights)}
                    value={tourForm.nights}
                    onChange={(e) => updateTourField({ nights: Number(e.target.value) })}
                  />
                  {tourErrors.nights && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.nights}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  Travel format
                  <select
                    className={styles.select}
                    value={tourForm.format}
                    disabled={!canWriteTours}
                    onChange={(e) => updateTourField({ format: e.target.value })}
                  >
                    <option value="private">Private &amp; flexible</option>
                    <option value="shared">Shared group</option>
                  </select>
                </label>
              </div>

              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Web address (URL slug)
                  <input
                    className={`${styles.input} ${tourErrors.slug ? styles.catInputError : ""}`}
                    value={tourForm.slug}
                    disabled={!canWriteTours}
                    aria-invalid={Boolean(tourErrors.slug)}
                    onChange={(e) => {
                      setTourSlugTouched(true);
                      updateTourField({ slug: e.target.value.toLowerCase() });
                    }}
                    placeholder="sikkim-mountain-escape-5-days"
                  />
                  <span className={styles.catSlugPreview}>
                    /tours/{catSlug}/{destSlug}/{tourForm.slug || "tour-name"}
                  </span>
                  {tourErrors.slug && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.slug}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  Region type
                  <select
                    className={styles.select}
                    value={tourForm.classification}
                    disabled={!canWriteTours}
                    onChange={(e) => updateTourField({ classification: e.target.value })}
                  >
                    <option value="domestic">Domestic (India)</option>
                    <option value="international">International</option>
                  </select>
                </label>
              </div>

              <div>
                <span className={styles.fieldLabel} style={{ marginBottom: 6 }}>
                  Trip categories
                </span>
                <div className={styles.catPillRow}>
                  {categories.map((cat) => {
                    const checked = tourForm.categoryIds.includes(cat.id);
                    return (
                      <label
                        key={cat.id}
                        className={
                          checked
                            ? `${styles.catStylePill} ${styles.catStylePillActive}`
                            : styles.catStylePill
                        }
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canWriteTours}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...tourForm.categoryIds, cat.id]
                              : tourForm.categoryIds.filter((x) => x !== cat.id);
                            updateTourField({ categoryIds: next });
                          }}
                        />
                        {cat.label}
                      </label>
                    );
                  })}
                </div>
                {tourErrors.categoryIds && (
                  <span className={styles.catFieldError} data-field-error="true" role="alert">
                    {tourErrors.categoryIds}
                  </span>
                )}
              </div>

              <label className={styles.fieldLabel}>
                Short summary
                <input
                  className={`${styles.input} ${tourErrors.summary ? styles.catInputError : ""}`}
                  value={tourForm.summary}
                  maxLength={320}
                  disabled={!canWriteTours}
                  aria-invalid={Boolean(tourErrors.summary)}
                  onChange={(e) => updateTourField({ summary: e.target.value })}
                  placeholder="One or two sentences shown on tour cards."
                />
                <span className={styles.catFieldHelp}>
                  {tourForm.summary.length}/320 characters
                </span>
                {tourErrors.summary && (
                  <span className={styles.catFieldError} data-field-error="true" role="alert">
                    {tourErrors.summary}
                  </span>
                )}
              </label>

              <label className={styles.fieldLabel}>
                Trip overview
                <textarea
                  className={`${styles.textarea} ${tourErrors.description ? styles.catInputError : ""}`}
                  rows={4}
                  value={tourForm.description}
                  disabled={!canWriteTours}
                  aria-invalid={Boolean(tourErrors.description)}
                  onChange={(e) => updateTourField({ description: e.target.value })}
                  placeholder="Describe the pace, highlights, and what makes this journey memorable."
                />
                {tourErrors.description && (
                  <span className={styles.catFieldError} data-field-error="true" role="alert">
                    {tourErrors.description}
                  </span>
                )}
              </label>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Card mood theme
                  <select
                    className={styles.select}
                    value={tourForm.themeKey}
                    disabled={!canWriteTours}
                    onChange={(e) => updateTourField({ themeKey: e.target.value })}
                  >
                    <option value="solace">Solace Pine</option>
                    <option value="alpine">Alpine</option>
                    <option value="lagoon">Lagoon</option>
                    <option value="terracotta">Terracotta</option>
                    <option value="heritage">Heritage</option>
                  </select>
                </label>

                <label className={styles.checkboxRow} style={{ alignSelf: "end", paddingBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={tourForm.isFeatured}
                    disabled={!canWriteTours}
                    onChange={(e) => updateTourField({ isFeatured: e.target.checked })}
                  />
                  Highlight as featured trip
                </label>

                <label className={styles.checkboxRow} style={{ alignSelf: "end", paddingBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={tourForm.isSample}
                    disabled={!canWriteTours}
                    onChange={(e) => updateTourField({ isSample: e.target.checked })}
                  />
                  Show &ldquo;Sample itinerary&rdquo; note
                </label>
              </div>
            </div>
          </section>

          {/* GROUP 2: DAY-BY-DAY ITINERARY */}
          <section className={styles.catGroupCard} aria-labelledby="itinerary-heading">
            <div className={styles.catGroupHeader}>
              <div>
                <h2 id="itinerary-heading">Day-by-day itinerary</h2>
                <span className={styles.catGroupSub}>
                  {tourForm.itinerary.length} of {tourForm.days} {tourForm.days === 1 ? "day" : "days"} entered
                </span>
              </div>
              {canWriteTours && (
                <div className={styles.btnRow}>
                  {tourForm.itinerary.length < tourForm.days && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={syncMissingItineraryDays}
                    >
                      + Add {tourForm.days - tourForm.itinerary.length} missing{" "}
                      {tourForm.days - tourForm.itinerary.length === 1 ? "day" : "days"}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() =>
                      updateTourField({
                        itinerary: [
                          ...tourForm.itinerary,
                          {
                            day: tourForm.itinerary.length + 1,
                            title: `Day ${tourForm.itinerary.length + 1}`,
                            description: "",
                          },
                        ],
                      })
                    }
                  >
                    + Add day
                  </button>
                </div>
              )}
            </div>

            {tourErrors.itinerary && (
              <div className={styles.alertError} data-field-error="true" role="alert">
                {tourErrors.itinerary}
              </div>
            )}

            {tourForm.itinerary.length === 0 ? (
              <div className={styles.secondaryCard}>
                <p className={styles.panelSub} style={{ margin: 0 }}>
                  No itinerary days added yet. Add Day 1 to begin.
                </p>
              </div>
            ) : (
              <div className={styles.catItineraryList}>
                {tourForm.itinerary.map((dayItem, idx) => {
                  const titleErr = tourErrors[`itinerary.${idx}.title`];
                  const descErr = tourErrors[`itinerary.${idx}.description`];
                  return (
                    <div key={idx} className={styles.catItineraryRow}>
                      <div className={styles.catItineraryHead}>
                        <strong className={styles.catDayLabel}>Day {idx + 1}</strong>
                        {canWriteTours && (
                          <div className={styles.btnRow}>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={idx === 0}
                              aria-label={`Move Day ${idx + 1} up`}
                              onClick={() => moveItineraryDay(idx, -1)}
                            >
                              ↑ Move up
                            </button>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={idx === tourForm.itinerary.length - 1}
                              aria-label={`Move Day ${idx + 1} down`}
                              onClick={() => moveItineraryDay(idx, 1)}
                            >
                              ↓ Move down
                            </button>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              aria-label={`Remove Day ${idx + 1}`}
                              onClick={() =>
                                updateTourField({
                                  itinerary: tourForm.itinerary
                                    .filter((_, i) => i !== idx)
                                    .map((item, k) => ({ ...item, day: k + 1 })),
                                })
                              }
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>

                      <div className={styles.formGrid}>
                        <label className={styles.fieldLabel}>
                          Day title
                          <input
                            className={`${styles.input} ${titleErr ? styles.catInputError : ""}`}
                            value={dayItem.title}
                            disabled={!canWriteTours}
                            aria-invalid={Boolean(titleErr)}
                            onChange={(e) => {
                              const next = [...tourForm.itinerary];
                              next[idx] = { ...dayItem, title: e.target.value };
                              updateTourField({ itinerary: next });
                              if (titleErr) {
                                const nextErrs = { ...tourErrors };
                                delete nextErrs[`itinerary.${idx}.title`];
                                setTourErrors(nextErrs);
                              }
                            }}
                            placeholder={`e.g. Arrival & transfer to Gangtok`}
                          />
                          {titleErr && (
                            <span className={styles.catFieldError} data-field-error="true" role="alert">
                              {titleErr}
                            </span>
                          )}
                        </label>

                        <label className={styles.fieldLabel}>
                          What happens on Day {idx + 1}
                          <textarea
                            className={`${styles.textarea} ${descErr ? styles.catInputError : ""}`}
                            rows={2}
                            value={dayItem.description}
                            disabled={!canWriteTours}
                            aria-invalid={Boolean(descErr)}
                            onChange={(e) => {
                              const next = [...tourForm.itinerary];
                              next[idx] = { ...dayItem, description: e.target.value };
                              updateTourField({ itinerary: next });
                              if (descErr) {
                                const nextErrs = { ...tourErrors };
                                delete nextErrs[`itinerary.${idx}.description`];
                                setTourErrors(nextErrs);
                              }
                            }}
                            placeholder="Write the stops, drive time, meals, or stay for this day."
                          />
                          {descErr && (
                            <span className={styles.catFieldError} data-field-error="true" role="alert">
                              {descErr}
                            </span>
                          )}
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* GROUP 3: PHOTOS & INCLUSIONS */}
          <section className={styles.catGroupCard} aria-labelledby="photos-inclusions-heading">
            <div className={styles.catGroupHeader}>
              <h2 id="photos-inclusions-heading">Photos &amp; inclusions</h2>
              <span className={styles.catGroupSub}>
                Main photo, trip gallery, and what travellers receive.
              </span>
            </div>

            <div className={styles.formGrid}>
              <div>
                <span className={styles.fieldLabel} style={{ marginBottom: 6 }}>
                  Cover photo
                </span>
                <div
                  className={styles.catCoverRow}
                  style={
                    coverDragTarget === "tour"
                      ? { borderColor: "var(--pine)", background: "var(--pine-soft)" }
                      : undefined
                  }
                  onDragOver={(e) => {
                    if (!canWriteTours || !canWriteMedia) return;
                    e.preventDefault();
                    setCoverDragTarget("tour");
                  }}
                  onDragLeave={() => setCoverDragTarget("")}
                  onDrop={(e) => {
                    if (!canWriteTours || !canWriteMedia) return;
                    e.preventDefault();
                    const file = e.dataTransfer?.files?.[0];
                    if (file) uploadCoverPhotoDirect(file, "tour");
                    else setCoverDragTarget("");
                  }}
                >
                  <CatalogueThumbnail
                    imageId={tourForm.coverImageId}
                    directUrl={tourForm.coverImageUrl}
                    title={tourForm.title}
                    canReadMedia={canReadMedia}
                    size="lg"
                  />
                  <div style={{ display: "grid", gap: 6, flex: 1 }}>
                    <span className={styles.catRowMeta}>
                      {coverUploading
                        ? "Uploading photo..."
                        : tourForm.coverImageId
                          ? "Shown at the top of the tour page. Drop a new image here to replace it."
                          : "Drop an image here, upload directly, or pick from the library."}
                    </span>
                    {canWriteTours && (
                      <div className={styles.btnRow}>
                        {canWriteMedia && (
                          <label className={styles.btnSecondary} style={{ cursor: "pointer" }}>
                            {coverUploading ? "Uploading..." : "Upload photo"}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              hidden
                              disabled={coverUploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (file) uploadCoverPhotoDirect(file, "tour");
                              }}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          disabled={coverUploading}
                          onClick={() => setPickerTarget("tourCover")}
                        >
                          {tourForm.coverImageId ? "Choose from library" : "Choose cover photo"}
                        </button>
                        {tourForm.coverImageId && (
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={coverUploading}
                            onClick={() =>
                              updateTourField({ coverImageId: null, coverImageUrl: "" })
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
                  <span className={styles.fieldLabel}>
                    Gallery photos ({tourForm.gallery.length})
                  </span>
                  {canWriteTours && (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setPickerTarget("tourGallery")}
                    >
                      + Add gallery photo
                    </button>
                  )}
                </div>

                {tourForm.gallery.length > 0 && (
                  <div className={styles.catDividerList}>
                    {tourForm.gallery.map((g, idx) => (
                      <div
                        key={`${g.mediaId}-${idx}`}
                        className={`${styles.catListRow} ${styles.catListRowStatic}`}
                      >
                        <div className={styles.catRowLead}>
                          <CatalogueThumbnail
                            imageId={g.mediaId}
                            title={g.alt || `Gallery photo ${idx + 1}`}
                            canReadMedia={canReadMedia}
                          />
                          <label className={styles.fieldLabel} style={{ flex: 1 }}>
                            Photo caption
                            <input
                              className={styles.input}
                              value={g.alt || ""}
                              disabled={!canWriteTours}
                              onChange={(e) => {
                                const next = [...tourForm.gallery];
                                next[idx] = { ...g, alt: e.target.value };
                                updateTourField({ gallery: next });
                              }}
                              placeholder="Short description of this scene"
                            />
                          </label>
                        </div>
                        {canWriteTours && (
                          <div className={styles.btnRow}>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={idx === 0}
                              aria-label={`Move photo ${idx + 1} up`}
                              onClick={() => moveGalleryPhoto(idx, -1)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={idx === tourForm.gallery.length - 1}
                              aria-label={`Move photo ${idx + 1} down`}
                              onClick={() => moveGalleryPhoto(idx, 1)}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              onClick={() =>
                                updateTourField({
                                  gallery: tourForm.gallery.filter((_, i) => i !== idx),
                                })
                              }
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  What&apos;s included
                  <textarea
                    className={`${styles.textarea} ${tourErrors.inclusions ? styles.catInputError : ""}`}
                    rows={6}
                    disabled={!canWriteTours}
                    aria-invalid={Boolean(tourErrors.inclusions)}
                    value={(tourForm.inclusions || []).join("\n")}
                    onChange={(e) =>
                      updateTourField({ inclusions: e.target.value.split("\n") })
                    }
                    placeholder="One item per line"
                  />
                  <span className={styles.catFieldHelp}>Write one item per line.</span>
                  {tourErrors.inclusions && (
                    <span className={styles.catFieldError} data-field-error="true" role="alert">
                      {tourErrors.inclusions}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  What&apos;s not included
                  <textarea
                    className={styles.textarea}
                    rows={6}
                    disabled={!canWriteTours}
                    value={(tourForm.exclusions || []).join("\n")}
                    onChange={(e) =>
                      updateTourField({ exclusions: e.target.value.split("\n") })
                    }
                    placeholder="One item per line"
                  />
                  <span className={styles.catFieldHelp}>Write one item per line.</span>
                </label>
              </div>
            </div>
          </section>

          {/* COLLAPSED SECTION 1: TRAVELLER RULES */}
          <section className={styles.seoSection}>
            <button
              type="button"
              className={styles.seoSectionToggle}
              aria-expanded={travellerRulesOpen}
              onClick={() => setTravellerRulesOpen((v) => !v)}
            >
              <div>
                <strong>Traveller rules &amp; group size</strong>
                <small className={styles.panelSub}>
                  Minimum and maximum travellers, children, and infant rules
                </small>
              </div>
              <span className={styles.seoToggleChevron} aria-hidden="true">
                {travellerRulesOpen ? "▾" : "▸"}
              </span>
            </button>

            {travellerRulesOpen && (
              <div className={styles.seoSectionBody}>
                <div className={styles.row3}>
                  <label className={styles.fieldLabel}>
                    Minimum travellers per enquiry
                    <input
                      className={`${styles.input} ${tourErrors.minTravellers ? styles.catInputError : ""}`}
                      type="number"
                      min={1}
                      max={50}
                      disabled={!canWriteTours}
                      value={tourForm.minTravellers}
                      onChange={(e) =>
                        updateTourField({ minTravellers: Number(e.target.value) })
                      }
                    />
                    {tourErrors.minTravellers && (
                      <span className={styles.catFieldError} data-field-error="true" role="alert">
                        {tourErrors.minTravellers}
                      </span>
                    )}
                  </label>

                  <label className={styles.fieldLabel}>
                    Maximum travellers per enquiry
                    <input
                      className={`${styles.input} ${tourErrors.maxTravellers ? styles.catInputError : ""}`}
                      type="number"
                      min={1}
                      max={100}
                      disabled={!canWriteTours}
                      value={tourForm.maxTravellers}
                      onChange={(e) =>
                        updateTourField({ maxTravellers: Number(e.target.value) })
                      }
                    />
                    {tourErrors.maxTravellers && (
                      <span className={styles.catFieldError} data-field-error="true" role="alert">
                        {tourErrors.maxTravellers}
                      </span>
                    )}
                  </label>

                  <label className={styles.fieldLabel}>
                    Minimum group departure size
                    <input
                      className={`${styles.input} ${tourErrors.minDepartureTravellers ? styles.catInputError : ""}`}
                      type="number"
                      min={1}
                      max={100}
                      disabled={!canWriteTours}
                      value={tourForm.minDepartureTravellers}
                      onChange={(e) =>
                        updateTourField({
                          minDepartureTravellers: Number(e.target.value),
                        })
                      }
                    />
                    {tourErrors.minDepartureTravellers && (
                      <span className={styles.catFieldError} data-field-error="true" role="alert">
                        {tourErrors.minDepartureTravellers}
                      </span>
                    )}
                  </label>
                </div>

                <div className={styles.row3}>
                  <label className={styles.fieldLabel}>
                    Minimum adults
                    <input
                      className={`${styles.input} ${tourErrors.adultsMin ? styles.catInputError : ""}`}
                      type="number"
                      min={1}
                      max={50}
                      disabled={!canWriteTours}
                      value={tourForm.travellerRules.adultsMin}
                      onChange={(e) =>
                        updateTourField({
                          travellerRules: {
                            ...tourForm.travellerRules,
                            adultsMin: Number(e.target.value),
                          },
                        })
                      }
                    />
                    {tourErrors.adultsMin && (
                      <span className={styles.catFieldError} data-field-error="true" role="alert">
                        {tourErrors.adultsMin}
                      </span>
                    )}
                  </label>

                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={tourForm.travellerRules.childrenAllowed}
                      disabled={!canWriteTours}
                      onChange={(e) =>
                        updateTourField({
                          travellerRules: {
                            ...tourForm.travellerRules,
                            childrenAllowed: e.target.checked,
                          },
                        })
                      }
                    />
                    Children welcome
                  </label>

                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={tourForm.travellerRules.infantsAllowed}
                      disabled={!canWriteTours}
                      onChange={(e) =>
                        updateTourField({
                          travellerRules: {
                            ...tourForm.travellerRules,
                            infantsAllowed: e.target.checked,
                          },
                        })
                      }
                    />
                    Infants welcome
                  </label>
                </div>

                <div className={styles.row2}>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={tourForm.travellerRules.countChildrenTowardOccupancy}
                      disabled={!canWriteTours}
                      onChange={(e) =>
                        updateTourField({
                          travellerRules: {
                            ...tourForm.travellerRules,
                            countChildrenTowardOccupancy: e.target.checked,
                          },
                        })
                      }
                    />
                    Count children toward group limit
                  </label>

                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={tourForm.travellerRules.countInfantsTowardOccupancy}
                      disabled={!canWriteTours}
                      onChange={(e) =>
                        updateTourField({
                          travellerRules: {
                            ...tourForm.travellerRules,
                            countInfantsTowardOccupancy: e.target.checked,
                          },
                        })
                      }
                    />
                    Count infants toward group limit
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* COLLAPSED SECTION 2: SEO */}
          <section className={styles.seoSection}>
            <button
              type="button"
              className={styles.seoSectionToggle}
              aria-expanded={seoOpen}
              onClick={() => setSeoOpen((v) => !v)}
            >
              <div>
                <strong>Search &amp; social sharing (SEO)</strong>
                <small className={styles.panelSub}>
                  Optional search headline, description, and sharing photo
                </small>
              </div>
              <span className={styles.seoToggleChevron} aria-hidden="true">
                {seoOpen ? "▾" : "▸"}
              </span>
            </button>

            {seoOpen && (
              <div className={styles.seoSectionBody}>
                <SeoFieldsEditor
                  value={tourForm.seo}
                  entityLabel="Tour"
                  siteUrl={siteUrl}
                  recordStatus={tourForm.status}
                  readOnly={!canWriteTours}
                  fallback={buildPublicTourFallback(tourForm, {
                    destinations,
                    categories,
                  })}
                  onChange={(seo) => updateTourField({ seo })}
                  onPickOgImage={() => setPickerTarget("tourOg")}
                />
              </div>
            )}
          </section>

          {/* COLLAPSED SECTION 3: REVISION HISTORY & STATUS ACTIONS */}
          <section className={styles.seoSection}>
            <button
              type="button"
              className={styles.seoSectionToggle}
              aria-expanded={revisionsOpen}
              onClick={() => setRevisionsOpen((v) => !v)}
            >
              <div>
                <strong>Revision history &amp; tour status ({tourRevisions.length})</strong>
                <small className={styles.panelSub}>
                  View earlier saved versions, archive, or remove this tour
                </small>
              </div>
              <span className={styles.seoToggleChevron} aria-hidden="true">
                {revisionsOpen ? "▾" : "▸"}
              </span>
            </button>

            {revisionsOpen && (
              <div className={styles.seoSectionBody}>
                {tourRevisions.length === 0 ? (
                  <p className={styles.panelSub} style={{ margin: 0 }}>
                    Saved versions will appear here after your first save.
                  </p>
                ) : (
                  <div className={styles.catDividerList}>
                    {tourRevisions.map((rev) => (
                      <div
                        key={rev.id}
                        className={`${styles.catListRow} ${styles.catListRowStatic}`}
                      >
                        <div className={styles.catRowBody}>
                          <strong>Version #{rev.revisionNumber}</strong>
                          <span className={styles.catRowMeta}>
                            {rev.summary} · {formatEpochShort(rev.createdAt)}
                          </span>
                        </div>
                        {canWriteTours && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            disabled={busy}
                            onClick={() => handleRestoreRevision(rev.id)}
                          >
                            Restore to draft
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {tourForm.id && (canPublishTours || canWriteTours) && (
                  <div className={styles.btnRow} style={{ paddingTop: 6 }}>
                    {!tourForm.deletedAt && canPublishTours && tourForm.status === "published" && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={busy}
                        onClick={handleArchiveTour}
                      >
                        Archive tour (hide from site)
                      </button>
                    )}
                    {!tourForm.deletedAt && canWriteTours && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={busy}
                        onClick={handleDeleteTour}
                      >
                        Move to deleted
                      </button>
                    )}
                    {canWriteTours && (
                      <button
                        type="button"
                        className={styles.btnDanger}
                        disabled={busy}
                        onClick={() =>
                          openPermanentDelete("tour", tourForm.id, tourForm.title)
                        }
                      >
                        Delete permanently
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {/* ============================================================
          SCREEN 4: ADD / EDIT DESTINATION FORM
      ============================================================ */}
      {screen === "destination-form" && canWriteDestinations && (
        <>
          <div className={styles.stickyEditorBar}>
            <div className={styles.stickyTitleBlock}>
              <button
                type="button"
                className={styles.catBackBtn}
                onClick={() =>
                  guardUnsaved("leave destination editing", () => {
                    if (destFormReturn === "destination" && destForm.id) {
                      setScreen("destination");
                    } else {
                      setScreen("destinations");
                    }
                  })
                }
              >
                ←{" "}
                {destFormReturn === "destination" && destForm.name
                  ? destForm.name
                  : "All destinations"}
              </button>
              <div className={styles.stickyTitleRow}>
                <h2>
                  {destForm.id
                    ? `Edit ${destForm.name || "destination"}`
                    : "Add destination"}
                </h2>
                <span
                  className={
                    destForm.status === "published"
                      ? styles.badgeLive
                      : styles.badgeDraft
                  }
                >
                  {destForm.status === "published"
                    ? "Published"
                    : destForm.status === "archived"
                      ? "Archived"
                      : "Draft"}
                </span>
                {isDestDirty && (
                  <span className={styles.badgeDraft}>Unsaved changes</span>
                )}
              </div>
            </div>

            <div className={styles.btnRow}>
              {destForm.id && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={() =>
                    openPermanentDelete("destination", destForm.id, destForm.name)
                  }
                >
                  Delete
                </button>
              )}
              {destForm.deletedAt ? (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy}
                  onClick={handleRestoreDestination}
                >
                  Restore destination
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    disabled={busy}
                    onClick={() => saveDestinationForm({ statusOverride: "draft" })}
                  >
                    {busy ? "Saving..." : "Save draft"}
                  </button>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={busy}
                    onClick={() => saveDestinationForm({ statusOverride: "published" })}
                  >
                    {busy
                      ? "Publishing..."
                      : destForm.status === "published"
                        ? "Update live"
                        : "Publish live"}
                  </button>
                </>
              )}
            </div>
          </div>

          <section className={styles.catGroupCard}>
            <div className={styles.catGroupHeader}>
              <h2>Destination details</h2>
              <span className={styles.catGroupSub}>
                Shown when travellers browse tours by destination.
              </span>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Destination name
                  <input
                    className={`${styles.input} ${destErrors.name ? styles.catInputError : ""}`}
                    value={destForm.name}
                    aria-invalid={Boolean(destErrors.name)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestForm((prev) => ({
                        ...prev,
                        name: val,
                        ...(!prev.id && !destSlugTouched
                          ? { slug: slugifyLabel(val) }
                          : {}),
                      }));
                    }}
                    placeholder="e.g. Sikkim"
                  />
                  {destErrors.name && (
                    <span className={styles.catFieldError} role="alert">
                      {destErrors.name}
                    </span>
                  )}
                </label>

                <label className={styles.fieldLabel}>
                  Web address (slug)
                  <input
                    className={`${styles.input} ${destErrors.slug ? styles.catInputError : ""}`}
                    value={destForm.slug}
                    aria-invalid={Boolean(destErrors.slug)}
                    onChange={(e) => {
                      setDestSlugTouched(true);
                      setDestForm({ ...destForm, slug: e.target.value.toLowerCase() });
                    }}
                    placeholder="sikkim"
                  />
                  {destErrors.slug && (
                    <span className={styles.catFieldError} role="alert">
                      {destErrors.slug}
                    </span>
                  )}
                </label>
              </div>

              <div className={styles.row3}>
                <label className={styles.fieldLabel}>
                  Country
                  <input
                    className={styles.input}
                    value={destForm.country}
                    onChange={(e) => setDestForm({ ...destForm, country: e.target.value })}
                    placeholder="e.g. India"
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Region
                  <input
                    className={styles.input}
                    value={destForm.region}
                    onChange={(e) => setDestForm({ ...destForm, region: e.target.value })}
                    placeholder="e.g. Eastern Himalayas"
                  />
                </label>
                <label className={styles.fieldLabel}>
                  Travel zone
                  <select
                    className={styles.select}
                    value={destForm.classification}
                    onChange={(e) =>
                      setDestForm({ ...destForm, classification: e.target.value })
                    }
                  >
                    <option value="domestic">Domestic (India)</option>
                    <option value="international">International</option>
                  </select>
                </label>
              </div>

              <label className={styles.fieldLabel}>
                Short tagline
                <input
                  className={`${styles.input} ${destErrors.summary ? styles.catInputError : ""}`}
                  value={destForm.summary}
                  aria-invalid={Boolean(destErrors.summary)}
                  onChange={(e) => setDestForm({ ...destForm, summary: e.target.value })}
                  placeholder="Monasteries, mountain passes, and quiet tea estates."
                />
                {destErrors.summary && (
                  <span className={styles.catFieldError} role="alert">
                    {destErrors.summary}
                  </span>
                )}
              </label>

              <label className={styles.fieldLabel}>
                Destination overview
                <textarea
                  className={`${styles.textarea} ${destErrors.description ? styles.catInputError : ""}`}
                  rows={4}
                  value={destForm.description}
                  aria-invalid={Boolean(destErrors.description)}
                  onChange={(e) =>
                    setDestForm({ ...destForm, description: e.target.value })
                  }
                />
                {destErrors.description && (
                  <span className={styles.catFieldError} role="alert">
                    {destErrors.description}
                  </span>
                )}
              </label>

              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Visibility status
                  <select
                    className={styles.select}
                    value={destForm.status}
                    onChange={(e) => setDestForm({ ...destForm, status: e.target.value })}
                  >
                    <option value="draft">Draft (hidden)</option>
                    <option value="published">Published (live)</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>

                <div className={styles.fieldLabel}>
                  Cover photo
                  <div
                    className={styles.catCoverRow}
                    style={
                      coverDragTarget === "dest"
                        ? { borderColor: "var(--pine)", background: "var(--pine-soft)" }
                        : undefined
                    }
                    onDragOver={(e) => {
                      if (!canWriteMedia) return;
                      e.preventDefault();
                      setCoverDragTarget("dest");
                    }}
                    onDragLeave={() => setCoverDragTarget("")}
                    onDrop={(e) => {
                      if (!canWriteMedia) return;
                      e.preventDefault();
                      const file = e.dataTransfer?.files?.[0];
                      if (file) uploadCoverPhotoDirect(file, "dest");
                      else setCoverDragTarget("");
                    }}
                  >
                    <CatalogueThumbnail
                      imageId={destForm.coverImageId}
                      directUrl={destForm.coverImageUrl}
                      title={destForm.name}
                      canReadMedia={canReadMedia}
                    />
                    <div className={styles.btnRow}>
                      {canWriteMedia && (
                        <label className={styles.btnSecondary} style={{ cursor: "pointer" }}>
                          {coverUploading ? "Uploading..." : "Upload photo"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            hidden
                            disabled={coverUploading}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) uploadCoverPhotoDirect(file, "dest");
                            }}
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        disabled={coverUploading}
                        onClick={() => setPickerTarget("destCover")}
                      >
                        {destForm.coverImageId ? "Library" : "Choose photo"}
                      </button>
                      {destForm.coverImageId && (
                        <button
                          type="button"
                          className={styles.btnGhost}
                          onClick={() =>
                            setDestForm({ ...destForm, coverImageId: null, coverImageUrl: "" })
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className={styles.seoSection}>
            <button
              type="button"
              className={styles.seoSectionToggle}
              aria-expanded={destSeoOpen}
              onClick={() => setDestSeoOpen((v) => !v)}
            >
              <div>
                <strong>Search &amp; social sharing (SEO)</strong>
                <small className={styles.panelSub}>
                  Optional search headline and description for destination pages
                </small>
              </div>
              <span className={styles.seoToggleChevron} aria-hidden="true">
                {destSeoOpen ? "▾" : "▸"}
              </span>
            </button>
            {destSeoOpen && (
              <div className={styles.seoSectionBody}>
                <SeoFieldsEditor
                  value={destForm.seo}
                  entityLabel="Destination"
                  siteUrl={siteUrl}
                  recordStatus={destForm.status}
                  onChange={(seo) => setDestForm({ ...destForm, seo })}
                />
              </div>
            )}
          </section>

          {destForm.id && (
            <div className={styles.btnRow}>
              {!destForm.deletedAt && (
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={busy}
                  onClick={handleDeleteDestination}
                >
                  Move to deleted
                </button>
              )}
              <button
                type="button"
                className={styles.btnDanger}
                disabled={busy}
                onClick={() =>
                  openPermanentDelete("destination", destForm.id, destForm.name)
                }
              >
                Delete permanently
              </button>
            </div>
          )}
        </>
      )}

      {/* ============================================================
          SCREEN 5: TRAVEL STYLES (TOUR CATEGORIES)
      ============================================================ */}
      {screen === "categories" && canReadDestinations && (
        <>
          <button
            type="button"
            className={styles.catBackBtn}
            onClick={handleBackToDestinations}
          >
            ← All destinations
          </button>

          <div className={styles.panelHeader}>
            <div>
              <h1>Travel styles</h1>
              <p className={styles.panelSub}>
                Categories used to group tours (such as Honeymoon, Family, or Domestic).
              </p>
            </div>
            {canWriteDestinations && (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => setCatForm(EMPTY_CATEGORY_FORM)}
              >
                New travel style
              </button>
            )}
          </div>

          <div className={styles.splitLayout}>
            <div className={styles.catDividerList}>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={styles.catListRow}
                  style={
                    catForm.id === c.id ? { background: "var(--pine-soft)" } : undefined
                  }
                  onClick={() =>
                    setCatForm({
                      ...EMPTY_CATEGORY_FORM,
                      ...c,
                      seo: { ...EMPTY_SEO, ...(c.seo || {}) },
                    })
                  }
                >
                  <div className={styles.catRowBody}>
                    <span className={styles.catRowTitle}>{c.label}</span>
                    <span className={styles.catRowMeta}>
                      /{c.slug} · Order {c.sortOrder}
                    </span>
                  </div>
                  <span className={c.status === "published" ? styles.badgeLive : styles.badgeDraft}>
                    {c.status}
                  </span>
                </button>
              ))}
            </div>

            {canWriteDestinations ? (
              <form className={styles.catGroupCard} onSubmit={saveCategory}>
                <h2>{catForm.id ? `Edit ${catForm.label}` : "New travel style"}</h2>
                <div className={styles.formGrid}>
                  <div className={styles.row2}>
                    <label className={styles.fieldLabel}>
                      Style name
                      <input
                        className={styles.input}
                        value={catForm.label}
                        onChange={(e) => setCatForm({ ...catForm, label: e.target.value })}
                        required
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Web address (slug)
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
                      Icon key
                      <input
                        className={styles.input}
                        value={catForm.icon}
                        onChange={(e) => setCatForm({ ...catForm, icon: e.target.value })}
                      />
                    </label>
                    <label className={styles.fieldLabel}>
                      Display order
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
                      Visibility status
                      <select
                        className={styles.select}
                        value={catForm.status}
                        onChange={(e) => setCatForm({ ...catForm, status: e.target.value })}
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="archived">Archived</option>
                      </select>
                    </label>
                  </div>
                  <button type="submit" className={styles.btnPrimary} disabled={busy}>
                    {busy
                      ? "Saving..."
                      : catForm.id
                        ? "Save travel style"
                        : "Create travel style"}
                  </button>
                </div>
              </form>
            ) : (
              <div className={styles.secondaryCard}>
                Travel styles are read-only for your role.
              </div>
            )}
          </div>
        </>
      )}

      {/* ============================================================
          MODALS: MEDIA PICKER, REVIEW & PUBLISH, UNSAVED CHANGES GUARD
      ============================================================ */}
      <MediaPickerModal
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        onSelect={(media) => {
          if (pickerTarget === "tourCover") {
            updateTourField({
              coverImageId: media.id,
              coverImageUrl: media.url,
            });
          } else if (pickerTarget === "tourGallery") {
            updateTourField({
              gallery: [
                ...tourForm.gallery,
                {
                  mediaId: media.id,
                  alt: media.alt || "",
                  focalX: media.focalX ?? 0.5,
                  focalY: media.focalY ?? 0.5,
                },
              ],
            });
          } else if (pickerTarget === "tourOg") {
            updateTourField({
              seo: {
                ...tourForm.seo,
                ogImageMediaId: media.id,
                ogImageUrl: media.url,
              },
            });
          } else if (pickerTarget === "destCover") {
            setDestForm((prev) => ({
              ...prev,
              coverImageId: media.id,
              coverImageUrl: media.url,
            }));
          }
        }}
      />

      <CmsReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onConfirmPublish={publishTourLive}
        kind="tours"
        canPublish={canPublishTours}
        busy={busy}
        actionLabel={
          tourForm.status === "published" ? "Publish Tour Revision" : "Publish Tour Live"
        }
        live={
          tourLiveDetail
            ? {
                ...tourLiveDetail,
                publicPath: buildPublicTourFallback(tourLiveDetail, {
                  destinations,
                  categories,
                }).path,
              }
            : { status: "draft" }
        }
        draft={{
          ...tourForm,
          publicPath: buildPublicTourFallback(tourForm, {
            destinations,
            categories,
          }).path,
        }}
        lookups={{ destinations, categories }}
      />

      {permanentDeleteModal && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Permanent deletion confirmation"
        >
          <div className={styles.modalPanel} style={{ maxWidth: 500 }}>
            {permanentDeleteModal.step === 1 ? (
              <>
                <h2 style={{ marginTop: 0 }}>
                  Permanently delete{" "}
                  {permanentDeleteModal.kind === "tour" ? "tour" : "destination"}?
                </h2>
                <p className={styles.panelSub} style={{ marginBottom: 14 }}>
                  Step 1 of 2: Are you sure you want to completely delete{" "}
                  <strong>{permanentDeleteModal.label}</strong> from the database?
                  This removes the record and all saved revisions permanently and
                  cannot be undone.
                </p>
                {error && (
                  <div className={styles.alertError} role="alert" style={{ marginBottom: 14 }}>
                    {error}
                  </div>
                )}
                <div className={styles.btnRow} style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className={styles.btnGhost}
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setPermanentDeleteModal(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={styles.btnDanger}
                    disabled={busy}
                    onClick={() =>
                      setPermanentDeleteModal((prev) =>
                        prev ? { ...prev, step: 2 } : null,
                      )
                    }
                  >
                    Yes, continue to final verification
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 style={{ marginTop: 0 }}>Final verification</h2>
                <p className={styles.panelSub} style={{ marginBottom: 12 }}>
                  Step 2 of 2: To confirm you really want to permanently delete this{" "}
                  {permanentDeleteModal.kind}, type{" "}
                  <strong>{permanentDeleteModal.label}</strong> below:
                </p>
                <label className={styles.fieldLabel} style={{ marginBottom: 14 }}>
                  Confirm name
                  <input
                    className={styles.input}
                    autoFocus
                    value={permanentDeleteModal.confirmInput}
                    disabled={busy}
                    placeholder={permanentDeleteModal.label}
                    onChange={(e) =>
                      setPermanentDeleteModal((prev) =>
                        prev ? { ...prev, confirmInput: e.target.value } : null,
                      )
                    }
                  />
                </label>
                {error && (
                  <div className={styles.alertError} role="alert" style={{ marginBottom: 14 }}>
                    {error}
                  </div>
                )}
                <div className={styles.btnRow} style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className={styles.btnGhost}
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setPermanentDeleteModal((prev) =>
                        prev ? { ...prev, step: 1, confirmInput: "" } : null,
                      );
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className={styles.btnGhost}
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setPermanentDeleteModal(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={styles.btnDanger}
                    disabled={
                      busy ||
                      permanentDeleteModal.confirmInput.trim() !==
                        permanentDeleteModal.label.trim()
                    }
                    onClick={confirmPermanentDelete}
                  >
                    {busy ? "Deleting..." : "Permanently delete from database"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {unsavedPrompt && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved changes"
        >
          <div className={styles.modalPanel} style={{ maxWidth: 480 }}>
            <h2 style={{ marginTop: 0 }}>You have unsaved changes</h2>
            <p className={styles.panelSub} style={{ marginBottom: 18 }}>
              Do you want to save your draft before you {unsavedPrompt.label}?
            </p>
            <div className={styles.btnRow} style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className={styles.btnGhost}
                disabled={busy}
                onClick={() => setUnsavedPrompt(null)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={busy}
                onClick={unsavedPrompt.onContinue}
              >
                Discard changes
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={busy}
                onClick={unsavedPrompt.onSaveAndContinue}
              >
                {busy ? "Saving..." : "Save draft & continue"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
