export const CMS_DOCUMENT_KINDS = [
  "page",
  "template",
  "appearance",
  "copy",
] as const;

export type CmsDocumentKind = (typeof CMS_DOCUMENT_KINDS)[number];

export const CMS_SECTION_TYPES = [
  "hero",
  "richText",
  "imageText",
  "destinationGrid",
  "tourGrid",
  "testimonials",
  "faq",
  "gallery",
  "statistics",
  "enquiryForm",
  "callToAction",
] as const;

export type CmsSectionType = (typeof CMS_SECTION_TYPES)[number];

export interface CmsImageRef {
  mediaId?: string | null;
  url: string;
  alt: string;
  focalX?: number;
  focalY?: number;
}

export interface CmsSeoData {
  h1?: string;
  seoTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageMediaId?: string | null;
  ogImageUrl?: string;
  noindex?: boolean;
  nofollow?: boolean;
  includeInSitemap?: boolean;
  structuredData?: {
    schemaType?: "WebPage" | "TravelAgency" | "TouristTrip" | "FAQPage" | "CollectionPage";
    organizationName?: string;
    areaServed?: string;
    priceRange?: string;
    telephone?: string;
    sameAs?: string[];
  };
}

export interface CmsSectionInstance {
  id: string;
  type: CmsSectionType;
  hidden: boolean;
  props: Record<string, unknown>;
}
