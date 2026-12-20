import { z } from "../../validators/zod";
import { slugSchema, uuidSchema } from "../../validators/common";
import { CMS_DOCUMENT_KINDS, CMS_SECTION_TYPES } from "./types";

const UNSAFE_MARKUP_REGEX =
  /<\s*\/?\s*(script|iframe|object|embed|style|svg|form|meta|link)\b|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

export function assertNoUnsafeMarkup(
  value: unknown,
  path: string[] = [],
): string | null {
  if (typeof value === "string") {
    if (UNSAFE_MARKUP_REGEX.test(value)) {
      return `Unsafe HTML/script content rejected at ${path.join(".") || "field"}.`;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = assertNoUnsafeMarkup(value[i], [...path, String(i)]);
      if (err) return err;
    }
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const err = assertNoUnsafeMarkup(v, [...path, k]);
      if (err) return err;
    }
  }
  return null;
}

const safeText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !UNSAFE_MARKUP_REGEX.test(v), "Unsafe script or HTML markup is not allowed.");

const requiredSafeText = (max = 300) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !UNSAFE_MARKUP_REGEX.test(v), "Unsafe script or HTML markup is not allowed.");

export const safeHrefSchema = z
  .string()
  .trim()
  .max(400)
  .refine((value) => {
    if (!value) return true;
    if (UNSAFE_MARKUP_REGEX.test(value)) return false;
    if (value.startsWith("/") || value.startsWith("#")) return !value.startsWith("//");
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:" || parsed.protocol === "tel:";
    } catch {
      return false;
    }
  }, "Links must be relative paths (/...), hash links (#...), https://, http://, mailto:, or tel: URLs.");

export const safePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine(
    (v) => v.startsWith("/") && !v.startsWith("//") && !/[?#\s\\]/.test(v),
    "Path must begin with '/' and exclude query, hash, or whitespace.",
  );

export const RESERVED_CMS_PAGE_SLUGS = new Set([
  "admin",
  "api",
  "tours",
  "flights",
  "hotels",
  "travel-guides",
  "sitemap",
  "sitemap.xml",
  "robots",
  "robots.txt",
  "_next",
  "assets",
  "favicon.ico",
  "preview",
]);

export const BUILTIN_PAGE_SLUGS = new Set(["home", "flights", "hotels"]);

export const cmsImageSchema = z
  .object({
    mediaId: uuidSchema.nullable().optional(),
    url: safeHrefSchema.default(""),
    alt: safeText(240).default(""),
    focalX: z.number().min(0).max(1).default(0.5),
    focalY: z.number().min(0).max(1).default(0.5),
  })
  .strict();

const richTextSpanSchema = z
  .object({
    text: safeText(2000),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    href: safeHrefSchema.optional(),
  })
  .strict();

const richTextBlockSchema = z.discriminatedUnion("blockType", [
  z
    .object({
      blockType: z.literal("paragraph"),
      spans: z.array(richTextSpanSchema).min(1).max(30),
    })
    .strict(),
  z
    .object({
      blockType: z.literal("heading"),
      level: z.enum(["h2", "h3", "h4"]).default("h2"),
      text: requiredSafeText(200),
    })
    .strict(),
  z
    .object({
      blockType: z.literal("bulletList"),
      items: z.array(requiredSafeText(400)).min(1).max(20),
    })
    .strict(),
  z
    .object({
      blockType: z.literal("quote"),
      text: requiredSafeText(600),
      attribution: safeText(120).optional(),
    })
    .strict(),
]);

const heroPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    subheading: safeText(600).default(""),
    handwrittenNote: safeText(120).default(""),
    primaryCtaLabel: safeText(80).default(""),
    primaryCtaHref: safeHrefSchema.default("/#packages"),
    secondaryCtaLabel: safeText(80).default(""),
    secondaryCtaHref: safeHrefSchema.default(""),
    backLinkLabel: safeText(80).default(""),
    backLinkHref: safeHrefSchema.default("/"),
    backgroundImage: cmsImageSchema.optional(),
    variant: z.enum(["home", "service", "editorial"]).default("home"),
  })
  .strict();

const richTextPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: safeText(180).default(""),
    blocks: z.array(richTextBlockSchema).max(40).default([]),
    align: z.enum(["left", "center"]).default("left"),
  })
  .strict();

const imageTextPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    lead: safeText(800).default(""),
    photoCaption: safeText(140).default(""),
    layout: z.enum(["image-left", "image-right"]).default("image-left"),
    image: cmsImageSchema.optional(),
    highlights: z
      .array(
        z
          .object({
            emblem: safeText(40).default("compass"),
            title: requiredSafeText(120),
            description: requiredSafeText(400),
          })
          .strict(),
      )
      .max(12)
      .default([]),
    ctaLabel: safeText(80).default(""),
    ctaHref: safeHrefSchema.default(""),
  })
  .strict();

const destinationGridPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    note: safeText(200).default(""),
    emptyState: safeText(240).default("No destinations are currently published."),
    destinationSlugs: z.array(slugSchema).max(24).default([]),
    showDurationFilter: z.boolean().default(true),
    clearFilterLabel: safeText(80).default("Show all destinations"),
  })
  .strict();

const tourGridPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    note: safeText(200).default(""),
    viewAllLabel: safeText(80).default("View all packages"),
    viewAllHref: safeHrefSchema.default("/tours/domestic"),
    emptyState: safeText(240).default("No curated itineraries match right now."),
    mode: z.enum(["categories", "packages", "spotlight"]).default("categories"),
    categorySlugs: z.array(slugSchema).max(12).default([]),
    packageSlugs: z.array(slugSchema).max(24).default([]),
    cards: z
      .array(
        z
          .object({
            badge: requiredSafeText(60),
            emblem: safeText(40).default("compass"),
            title: requiredSafeText(120),
            description: requiredSafeText(360),
            ctaLabel: requiredSafeText(80),
            href: safeHrefSchema,
            tone: z.enum(["light", "dark"]).default("light"),
            image: cmsImageSchema.optional(),
          })
          .strict(),
      )
      .max(6)
      .default([]),
  })
  .strict();

const testimonialsPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    autoScroll: z.boolean().default(true),
    items: z
      .array(
        z
          .object({
            quote: requiredSafeText(500),
            author: requiredSafeText(100),
            trip: requiredSafeText(100),
          })
          .strict(),
      )
      .max(20)
      .default([]),
  })
  .strict();

const faqPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    lead: safeText(400).default(""),
    items: z
      .array(
        z
          .object({
            question: requiredSafeText(220),
            answer: requiredSafeText(1200),
          })
          .strict(),
      )
      .max(24)
      .default([]),
  })
  .strict();

const galleryPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    columns: z.number().int().min(2).max(4).default(3),
    items: z
      .array(
        z
          .object({
            image: cmsImageSchema,
            caption: safeText(180).default(""),
          })
          .strict(),
      )
      .max(24)
      .default([]),
  })
  .strict();

const statisticsPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    note: safeText(200).default(""),
    tone: z.enum(["dark", "light"]).default("dark"),
    items: z
      .array(
        z
          .object({
            metric: requiredSafeText(40),
            tag: safeText(80).default(""),
            emblem: safeText(40).default("compass"),
            title: requiredSafeText(140),
            description: requiredSafeText(400),
          })
          .strict(),
      )
      .max(8)
      .default([]),
  })
  .strict();

const enquiryFormPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(160),
    lead: safeText(400).default(""),
    service: z.enum(["tour", "flight", "hotel"]).default("tour"),
    submitLabel: safeText(80).default("Prepare WhatsApp message"),
    helperText: safeText(400).default(
      "Share your preferences. Solace will confirm pricing and availability.",
    ),
    footnote: safeText(300).default(""),
  })
  .strict();

const callToActionPropsSchema = z
  .object({
    eyebrow: safeText(140).default(""),
    heading: requiredSafeText(180),
    copy: safeText(600).default(""),
    primaryCtaLabel: safeText(80).default("Plan via WhatsApp"),
    primaryCtaHref: safeHrefSchema.default(""),
    secondaryCtaLabel: safeText(80).default(""),
    secondaryCtaHref: safeHrefSchema.default(""),
    backgroundImage: cmsImageSchema.optional(),
  })
  .strict();

