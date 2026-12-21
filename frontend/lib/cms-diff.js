function stableStringify(val) {
  if (val === null || val === undefined) return "";
  if (typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(",")}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`).join(",")}}`;
}

export function extractCmsImages(sections = [], seo = {}) {
  const refs = new Map();
  const addRef = (label, url, mediaId) => {
    const cleanUrl = typeof url === "string" ? url.trim() : "";
    const cleanId = typeof mediaId === "string" ? mediaId.trim() : "";
    if (!cleanUrl && !cleanId) return;
    const key = cleanId || cleanUrl;
    if (!refs.has(key)) {
      refs.set(key, { key, label, url: cleanUrl || `(media:${cleanId})`, mediaId: cleanId });
    }
  };

  for (const sec of Array.isArray(sections) ? sections : []) {
    const p = sec?.props || {};
    const secName = `${sec?.type || "section"} (${p.heading || sec?.id || ""})`;
    addRef(secName, p.imageUrl, p.imageMediaId);
    addRef(secName, p.backgroundImageUrl || p.backgroundImage?.url, p.backgroundImageMediaId || p.backgroundImage?.mediaId);
    if (Array.isArray(p.items)) {
      p.items.forEach((item, idx) => {
        if (item && typeof item === "object") {
          addRef(`${secName} #${idx + 1}`, item.imageUrl || item.url, item.imageMediaId || item.mediaId);
        }
      });
    }
  }

  addRef("SEO Social Card", seo?.ogImageUrl, seo?.ogImageMediaId);
  return [...refs.values()];
}

const SEO_LABELS = {
  h1: "H1 Override (JSON-LD / Fallback)",
  seoTitle: "SEO Title",
  metaDescription: "Meta Description",
  canonicalUrl: "Canonical URL",
  ogTitle: "Open Graph Title",
  ogDescription: "Open Graph Description",
  ogImageUrl: "Open Graph Image URL",
  ogImageMediaId: "Open Graph Media ID",
  noindex: "Search Visibility (Hide / noindex)",
  nofollow: "Link Following (nofollow)",
  includeInSitemap: "Include in Sitemap",
  structuredData: "Structured Data (JSON-LD)",
};

