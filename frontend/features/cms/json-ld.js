export function JsonLdScript({ data }) {
  if (!data) return null;
  const safeJson = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}

export function buildPageJsonLd({ seo, sections = [], siteUrl = "", pathname = "/" }) {
  const structured = seo?.structuredData;
  const resolvedUrl = siteUrl ? `${siteUrl.replace(/\/$/, "")}${pathname}` : undefined;
  const graphs = [];

  if (structured?.schemaType === "TravelAgency") {
    graphs.push({
      "@context": "https://schema.org",
      "@type": "TravelAgency",
      name: structured.organizationName || "Solace Tours and Travels",
      ...(resolvedUrl ? { url: resolvedUrl } : {}),
      ...(structured.areaServed ? { areaServed: structured.areaServed } : {}),
      ...(structured.priceRange ? { priceRange: structured.priceRange } : {}),
      ...(structured.telephone ? { telephone: structured.telephone } : {}),
      ...(structured.sameAs?.length ? { sameAs: structured.sameAs } : {}),
    });
  } else {
    graphs.push({
      "@context": "https://schema.org",
      "@type": structured?.schemaType || "WebPage",
      name: seo?.seoTitle || seo?.h1 || "Solace Tours and Travels",
      description: seo?.metaDescription || undefined,
      ...(resolvedUrl ? { url: resolvedUrl } : {}),
    });
  }

  // Generate FAQPage JSON-LD strictly from visible CMS faq sections
  const faqSections = (sections || []).filter(
    (s) => !s.hidden && s.type === "faq" && Array.isArray(s.props?.items) && s.props.items.length > 0,
  );
  for (const faq of faqSections) {
    graphs.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.props.items.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    });
  }

  return graphs.length === 1 ? graphs[0] : { "@context": "https://schema.org", "@graph": graphs };
}

export function buildTourPackageJsonLd({ plan, typeLabel, siteUrl = "" }) {
  if (!plan) return null;
  const base = siteUrl ? siteUrl.replace(/\/$/, "") : "";
  const canonicalUrl = plan.canonicalPath ? `${base}${plan.canonicalPath}` : undefined;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${base || ""}/` },
          ...(typeLabel
            ? [{ "@type": "ListItem", position: 2, name: typeLabel }]
            : []),
          {
            "@type": "ListItem",
            position: typeLabel ? 3 : 2,
            name: plan.destinationName || plan.destination,
          },
          {
            "@type": "ListItem",
            position: typeLabel ? 4 : 3,
            name: plan.title,
            ...(canonicalUrl ? { item: canonicalUrl } : {}),
          },
        ],
      },
      {
        "@type": "TouristTrip",
        name: plan.title,
        description: plan.summary || plan.description,
        touristType: Array.isArray(plan.types) ? plan.types.join(", ") : undefined,
        ...(canonicalUrl ? { url: canonicalUrl } : {}),
        ...(Array.isArray(plan.itinerary) && plan.itinerary.length > 0
          ? {
              itinerary: {
                "@type": "ItemList",
                numberOfItems: plan.itinerary.length,
                itemListElement: plan.itinerary.map((day, idx) => ({
                  "@type": "ListItem",
                  position: idx + 1,
                  name: `Day ${day.day}: ${day.title}`,
                  description: day.description,
                })),
              },
            }
          : {}),
      },
    ],
  };
}

export function buildCollectionJsonLd({
  title,
  description,
  pathname = "/",
  siteUrl = "",
  breadcrumbs = [],
}) {
  const base = siteUrl ? siteUrl.replace(/\/$/, "") : "";
  const resolvedUrl = base ? `${base}${pathname}` : pathname;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbs.map((crumb, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: crumb.name,
          ...(crumb.path ? { item: `${base}${crumb.path}` } : {}),
        })),
      },
      {
        "@type": "CollectionPage",
        name: title,
        ...(description ? { description } : {}),
        url: resolvedUrl,
      },
    ],
  };
}

export function buildGuideJsonLd({ guide, siteUrl = "" }) {
  if (!guide) return null;
  const base = siteUrl ? siteUrl.replace(/\/$/, "") : "";
  const guidePath = `/travel-guides/${guide.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: "Travel guides", item: `${base}/travel-guides` },
          { "@type": "ListItem", position: 3, name: guide.title, item: `${base}${guidePath}` },
        ],
      },
      {
        "@type": "Article",
        headline: guide.title,
        description: guide.summary,
        url: `${base}${guidePath}`,
        author: { "@type": "Organization", name: "Solace Tours and Travels" },
        publisher: { "@type": "Organization", name: "Solace Tours and Travels" },
      },
    ],
  };
}