const SECTION_PROPS_MAP = {
  hero: heroPropsSchema,
  richText: richTextPropsSchema,
  imageText: imageTextPropsSchema,
  destinationGrid: destinationGridPropsSchema,
  tourGrid: tourGridPropsSchema,
  testimonials: testimonialsPropsSchema,
  faq: faqPropsSchema,
  gallery: galleryPropsSchema,
  statistics: statisticsPropsSchema,
  enquiryForm: enquiryFormPropsSchema,
  callToAction: callToActionPropsSchema,
} as const;

export const cmsSectionSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    type: z.enum(CMS_SECTION_TYPES),
    hidden: z.boolean().default(false),
    props: z.record(z.string(), z.unknown()),
  })
  .strict()
  .superRefine((section, ctx) => {
    const validator = SECTION_PROPS_MAP[section.type];
    const res = validator.safeParse(section.props);
    if (!res.success) {
      for (const issue of res.error.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["props", ...issue.path],
          message: issue.message,
        });
      }
    }
    const unsafe = assertNoUnsafeMarkup(section.props, ["props"]);
    if (unsafe) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["props"],
        message: unsafe,
      });
    }
  });

export const cmsSeoSchema = z
  .object({
    h1: safeText(180).default(""),
    seoTitle: safeText(160).default(""),
    metaDescription: safeText(320).default(""),
    canonicalUrl: z
      .string()
      .trim()
      .max(400)
      .default("")
      .refine((value) => {
        if (!value) return true;
        if (UNSAFE_MARKUP_REGEX.test(value)) return false;
        if (value.startsWith("/")) return !value.startsWith("//");
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      }, "Canonical URL must be empty, a relative '/' path, or a valid HTTP(S) URL."),
    ogTitle: safeText(160).default(""),
    ogDescription: safeText(320).default(""),
    ogImageMediaId: uuidSchema.nullable().optional(),
    ogImageUrl: safeHrefSchema.default(""),
    noindex: z.boolean().default(false),
    nofollow: z.boolean().default(false),
    includeInSitemap: z.boolean().default(true),
    structuredData: z
      .object({
        schemaType: z
          .enum([
            "WebPage",
            "TravelAgency",
            "TouristTrip",
            "FAQPage",
            "CollectionPage",
          ])
          .default("WebPage"),
        organizationName: safeText(140).default("Solace Tours and Travels"),
        areaServed: safeText(160).default(""),
        priceRange: safeText(60).default(""),
        telephone: safeText(40).default(""),
        sameAs: z
          .array(
            z
              .string()
              .trim()
              .url()
              .refine((u) => u.startsWith("https://"), "Must be HTTPS URL."),
          )
          .max(10)
          .default([]),
      })
      .strict()
      .optional(),
  })
  .strict();

export const cmsPageContentSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(10).default(1),
    sections: z.array(cmsSectionSchema).max(40),
  })
  .strict();