function formatSeoVal(val) {
  if (val === undefined || val === null || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function computeCmsRevisionDiff(live = {}, draft = {}) {
  const hasLive = Boolean(live?.exists);
  const liveTitle = live?.title || "";
  const draftTitle = draft?.title || "";
  const liveSlug = live?.slug || "";
  const draftSlug = draft?.slug || "";

  const liveSections = Array.isArray(live?.sections) ? live.sections : [];
  const draftSections = Array.isArray(draft?.sections) ? draft.sections : [];
  const liveSeo = live?.seo || {};
  const draftSeo = draft?.seo || {};

  const titleChanged = !hasLive || liveTitle !== draftTitle;
  const slugChanged = hasLive && liveSlug !== draftSlug;

  const liveSecMap = new Map(liveSections.map((s, i) => [s.id || `idx:${i}`, { sec: s, index: i }]));
  const draftSecMap = new Map(draftSections.map((s, i) => [s.id || `idx:${i}`, { sec: s, index: i }]));

  const sectionChanges = [];
  if (!hasLive) {
    draftSections.forEach((sec, idx) => {
      sectionChanges.push({
        kind: "added",
        label: `${idx + 1}. ${sec.type}${sec.props?.heading ? ` — ${sec.props.heading}` : ""}`,
        detail: "New section in initial publication",
      });
    });
  } else {
    draftSections.forEach((sec, idx) => {
      const id = sec.id || `idx:${idx}`;
      const prev = liveSecMap.get(id);
      if (!prev) {
        sectionChanges.push({
          kind: "added",
          label: `${idx + 1}. ${sec.type}${sec.props?.heading ? ` — ${sec.props.heading}` : ""}`,
          detail: "Added in draft",
        });
        return;
      }
      const changedContent =
        stableStringify(prev.sec.props) !== stableStringify(sec.props) ||
        Boolean(prev.sec.hidden) !== Boolean(sec.hidden) ||
        prev.sec.type !== sec.type;
      const reordered = prev.index !== idx;
      if (changedContent || reordered) {
        const notes = [];
        if (changedContent) {
          notes.push(
            Boolean(prev.sec.hidden) !== Boolean(sec.hidden)
              ? sec.hidden
                ? "Hidden in draft"
                : "Shown in draft"
              : "Content/fields updated",
          );
        }
        if (reordered) {
          notes.push(`Moved position ${prev.index + 1} → ${idx + 1}`);
        }
        sectionChanges.push({
          kind: "modified",
          label: `${idx + 1}. ${sec.type}${sec.props?.heading ? ` — ${sec.props.heading}` : ""}`,
          detail: notes.join(" · "),
        });
      }
    });

    liveSections.forEach((sec, idx) => {
      const id = sec.id || `idx:${idx}`;
      if (!draftSecMap.has(id)) {
        sectionChanges.push({
          kind: "removed",
          label: `${sec.type}${sec.props?.heading ? ` — ${sec.props.heading}` : ""}`,
          detail: "Removed in draft",
        });
      }
    });
  }

  const seoKeys = Object.keys(SEO_LABELS);
  const seoChanges = [];
  for (const key of seoKeys) {
    const before = liveSeo[key];
    const after = draftSeo[key];
    if (!hasLive && (after === undefined || after === "" || after === false || after === null)) {
      continue;
    }
    if (stableStringify(before ?? null) !== stableStringify(after ?? null)) {
      seoChanges.push({
        field: key,
        label: SEO_LABELS[key],
        before: hasLive ? formatSeoVal(before) : "Not published yet",
        after: formatSeoVal(after),
      });
    }
  }

  const liveImages = extractCmsImages(liveSections, liveSeo);
  const draftImages = extractCmsImages(draftSections, draftSeo);
  const liveImgSet = new Set(liveImages.map((i) => i.key));
  const draftImgSet = new Set(draftImages.map((i) => i.key));
  const imageChanges = [
    ...draftImages
      .filter((i) => !liveImgSet.has(i.key))
      .map((i) => ({ kind: "added", ...i })),
    ...liveImages
      .filter((i) => !draftImgSet.has(i.key))
      .map((i) => ({ kind: "removed", ...i })),
  ];

  const nonSeoImageChanges = imageChanges.filter((i) => i.label !== "SEO Social Card");
  const hasNonSeoChanges =
    !hasLive ||
    titleChanged ||
    slugChanged ||
    sectionChanges.length > 0 ||
    nonSeoImageChanges.length > 0;
  const hasSeoChanges = seoChanges.length > 0;
  const redirectPreview =
    slugChanged && draft?.createRedirectOnSlugChange !== false
      ? {
          fromPath: liveSlug === "home" ? "/" : `/${liveSlug}`,
          toPath: draftSlug === "home" ? "/" : `/${draftSlug}`,
        }
      : null;

  return {
    hasLive,
    titleChanged,
    slugChanged,
    liveTitle,
    draftTitle,
    liveSlug,
    draftSlug,
    sectionChanges,
    seoChanges,
    imageChanges,
    hasNonSeoChanges,
    hasSeoChanges,
    redirectPreview,
    hasAnyChanges: hasNonSeoChanges || hasSeoChanges,
  };
}

export function computeTourRevisionDiff(live = {}, draft = {}, lookups = {}) {
  const hasLive = live?.status === "published" && Boolean(live?.id);
  const liveTitle = live?.title || "";
  const draftTitle = draft?.title ?? liveTitle;
  const liveSlug = live?.slug || "";
  const draftSlug = draft?.slug ?? liveSlug;

  const titleChanged = !hasLive || liveTitle !== draftTitle;
  const slugChanged = hasLive && liveSlug !== draftSlug;

  const destMap = new Map(
    (lookups.destinations || []).map((d) => [d.id, d.name || d.slug]),
  );
  const catMap = new Map(
    (lookups.categories || []).map((c) => [c.id, c.label || c.slug]),
  );

  const trackedContent = [
    ["destinationId", "Destination", (v) => destMap.get(v) || v || "—"],
    ["classification", "Classification", (v) => String(v || "—")],
    ["format", "Tour Style", (v) => (v === "shared" ? "Shared group" : "Private & flexible")],
    [
      "categoryIds",
      "Tour Categories",
      (v) => (Array.isArray(v) ? v.map((id) => catMap.get(id) || id).join(", ") : "—"),
    ],
    ["summary", "Short Summary"],
    ["description", "Detailed Description"],
    ["days", "Duration (Days)"],
    ["nights", "Duration (Nights)"],
    ["minTravellers", "Min Travellers"],
    ["maxTravellers", "Max Travellers"],
    ["minDepartureTravellers", "Min Departure Size"],
    ["travellerRules", "Traveller Occupancy Rules"],
    [
      "itinerary",
      "Day-by-Day Itinerary",
      (v) => (Array.isArray(v) ? `${v.length} day(s)` : "—"),
    ],
    [
      "inclusions",
      "Inclusions",
      (v) => (Array.isArray(v) ? `${v.length} item(s)` : "—"),
    ],
    [
      "exclusions",
      "Exclusions",
      (v) => (Array.isArray(v) ? `${v.length} item(s)` : "—"),
    ],
    ["themeKey", "Visual Theme"],
    ["isSample", "Sample Badge"],
    ["isFeatured", "Featured Tour"],
  ];

  const sectionChanges = [];
  if (!hasLive) {
    sectionChanges.push({
      kind: "added",
      label: `${draftTitle || "New Tour"} (${draft?.days ?? 1}D/${draft?.nights ?? 0}N)`,
      detail: "Initial live publication of tour package",
    });
  } else {
    for (const [key, label, formatter] of trackedContent) {
      const beforeVal = live?.[key];
      const afterVal = draft?.[key] === undefined ? beforeVal : draft[key];
      if (stableStringify(beforeVal ?? null) !== stableStringify(afterVal ?? null)) {
        const beforeText = formatter ? formatter(beforeVal) : formatSeoVal(beforeVal);
        const afterText = formatter ? formatter(afterVal) : formatSeoVal(afterVal);
        sectionChanges.push({
          kind: "modified",
          label,
          detail:
            key === "itinerary"
              ? `Itinerary updated (${beforeText} → ${afterText})`
              : `${beforeText} → ${afterText}`,
        });
      }
    }
  }

  const imageChanges = [];
  const liveCover = live?.coverImageId || "";
  const draftCover =
    draft?.coverImageId === undefined ? liveCover : draft?.coverImageId || "";
  if (liveCover !== draftCover) {
    if (draftCover) {
      imageChanges.push({
        kind: "added",
        key: `cover:${draftCover}`,
        label: "Tour Cover Image",
        url: draft?.coverImage?.url || `/api/v1/media/${draftCover}`,
        mediaId: draftCover,
      });
    }
    if (liveCover) {
      imageChanges.push({
        kind: "removed",
        key: `cover:${liveCover}`,
        label: "Previous Cover Image",
        url: live?.coverImage?.url || `/api/v1/media/${liveCover}`,
        mediaId: liveCover,
      });
    }
  }

  const liveGallery = Array.isArray(live?.gallery) ? live.gallery : [];
  const draftGallery =
    draft?.gallery === undefined
      ? liveGallery
      : Array.isArray(draft.gallery)
        ? draft.gallery
        : [];
  if (stableStringify(liveGallery) !== stableStringify(draftGallery)) {
    imageChanges.push({
      kind: "modified",
      key: "gallery",
      label: "Tour Gallery",
      url: `${liveGallery.length} → ${draftGallery.length} image(s)`,
      mediaId: "",
    });
  }

  const liveSeo = live?.seo || {};
  const draftSeo = draft?.seo || {};
  const seoChanges = [];
  for (const key of Object.keys(SEO_LABELS)) {
    const before = liveSeo[key];
    const after = draftSeo[key];
    if (
      !hasLive &&
      (after === undefined ||
        after === "" ||
        after === false ||
        after === null ||
        (key === "includeInSitemap" && after === true))
    ) {
      continue;
    }
    if (stableStringify(before ?? null) !== stableStringify(after ?? null)) {
      seoChanges.push({
        field: key,
        label: SEO_LABELS[key],
        before: hasLive ? formatSeoVal(before) : "Not published yet",
        after: formatSeoVal(after),
      });
    }
  }

  const nonSeoImageChanges = imageChanges.filter(
    (img) => img.label !== "SEO Social Card",
  );
  const liveSeoOg = liveSeo?.ogImageUrl || "";
  const draftSeoOg = draftSeo?.ogImageUrl || "";
  if (liveSeoOg !== draftSeoOg) {
    if (draftSeoOg) {
      imageChanges.push({
        kind: "added",
        key: `og:${draftSeoOg}`,
        label: "SEO Social Card",
        url: draftSeoOg,
        mediaId: draftSeo?.ogImageMediaId || "",
      });
    }
    if (liveSeoOg) {
      imageChanges.push({
        kind: "removed",
        key: `og:${liveSeoOg}`,
        label: "SEO Social Card (Previous)",
        url: liveSeoOg,
        mediaId: liveSeo?.ogImageMediaId || "",
      });
    }
  }

  const hasNonSeoChanges =
    !hasLive ||
    titleChanged ||
    slugChanged ||
    sectionChanges.length > 0 ||
    nonSeoImageChanges.length > 0;
  const hasSeoChanges = seoChanges.length > 0;

  return {
    hasLive,
    titleChanged,
    slugChanged,
    liveTitle,
    draftTitle,
    liveSlug,
    draftSlug,
    sectionChanges,
    seoChanges,
    imageChanges,
    hasNonSeoChanges,
    hasSeoChanges,
    redirectPreview: null,
    hasAnyChanges: hasNonSeoChanges || hasSeoChanges,
  };
}
