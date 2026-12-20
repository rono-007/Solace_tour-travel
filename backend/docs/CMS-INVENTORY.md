# Editable Website Content Inventory & Ownership Map

Every user-visible string, media reference, navigation element, template label, and SEO tag on the Solace Tours & Travels website is mapped to an authoritative CMS or catalogue owner in Cloudflare D1.

## 1. Content Ownership Map

| Surface / Content Area | Storage Owner | Document Key / Table | Authoritative Fields | Admin Screen |
| :--- | :--- | :--- | :--- | :--- |
| Top Header Logo, Wordmark, Navigation Menus, Header CTA | CMS Appearance | `cms_documents` (`appearance:global`) | `brandName`, `brandTagline`, `logoUrl`, `logoTextUrl`, `navItems[]`, `headerCtaLabel`, `headerUnavailableLabel` | Appearance & Copy |
| Footer Summary, Footer Columns, Social Links, Contact Details, Copyright | CMS Appearance | `cms_documents` (`appearance:global`) | `footerSummary`, `footerColumns[]`, `footerCtaHeading`, `footerCtaBody`, `socialLinks[]`, `contact`, `copyrightText`, `backToTopLabel` | Appearance & Copy |
| Search Bar Labels, Enquiry Button Copy, 404 / Error Strings | CMS Shared UI Copy | `cms_documents` (`copy:ui`) | `finder.*`, `forms.*`, `errors.*` | Appearance & Copy |
| Homepage Sections (Hero, Destinations Heading, Journeys, Spotlight, Steps, Why Solace Philosophy, Testimonials, FAQ, CTA) | CMS Page | `cms_documents` (`page:home`) | Ordered `sections[]`, structured props, per-page SEO & JSON-LD | Pages |
| Flights Page (Hero, Approach Highlights, Dispatch Intro, Custom Sections) | CMS Page | `cms_documents` (`page:flights`) | Ordered `sections[]`, per-page SEO & JSON-LD | Pages |
| Hotels Page (Hero, Standards, Guest Folio Intro, Custom Sections) | CMS Page | `cms_documents` (`page:hotels`) | Ordered `sections[]`, per-page SEO & JSON-LD | Pages |
| Custom Editorial Pages (`/:slug`) | CMS Page | `cms_documents` (`page:{slug}`) | Ordered `sections[]` (11 validated types), SEO, redirects | Pages |
| Category Listing, Destination Listing & Itinerary Detail Chrome | CMS Page Template | `cms_documents` (`template:tour-category`, `template:tour-destination`, `template:tour-package`) | `eyebrow`, `leadPrefix`, `backLinkLabel`, `emptyState*`, `labels.*`, `designTokens` | Page Templates |
| Tour Categories (Slug, Label, Caption, Icon, Sort, SEO) | Catalogue | `tour_categories` | Relational columns + `seo_json` | Destinations & Categories |
| Destinations (Slug, Name, Country/Region, Summary, Description, Cover, SEO) | Catalogue | `destinations` | Relational columns + `seo_json` | Destinations & Categories |
| Tour Packages (Title, Days/Nights, Itinerary, Traveller Rules, Inclusions, Media, Staged Drafts, SEO) | Catalogue | `tour_packages` + `tour_revisions` | Relational columns, `draft_json`, `seo_json`, immutable revisions | Tours |
| Promotional Offer Toast Banner | Catalogue Promotions | `special_packages` | `headline`, `message`, `bannerImageId`, `startsAt`, `endsAt`, `enabled` | Promotions |
| Uploaded Photos & Focal Points | Neon Object Storage + D1 | `media_assets` + `cms_media_references` | Immutable S3 keys, `alt`, `focalX`, `focalY`, `status` | Media Library |
| URL Redirects (`301`/`302`) | CMS Redirects | `cms_redirects` | `fromPath`, `toPath`, `statusCode`, `isActive` | Settings & Redirects |

## 2. Validated CMS Section Registry

Page JSON (`content_json.sections[]`) supports strictly 11 Zod-validated section types (`backend/src/modules/cms/schemas.ts`):
1. `hero` (`home`, `service`, `editorial` variants)
2. `richText` (structured `heading`, `paragraph` with bold/italic/safe `href` spans, `bulletList`, `quote` blocks; HTML/JS/CSS/iframes rejected)
3. `imageText` (`image-left` / `image-right` layout, focal-point image, highlights with emblem keys, optional CTA)
4. `destinationGrid` (references live D1 destinations without duplicating catalogue records)
5. `tourGrid` (`categories`, `packages`, or `spotlight` cards referencing live D1 records)
6. `testimonials`
7. `faq` (generates structured `FAQPage` JSON-LD automatically on public render)
8. `gallery` (2–4 column responsive photo grid)
9. `statistics` (numbered step rail or light stats strip)
10. `enquiryForm` (editable headings/labels/helper text only; validation, Turnstile, and submission routing stay code-controlled)
11. `callToAction`

## 3. Reserved & Protected Routes

Custom CMS page slugs cannot override application/system prefixes (`admin`, `api`, `tours`, `flights`, `hotels`, `sitemap`, `sitemap.xml`, `robots`, `robots.txt`, `_next`, `assets`, `favicon.ico`, `preview`).