export const cmsTemplateContentSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(10).default(1),
    templateType: z.enum(["tour-category", "tour-destination", "tour-package"]),
    eyebrow: safeText(120).default(""),
    leadPrefix: safeText(300).default(""),
    backLinkLabel: safeText(80).default("Back"),
    emptyStateTitle: safeText(140).default(""),
    emptyStateMessage: safeText(320).default(""),
    showRelatedPromotions: z.boolean().default(true),
    showItineraryTimeline: z.boolean().default(true),
    showEnquirySidebar: z.boolean().default(true),
    designTokens: z
      .object({
        defaultTheme: z
          .enum(["solace", "alpine", "lagoon", "terracotta", "heritage"])
          .default("solace"),
        accentTone: z.enum(["forest", "bronze", "ocean", "clay"]).default("forest"),
        cardRadius: z.enum(["18px", "22px", "26px"]).default("22px"),
      })
      .strict()
      .default({
        defaultTheme: "solace",
        accentTone: "forest",
        cardRadius: "22px",
      }),
    sectionOrder: z
      .array(
        z.enum([
          "hero",
          "cards",
          "itinerary",
          "inclusions",
          "enquiry",
          "editorial",
        ]),
      )
      .min(1)
      .max(10)
      .default(["hero", "cards", "itinerary", "inclusions", "enquiry"]),
    labels: z
      .object({
        itineraryHeading: safeText(120).default("Day-by-day itinerary"),
        inclusionsHeading: safeText(120).default("What’s included"),
        exclusionsHeading: safeText(120).default("What’s excluded"),
        enquiryHeading: safeText(120).default("Plan this journey"),
        enquiryIntro: safeText(300).default(
          "Share your dates and preferences. A Solace planner confirms availability and transparent pricing.",
        ),
      })
      .strict()
      .default({
        itineraryHeading: "Day-by-day itinerary",
        inclusionsHeading: "What’s included",
        exclusionsHeading: "What’s excluded",
        enquiryHeading: "Plan this journey",
        enquiryIntro:
          "Share your dates and preferences. A Solace planner confirms availability and transparent pricing.",
      }),
  })
  .strict();

const menuItemSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    label: requiredSafeText(60),
    href: safeHrefSchema,
    kind: z.enum(["link", "tours-dropdown"]).default("link"),
  })
  .strict();

const footerColumnSchema = z
  .object({
    heading: requiredSafeText(80),
    links: z
      .array(
        z
          .object({
            label: requiredSafeText(80),
            href: safeHrefSchema,
          })
          .strict(),
      )
      .max(12),
  })
  .strict();

export const cmsAppearanceContentSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(10).default(1),
    brandName: requiredSafeText(100),
    brandTagline: safeText(100).default("Find Your Peace"),
    logoMediaId: uuidSchema.nullable().optional(),
    logoUrl: safeHrefSchema.default("/assets/icons/logo.webp"),
    logoTextMediaId: uuidSchema.nullable().optional(),
    logoTextUrl: safeHrefSchema.default("/assets/icons/logo-text.webp"),
    headerCtaLabel: safeText(60).default("Plan with Solace"),
    headerUnavailableLabel: safeText(60).default("WhatsApp unavailable"),
    navItems: z.array(menuItemSchema).max(10),
    footerSummary: safeText(320).default(""),
    footerColumns: z.array(footerColumnSchema).max(4),
    footerCtaHeading: safeText(100).default("Plan with Solace"),
    footerCtaBody: safeText(300).default(""),
    footerCtaPrimaryLabel: safeText(80).default("Chat on WhatsApp"),
    footerCtaFallbackLabel: safeText(80).default("Browse itineraries"),
    copyrightText: safeText(160).default("Solace Tours and Travels. All rights reserved."),
    backToTopLabel: safeText(40).default("Back to top"),
    socialLinks: z
      .array(
        z
          .object({
            label: requiredSafeText(40),
            url: safeHrefSchema,
          })
          .strict(),
      )
      .max(8)
      .default([]),
    contact: z
      .object({
        phoneDisplay: safeText(40).default(""),
        supportEmail: safeText(120).default(""),
        address: safeText(240).default(""),
      })
      .strict()
      .default({ phoneDisplay: "", supportEmail: "", address: "" }),
  })
  .strict();

