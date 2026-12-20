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
  seoTitle: "SEO Title",
  metaDescription: "Meta Description",
  canonicalUrl: "Canonical URL",
  ogTitle: "Open Graph Title",
  ogDescription: "Open Graph Description",
  ogImageUrl: "Open Graph Image URL",
  ogImageMediaId: "Open Graph Media ID",
  noindex: "Search Indexability (noindex)",
  nofollow: "Link Following (nofollow)",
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
