export interface CmsSeedDefinition {
  id: string;
  revisionId: string;
  kind: "page" | "template" | "appearance" | "copy";
  key: string;
  slug: string;
  title: string;
  content: Record<string, unknown>;
  seo: Record<string, unknown>;
}

export const CMS_SEED_DOCUMENTS: CmsSeedDefinition[] = [
  {
    id: "77777777-7777-4777-8777-777777770001",
    revisionId: "88888888-8888-4888-8888-888888880001",
    kind: "page",
    key: "page:home",
    slug: "home",
    title: "Home Page",
    content: {
      schemaVersion: 1,
      sections: [
        {
          id: "home-hero",
          type: "hero",
          hidden: false,
          props: {
            eyebrow: "Welcome to Solace Tours and Travels",
            heading: "Find Your Peace",
            subheading:
              "Tell us where you’d like to go. We’ll plan the days around what you love.",
            handwrittenNote: "Travel more.\nWorry less.",
            primaryCtaLabel: "Plan via WhatsApp",
            primaryCtaHref: "/#packages",
            secondaryCtaLabel: "",
            secondaryCtaHref: "",
            backLinkLabel: "",
            backLinkHref: "/",
            backgroundImage: {
              mediaId: null,
              url: "/assets/alpine-lake.webp",
              alt: "Alpine mountain lake landscape",
              focalX: 0.5,
              focalY: 0.5,
            },
            variant: "home",
          },
        },
        {
          id: "home-destinations",
          type: "destinationGrid",
          hidden: false,
          props: {
            eyebrow: "Popular destinations",
            heading: "Destinations Worth Returning To",
            note: "",
            emptyState:
              "No destinations match that search yet. Try clearing the filter or enquire directly.",
            destinationSlugs: [],
            showDurationFilter: true,
            clearFilterLabel: "Show all destinations",
          },
        },
        {
          id: "home-journeys",
          type: "tourGrid",
          hidden: false,
          props: {
            eyebrow: "Travel styles",
            heading: "Choose Your Perfect Journey",
            note: "Thoughtful ways to travel well.",
            viewAllLabel: "View all packages",
            viewAllHref: "/tours/domestic",
            emptyState: "No tour collections are currently published.",
            mode: "categories",
            categorySlugs: [],
            packageSlugs: [],
            cards: [],
          },
        },
        {
          id: "home-spotlight",
          type: "tourGrid",
          hidden: false,
          props: {
            eyebrow: "Tailored reservations",
            heading: "Looking for flights or a handpicked stay?",
            note: "",
            viewAllLabel: "",
            viewAllHref: "/flights",
            emptyState: "",
            mode: "spotlight",
            categorySlugs: [],
            packageSlugs: [],
            cards: [
              {
                badge: "Flights",
                emblem: "flights",
                title: "Flexible Flight Routes",
                description:
                  "Round-trip, one-way, or multi-city fares timed cleanly to your itinerary—without juggling dozens of tabs.",
                ctaLabel: "Plan a flight",
                href: "/flights",
                tone: "light",
                image: {
                  mediaId: null,
                  url: "/assets/flight.webp",
                  alt: "Wing view above clouds at sunset",
                  focalX: 0.5,
                  focalY: 0.5,
                },
              },
              {
                badge: "Stays",
                emblem: "stays",
                title: "Handpicked Stays",
                description:
                  "Boutique retreats, mountain lodges, and lagoon villas chosen for quiet comfort and thoughtful locations.",
                ctaLabel: "Explore stays",
                href: "/hotels",
                tone: "dark",
                image: {
                  mediaId: null,
                  url: "/assets/stay.webp",
                  alt: "Timber villa overlooking a calm pool and sea",
                  focalX: 0.5,
                  focalY: 0.5,
                },
              },
            ],
          },
        },
        {
          id: "home-process",
          type: "statistics",
          hidden: false,
          props: {
            eyebrow: "How it works",
            heading: "From first thought to boarding pass",
            note: "Three calm steps, zero noise.",
            tone: "dark",
            items: [
              {
                metric: "01",
                tag: "Initial brief",
                emblem: "brief",
                title: "Share your dates & pace",
                description:
                  "Tell us where you’d like to go, who’s travelling, and how unhurried or active you want each day to feel.",
              },
              {
                metric: "02",
                tag: "Tailored draft",
                emblem: "route",
                title: "Receive a tailored route",
                description:
                  "Our planners shape a day-by-day itinerary with handpicked stays, transfers, and flight options.",
              },
              {
                metric: "03",
                tag: "Dedicated care",
                emblem: "planner",
                title: "Travel with dedicated support",
                description:
                  "Confirm only what fits. From pre-departure checks to on-trip assistance, we stay one message away.",
              },
            ],
          },
        },
        {
          id: "home-philosophy",
          type: "imageText",
          hidden: false,
          props: {
            eyebrow: "Why Solace",
            heading: "Travel without the noise",
            lead: "We plan fewer, better days—leaving room for slow mornings, local discoveries, and calm logistics handled quietly behind the scenes.",
            photoCaption: "Unhurried by design.",
            layout: "image-left",
            image: {
              mediaId: null,
              url: "/assets/coastal-walk.webp",
              alt: "Travellers walking a coastal trail",
              focalX: 0.5,
              focalY: 0.5,
            },
            highlights: [
              {
                emblem: "pacing",
                title: "Unhurried pacing",
                description:
                  "Breathing room built into every day so you actually experience where you are.",
              },
              {
                emblem: "quotes",
                title: "Transparent quotes",
                description:
                  "Clear inclusions, exclusions, and timelines shared upfront before you confirm.",
              },
              {
                emblem: "stays",
                title: "Handpicked stays",
                description:
                  "Quiet retreats, mountain lodges, and boutique hotels vetted for comfort.",
              },
              {
                emblem: "planner",
                title: "Direct planner access",
                description:
                  "Speak with a real travel specialist on WhatsApp—never a ticket queue.",
              },
            ],
            ctaLabel: "",
            ctaHref: "",
          },
        },
        {
          id: "home-testimonials",
          type: "testimonials",
          hidden: false,
          props: {
            eyebrow: "Traveler notes",
            heading: "Words from recent journeys",
            autoScroll: true,
            items: [
              {
                quote:
                  "Sikkim unfolded at the gentlest pace. Every monastery stop and mountain transfer felt effortless from day one.",
                author: "Ananya & Rohan M.",
                trip: "Sikkim · 5 Days",
              },
              {
                quote:
                  "We wanted quiet mornings in Ubud without packed bus schedules. Solace understood our pace on the very first call.",
                author: "Meera K.",
                trip: "Bali · 5 Days",
              },
              {
                quote:
                  "London to Milan over twelve days could have felt exhausting, yet every train and hotel transition was seamless.",
                author: "Vikram S.",
                trip: "Grand Europe · 12 Days",
              },
              {
                quote:
                  "Having one planner handle our Maldives lagoon stay and connecting flights saved us weeks of back-and-forth.",
                author: "Nadia & Kabir T.",
                trip: "Maldives · 4 Days",
              },
              {
                quote:
                  "Transparent options, no pushy upsells, and thoughtful local recommendations we would never have found alone.",
                author: "Siddharth P.",
                trip: "Europe Highlights · 7 Days",
              },
            ],
          },
        },
        {
          id: "home-faq",
          type: "faq",
          hidden: false,
          props: {
            eyebrow: "Common questions",
            heading: "Before you enquire",
            lead: "Everything you need to know about how Solace tailors routes, stays, and bookings.",
            items: [
              {
                question: "Can I customize an existing itinerary?",
                answer:
                  "Yes. Every itinerary on Solace is a starting point—we adjust trip duration, hotel category, pace, and excursions around your dates.",
              },
              {
                question: "Are flights and visas included in tour packages?",
                answer:
                  "Tour outlines cover suggested daily routes and stay preferences. Flights, travel insurance, and visa assistance can be quoted together when you enquire.",
              },
              {
                question: "How do quotes and availability confirmation work?",
                answer:
                  "Once you submit an enquiry on WhatsApp, a planner checks live room and route availability and shares a transparent breakdown before any booking.",
              },
              {
                question: "How far in advance should I plan my trip?",
                answer:
                  "For international routes and peak seasons, 6–10 weeks ahead gives the best stay selection, though we also accommodate shorter-notice domestic escapes.",
              },
              {
                question: "Can Solace arrange hotels or flights separately?",
                answer:
                  "Yes. You can use our dedicated Flights and Hotels enquiry pages anytime if you only need airfare options or a handpicked stay.",
              },
            ],
          },
        },
        {
          id: "home-cta",
          type: "callToAction",
          hidden: false,
          props: {
            eyebrow: "Custom trip enquiry",
            heading: "Have another destination in mind?",
            copy: "Tell us where you’re dreaming of going—we’ll shape a custom route from scratch around your dates and travel style.",
            primaryCtaLabel: "Plan via WhatsApp",
            primaryCtaHref: "",
            secondaryCtaLabel: "Enquire about stays",
            secondaryCtaHref: "/hotels",
            backgroundImage: {
              mediaId: null,
              url: "/assets/sunset.webp",
              alt: "Golden hour horizon",
              focalX: 0.5,
              focalY: 0.5,
            },
          },
        },
      ],
    },
    seo: {
      h1: "Find Your Peace",
      seoTitle: "Solace Tours and Travels | Find Your Peace",
      metaDescription:
        "Explore thoughtfully paced domestic, international, honeymoon, group, and family tours plus tailored flight and hotel enquiries with Solace.",
      canonicalUrl: "/",
      ogTitle: "Solace Tours and Travels | Find Your Peace",
      ogDescription:
        "Thoughtfully paced journeys, stays, and flights tailored around what you love.",
      ogImageMediaId: null,
      ogImageUrl: "/assets/alpine-lake.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
      structuredData: {
        schemaType: "TravelAgency",
        organizationName: "Solace Tours and Travels",
        areaServed: "India and International",
        priceRange: "$$",
        telephone: "",
        sameAs: [],
      },
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770002",
    revisionId: "88888888-8888-4888-8888-888888880002",
    kind: "page",
    key: "page:flights",
    slug: "flights",
    title: "Flight Enquiries",
    content: {
      schemaVersion: 1,
      sections: [
        {
          id: "flights-hero",
          type: "hero",
          hidden: false,
          props: {
            eyebrow: "Solace Air Concierge",
            heading: "Flights for Your Next Journey",
            subheading:
              "Share your route, dates and cabin preference. We handle layover pacing, baggage clarity and seamless arrival timing.",
            handwrittenNote: "Arrive rested,\nnot rushed.",
            primaryCtaLabel: "",
            primaryCtaHref: "",
            secondaryCtaLabel: "",
            secondaryCtaHref: "",
            backLinkLabel: "← Back to home",
            backLinkHref: "/",
            backgroundImage: {
              mediaId: null,
              url: "/assets/flight.webp",
              alt: "Wing view above golden sunset clouds from an aircraft window",
              focalX: 0.5,
              focalY: 0.5,
            },
            variant: "service",
          },
        },
        {
          id: "flights-approach",
          type: "imageText",
          hidden: false,
          props: {
            eyebrow: "Why enquire with Solace",
            heading: "Choose how you fly",
            lead: "Share your preferred cabin class and let our specialists filter sensible layovers and clear fare rules.",
            photoCaption: "",
            layout: "image-left",
            highlights: [
              {
                emblem: "route",
                title: "Sensible layovers",
                description:
                  "We filter out tight terminal sprints and awkward 2 a.m. transits in favour of human-paced schedules.",
              },
              {
                emblem: "quotes",
                title: "Upfront fare rules",
                description:
                  "Change fees, cancellation terms and baggage weights are laid out plainly before you confirm.",
              },
              {
                emblem: "stays",
                title: "Timed to your stay",
                description:
                  "Arrivals and departures are matched to resort transfers, mountain roads and hotel check-in windows.",
              },
            ],
            ctaLabel: "",
            ctaHref: "",
          },
        },
        {
          id: "flights-enquiry",
          type: "enquiryForm",
          hidden: false,
          props: {
            eyebrow: "Flight Dispatch",
            heading: "Plan your flight",
            lead: "Share your preferences. Solace will confirm pricing and availability.",
            service: "flight",
            submitLabel: "Prepare WhatsApp message",
            helperText:
              "Prefer a multi-city route or connecting stay? Explore full itineraries.",
            footnote: "Need a complete package? Explore tours",
          },
        },
      ],
    },
    seo: {
      h1: "Flights for Your Next Journey",
      seoTitle: "Flight enquiries | Solace",
      metaDescription:
        "Share your route, dates and cabin preferences for tailored flight options with Solace.",
      canonicalUrl: "/flights",
      ogTitle: "Flight enquiries | Solace Tours and Travels",
      ogDescription:
        "Share your route, dates and cabin preferences for tailored flight options with Solace.",
      ogImageMediaId: null,
      ogImageUrl: "/assets/flight.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
      structuredData: {
        schemaType: "WebPage",
        organizationName: "Solace Tours and Travels",
        areaServed: "Global",
        priceRange: "",
        telephone: "",
        sameAs: [],
      },
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770003",
    revisionId: "88888888-8888-4888-8888-888888880003",
    kind: "page",
    key: "page:hotels",
    slug: "hotels",
    title: "Hotel Enquiries",
    content: {
      schemaVersion: 1,
      sections: [
        {
          id: "hotels-hero",
          type: "hero",
          hidden: false,
          props: {
            eyebrow: "Solace Stays Curation",
            heading: "Find Your Place to Unwind",
            subheading:
              "Tell us where you’re heading, who’s travelling and the kind of atmosphere you want—we shortlist quiet stays with real character.",
            handwrittenNote: "Wake up where\nyou want to be.",
            primaryCtaLabel: "",
            primaryCtaHref: "",
            secondaryCtaLabel: "",
            secondaryCtaHref: "",
            backLinkLabel: "← Back to home",
            backLinkHref: "/",
            backgroundImage: {
              mediaId: null,
              url: "/assets/stay.webp",
              alt: "Open-air timber villa beside a calm infinity pool overlooking the sea",
              focalX: 0.5,
              focalY: 0.5,
            },
            variant: "service",
          },
        },
        {
          id: "hotels-standards",
          type: "imageText",
          hidden: false,
          props: {
            eyebrow: "What we look for",
            heading: "Pick the feeling of your stay",
            lead: "Select an atmosphere to prefill your enquiry, or write your own vision in the folio.",
            photoCaption: "",
            layout: "image-left",
            highlights: [
              {
                emblem: "orientation",
                title: "Room orientation & quiet",
                description:
                  "We request away-from-lift rooms, courtyard or terrace aspects and natural morning light wherever available.",
              },
              {
                emblem: "quotes",
                title: "Thoughtful inclusions",
                description:
                  "Breakfast options, airport transfers and flexible check-in or late check-out requests are confirmed upfront.",
              },
              {
                emblem: "domestic",
                title: "Vetted neighbourhoods",
                description:
                  "Every stay is chosen for how it feels to step outside—safe, walkable streets rather than isolated highways.",
              },
            ],
            ctaLabel: "",
            ctaHref: "",
          },
        },
        {
          id: "hotels-enquiry",
          type: "enquiryForm",
          hidden: false,
          props: {
            eyebrow: "Guest Folio",
            heading: "Plan your stay",
            lead: "Tell us your destination and room preferences—our team shortlists stays tailored to your pace.",
            service: "hotel",
            submitLabel: "Prepare WhatsApp message",
            helperText:
              "Want flights and curated sightseeing bundled? Explore full tours.",
            footnote: "Looking for flights too? Explore flight concierge",
          },
        },
      ],
    },
    seo: {
      h1: "Find Your Place to Unwind",
      seoTitle: "Hotel enquiries | Solace",
      metaDescription:
        "Tell us where you’re heading, who’s travelling and the kind of stay you have in mind.",
      canonicalUrl: "/hotels",
      ogTitle: "Hotel enquiries | Solace Tours and Travels",
      ogDescription:
        "Tell us where you’re heading, who’s travelling and the kind of stay you have in mind.",
      ogImageMediaId: null,
      ogImageUrl: "/assets/stay.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
      structuredData: {
        schemaType: "WebPage",
        organizationName: "Solace Tours and Travels",
        areaServed: "Global",
        priceRange: "",
        telephone: "",
        sameAs: [],
      },
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770011",
    revisionId: "88888888-8888-4888-8888-888888880011",
    kind: "template",
    key: "template:tour-category",
    slug: "tour-category",
    title: "Tour Category Template",
    content: {
      schemaVersion: 1,
      templateType: "tour-category",
      eyebrow: "Tour Collection",
      leadPrefix: "Choose a destination and find an itinerary to discuss with Solace.",
      backLinkLabel: "← Home",
      emptyStateTitle: "No destinations available",
      emptyStateMessage: "No destinations are currently available in this category.",
      showRelatedPromotions: true,
      showItineraryTimeline: false,
      showEnquirySidebar: false,
      designTokens: {
        defaultTheme: "solace",
        accentTone: "forest",
        cardRadius: "22px",
      },
      sectionOrder: ["hero", "cards"],
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan this journey",
        enquiryIntro:
          "Share your dates and preferences. A Solace planner confirms availability and transparent pricing.",
      },
    },
    seo: {
      h1: "",
      seoTitle: "",
      metaDescription: "Explore curated destinations and suggested itineraries with Solace.",
      canonicalUrl: "",
      ogTitle: "",
      ogDescription: "",
      ogImageMediaId: null,
      ogImageUrl: "",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770012",
    revisionId: "88888888-8888-4888-8888-888888880012",
    kind: "template",
    key: "template:tour-destination",
    slug: "tour-destination",
    title: "Destination Plans Template",
    content: {
      schemaVersion: 1,
      templateType: "tour-destination",
      eyebrow: "Destination Plans",
      leadPrefix: "",
      backLinkLabel: "← All destinations",
      emptyStateTitle: "No itineraries available",
      emptyStateMessage: "No itineraries are currently available.",
      showRelatedPromotions: true,
      showItineraryTimeline: false,
      showEnquirySidebar: false,
      designTokens: {
        defaultTheme: "solace",
        accentTone: "forest",
        cardRadius: "22px",
      },
      sectionOrder: ["hero", "cards"],
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan this journey",
        enquiryIntro:
          "Share your dates and preferences. A Solace planner confirms availability and transparent pricing.",
      },
    },
    seo: {
      h1: "",
      seoTitle: "",
      metaDescription: "",
      canonicalUrl: "",
      ogTitle: "",
      ogDescription: "",
      ogImageMediaId: null,
      ogImageUrl: "",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770013",
    revisionId: "88888888-8888-4888-8888-888888880013",
    kind: "template",
    key: "template:tour-package",
    slug: "tour-package",
    title: "Tour Package Detail Template",
    content: {
      schemaVersion: 1,
      templateType: "tour-package",
      eyebrow: "Suggested Itinerary",
      leadPrefix: "",
      backLinkLabel: "Back to plans",
      emptyStateTitle: "Itinerary unavailable",
      emptyStateMessage: "This itinerary is currently unavailable.",
      showRelatedPromotions: false,
      showItineraryTimeline: true,
      showEnquirySidebar: true,
      designTokens: {
        defaultTheme: "solace",
        accentTone: "forest",
        cardRadius: "22px",
      },
      sectionOrder: ["hero", "itinerary", "inclusions", "enquiry"],
      labels: {
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan your trip",
        enquiryIntro:
          "Share your preferred dates and group size. Our planners confirm availability and pricing.",
      },
    },
    seo: {
      h1: "",
      seoTitle: "",
      metaDescription: "",
      canonicalUrl: "",
      ogTitle: "",
      ogDescription: "",
      ogImageMediaId: null,
      ogImageUrl: "",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770021",
    revisionId: "88888888-8888-4888-8888-888888880021",
    kind: "appearance",
    key: "appearance:global",
    slug: "global",
    title: "Global Site Appearance & Navigation",
    content: {
      schemaVersion: 1,
      brandName: "Solace Tours and Travels",
      brandTagline: "Find Your Peace",
      logoMediaId: null,
      logoUrl: "/assets/icons/logo.webp",
      logoTextMediaId: null,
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
      contact: {
        phoneDisplay: "",
        supportEmail: "",
        address: "",
      },
    },
    seo: {
      h1: "",
      seoTitle: "Solace Tours and Travels | Find Your Peace",
      metaDescription: "Explore tours and plan flight and hotel enquiries with Solace.",
      canonicalUrl: "",
      ogTitle: "Solace Tours and Travels | Find Your Peace",
      ogDescription:
        "Thoughtfully paced journeys, stays, and flights tailored around what you love.",
      ogImageMediaId: null,
      ogImageUrl: "/assets/alpine-lake.webp",
      noindex: false,
      nofollow: false,
      includeInSitemap: true,
    },
  },
  {
    id: "77777777-7777-4777-8777-777777770031",
    revisionId: "88888888-8888-4888-8888-888888880031",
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
    seo: {
      h1: "",
      seoTitle: "",
      metaDescription: "",
      canonicalUrl: "",
      ogTitle: "",
      ogDescription: "",
      ogImageMediaId: null,
      ogImageUrl: "",
      noindex: true,
      nofollow: true,
      includeInSitemap: false,
    },
  },
];

export function getDefaultCmsByKey(key: string): CmsSeedDefinition | null {
  return CMS_SEED_DOCUMENTS.find((item) => item.key === key) ?? null;
}

export function getDefaultCmsBundle() {
  const pages = CMS_SEED_DOCUMENTS.filter((d) => d.kind === "page");
  const templates = CMS_SEED_DOCUMENTS.filter((d) => d.kind === "template");
  const appearance = CMS_SEED_DOCUMENTS.find((d) => d.kind === "appearance");
  const copy = CMS_SEED_DOCUMENTS.find((d) => d.kind === "copy");
  return { pages, templates, appearance, copy };
}