export const cmsCopyContentSchema = z
  .object({
    schemaVersion: z.number().int().min(1).max(10).default(1),
    finder: z
      .object({
        destinationLabel: safeText(60).default("Destination"),
        destinationPlaceholder: safeText(80).default("Where to?"),
        fromDateLabel: safeText(60).default("From"),
        toDateLabel: safeText(60).default("To"),
        travellersLabel: safeText(60).default("Travellers"),
        searchButtonLabel: safeText(60).default("Explore"),
        emptyResultMessage: safeText(240).default(
          "No destinations match that search yet. Try clearing the filter or enquire directly.",
        ),
      })
      .strict(),
    forms: z
      .object({
        whatsappButtonLabel: safeText(80).default("Open in WhatsApp"),
        previewHeading: safeText(120).default("Your WhatsApp enquiry draft"),
        previewHelpText: safeText(300).default(
          "Review or adjust the note before opening WhatsApp.",
        ),
      })
      .strict(),
    errors: z
      .object({
        notFoundTitle: safeText(120).default("Package unavailable"),
        notFoundBody: safeText(300).default(
          "This page may have moved or the itinerary may no longer be available.",
        ),
        notFoundCta: safeText(60).default("Explore destinations"),
        errorTitle: safeText(120).default("Please try again"),
        errorBody: safeText(300).default(
          "We couldn’t load this page. Your connection or the catalogue service may be temporarily unavailable.",
        ),
        errorCta: safeText(40).default("Retry"),
      })
      .strict(),
  })
  .strict();

export const createCmsPageSchema = z
  .object({
    slug: slugSchema.refine(
      (slug) => !RESERVED_CMS_PAGE_SLUGS.has(slug),
      "This slug is reserved by the application and cannot be used for a custom CMS page.",
    ),
    title: requiredSafeText(160),
    content: cmsPageContentSchema.optional(),
    seo: cmsSeoSchema.optional(),
    summary: safeText(240).default("Created page"),
  })
  .strict();

export const updateCmsDocumentSchema = z
  .object({
    version: z.number().int().min(1),
    title: requiredSafeText(160),
    slug: slugSchema.optional(),
    createRedirectOnSlugChange: z.boolean().default(true),
    content: z.record(z.string(), z.unknown()),
    seo: cmsSeoSchema.optional(),
    summary: safeText(240).default("Draft saved"),
  })
  .strict();

export const publishCmsDocumentSchema = z
  .object({
    version: z.number().int().min(1),
    revisionId: uuidSchema.optional(),
  })
  .strict();

export const restoreCmsRevisionSchema = z
  .object({
    version: z.number().int().min(1),
    revisionId: uuidSchema,
    summary: safeText(240).default(""),
  })
  .strict();

export const createRedirectSchema = z
  .object({
    fromPath: safePathSchema.refine(
      (p) =>
        p !== "/" &&
        !p.startsWith("/admin") &&
        !p.startsWith("/api") &&
        !p.startsWith("/_next"),
      "System routes (/admin, /api, /_next, /) cannot be redirected.",
    ),
    toPath: safeHrefSchema.refine((p) => Boolean(p), "Target destination is required."),
    statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.fromPath === data.toPath) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toPath"],
        message: "Redirect cannot point to itself.",
      });
    }
  });

export const cmsListQuerySchema = z.object({
  kind: z.enum(CMS_DOCUMENT_KINDS).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
});

export function validateContentByKind(
  kind: (typeof CMS_DOCUMENT_KINDS)[number],
  content: unknown,
) {
  const unsafe = assertNoUnsafeMarkup(content, ["content"]);
  if (unsafe) {
    throw new Error(unsafe);
  }
  switch (kind) {
    case "page":
      return cmsPageContentSchema.parse(content);
    case "template":
      return cmsTemplateContentSchema.parse(content);
    case "appearance":
      return cmsAppearanceContentSchema.parse(content);
    case "copy":
      return cmsCopyContentSchema.parse(content);
  }
}

export function extractMediaReferencesFromJson(
  value: unknown,
  pathPrefix = "content",
): Array<{ mediaId: string; fieldPath: string }> {
  const refs: Array<{ mediaId: string; fieldPath: string }> = [];
  const uuidTest =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function walk(node: unknown, path: string) {
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) {
        const nextPath = `${path}.${k}`;
        if (
          (k === "mediaId" ||
            k === "ogImageMediaId" ||
            k === "logoMediaId" ||
            k === "logoTextMediaId" ||
            k === "coverImageId") &&
          typeof v === "string" &&
          uuidTest.test(v)
        ) {
          refs.push({ mediaId: v, fieldPath: nextPath });
        } else {
          walk(v, nextPath);
        }
      }
    }
  }

  walk(value, pathPrefix);
  return refs;
}
