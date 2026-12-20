export const FALLBACK_APPEARANCE = {
  kind: "appearance",
  key: "appearance:global",
  slug: "global",
  title: "Global Site Appearance & Navigation",
  content: {
    schemaVersion: 1,
    brandName: "Solace Tours and Travels",
    brandTagline: "Find Your Peace",
    logoUrl: "/assets/icons/logo.webp",
    logoTextUrl: "/assets/icons/logo-text.webp",
    headerCtaLabel: "Plan via WhatsApp",
    headerUnavailableLabel: "WhatsApp unavailable",
    navItems: [
      { id: "nav-home", label: "Home", href: "/", kind: "link" },
      { id: "nav-tours", label: "Tours", href: "/tours/domestic", kind: "tours-dropdown" },
      { id: "nav-flights", label: "Flights", href: "/flights", kind: "link" },
      { id: "nav-hotels", label: "Hotels", href: "/hotels", kind: "link" },
    ],
    footerSummary:
      "Thoughtfully paced journeys, stays, and flights tailored around what you love.",
    footerColumns: [
      {
        heading: "Travel services",
        links: [
          { label: "Curated packages", href: "/#packages" },
          { label: "Flight enquiries", href: "/flights" },
          { label: "Hotel stays", href: "/hotels" },
        ],
      },
    ],
    footerCtaHeading: "Plan with Solace",
    footerCtaBody:
      "Confirm dates, stays, and custom routes directly with our travel planners.",
    footerCtaPrimaryLabel: "Chat on WhatsApp",
    footerCtaFallbackLabel: "Browse itineraries",
    copyrightText: "Solace Tours and Travels. All rights reserved.",
    backToTopLabel: "Back to top",
    socialLinks: [],
    contact: { phoneDisplay: "", supportEmail: "", address: "" },
  },
  seo: {
    seoTitle: "Solace Tours and Travels | Find Your Peace",
    metaDescription: "Explore tours and plan flight and hotel enquiries with Solace.",
    ogTitle: "Solace Tours and Travels | Find Your Peace",
    ogDescription:
      "Thoughtfully paced journeys, stays, and flights tailored around what you love.",
    ogImageUrl: "/assets/alpine-lake.webp",
    noindex: false,
    nofollow: false,
    includeInSitemap: true,
  },
};

export const FALLBACK_COPY = {
  kind: "copy",
  key: "copy:ui",
  slug: "ui",
  title: "Shared Interface Copy",
  content: {
    schemaVersion: 1,
    finder: {
      destinationLabel: "Destination",
      destinationPlaceholder: "Where to?",
      fromDateLabel: "From",
      toDateLabel: "To",
      travellersLabel: "Travellers",
      searchButtonLabel: "Explore",
      emptyResultMessage:
        "No destinations match that search yet. Try clearing the filter or enquire directly.",
    },
    forms: {
      whatsappButtonLabel: "Open in WhatsApp",
      previewHeading: "Your WhatsApp enquiry draft",
      previewHelpText: "Review or adjust the note before opening WhatsApp.",
    },
    errors: {
      notFoundTitle: "Package unavailable",
      notFoundBody:
        "This page may have moved or the itinerary may no longer be available.",
      notFoundCta: "Explore destinations",
      errorTitle: "Please try again",
      errorBody:
        "We couldn’t load this page. Your connection or the catalogue service may be temporarily unavailable.",
      errorCta: "Retry",
    },
  },
};

export const FALLBACK_TEMPLATES = {
  "tour-category": {
    content: {
      templateType: "tour-category",
      eyebrow: "Destination collection",
      leadPrefix: "Destinations for",
      backLinkLabel: "Back to all packages",
      emptyStateTitle: "No packages published yet",
      emptyStateMessage: "Check back shortly or speak directly with our planners.",
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan a trip",
        enquiryIntro: "Share your preferences for transparent pricing.",
      },
    },
  },
  "tour-destination": {
    content: {
      templateType: "tour-destination",
      eyebrow: "Curated plans",
      leadPrefix: "",
      backLinkLabel: "All destinations",
      emptyStateTitle: "No plans match",
      emptyStateMessage: "Try adjusting the duration filter or message our planners.",
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan this journey",
        enquiryIntro:
          "Share your dates and preferences. A Solace planner confirms availability and transparent pricing.",
      },
    },
  },
  "tour-package": {
    content: {
      templateType: "tour-package",
      eyebrow: "Suggested Itinerary",
      leadPrefix: "",
      backLinkLabel: "Back to plans",
      emptyStateTitle: "Itinerary unavailable",
      emptyStateMessage: "This itinerary is currently unavailable.",
      showItineraryTimeline: true,
      showEnquirySidebar: true,
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan your trip",
        enquiryIntro:
          "Share your preferred dates and group size. Our planners confirm availability and pricing.",
      },
    },
  },
};

export const FALLBACK_PAGES = {
  home: {
    kind: "page",
    key: "page:home",
    slug: "home",
    title: "Home Page",
    content: { schemaVersion: 1, sections: [] },
    seo: {
      h1: "Find Your Peace",
      seoTitle: "Solace Tours and Travels | Find Your Peace",
      metaDescription: "Explore tours and plan flight and hotel enquiries with Solace.",
      canonicalUrl: "/",
      ogImageUrl: "/assets/alpine-lake.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  flights: {
    kind: "page",
    key: "page:flights",
    slug: "flights",
    title: "Flight Enquiries",
    content: { schemaVersion: 1, sections: [] },
    seo: {
      h1: "Flights for Your Next Journey",
      seoTitle: "Flight enquiries | Solace",
      metaDescription:
        "Share your route, dates and cabin preferences for tailored flight options with Solace.",
      canonicalUrl: "/flights",
      ogImageUrl: "/assets/flight.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  hotels: {
    kind: "page",
    key: "page:hotels",
    slug: "hotels",
    title: "Handpicked Stays",
    content: { schemaVersion: 1, sections: [] },
    seo: {
      h1: "Stays & Boutique Retreats",
      seoTitle: "Handpicked stays & hotels | Solace",
      metaDescription:
        "Discover lagoon villas, hillside sanctuaries, mountain lodges, and heritage palaces curated by Solace.",
      canonicalUrl: "/hotels",
      ogImageUrl: "/assets/stay.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
};
