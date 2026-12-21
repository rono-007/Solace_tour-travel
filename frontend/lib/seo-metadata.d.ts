export const DEFAULT_SITE_ORIGIN: string;

export function normalizeSiteOrigin(siteUrl?: string): string;
export function formatSlugLabel(value?: string): string;

export function resolveCanonicalDetails(
  canonicalInput?: string,
  fallbackPath?: string,
  siteUrl?: string,
): {
  isCustom: boolean;
  isAbsolute: boolean;
  rawInput: string;
  pathOrUrl: string;
  resolvedUrl: string;
};

export function resolveOgImageDetails(
  ogImageUrlInput?: string,
  fallbackImageUrl?: string,
  siteUrl?: string,
): {
  isCustom: boolean;
  rawInput: string;
  effectiveUrl: string;
  previewSrc: string;
  resolvedUrl: string;
};

export function buildPublicPageFallback(
  doc?: Record<string, unknown> | null,
): Record<string, unknown>;

export function buildPublicTourFallback(
  tour?: Record<string, unknown> | null,
  lookups?: {
    destinations?: Array<Record<string, unknown>>;
    categories?: Array<Record<string, unknown>>;
  },
): Record<string, unknown>;

export function buildCmsMetadata(
  seo?: Record<string, unknown>,
  fallback?: Record<string, unknown>,
): Record<string, unknown>;

export function resolveEffectiveMetadata(options?: Record<string, unknown>): Record<string, unknown>;
