export function extractCmsImages(
  sections?: unknown[],
  seo?: Record<string, unknown>,
): Array<{ key: string; label: string; url: string; mediaId: string }>;

export interface RevisionDiffResult {
  hasLive: boolean;
  titleChanged: boolean;
  slugChanged: boolean;
  liveTitle: string;
  draftTitle: string;
  liveSlug: string;
  draftSlug: string;
  sectionChanges: Array<{ kind: string; label: string; detail: string }>;
  seoChanges: Array<{ field: string; label: string; before: string; after: string }>;
  imageChanges: Array<{ kind: string; key: string; label: string; url: string; mediaId: string }>;
  hasNonSeoChanges: boolean;
  hasSeoChanges: boolean;
  redirectPreview: { fromPath: string; toPath: string } | null;
  hasAnyChanges: boolean;
}

export function computeCmsRevisionDiff(
  live: Record<string, unknown>,
  draft: Record<string, unknown>,
): RevisionDiffResult;

export function computeTourRevisionDiff(
  live: Record<string, unknown>,
  draft: Record<string, unknown>,
  lookups?: {
    destinations?: Array<{ id: string; name?: string; slug?: string }>;
    categories?: Array<{ id: string; label?: string; slug?: string }>;
  },
): RevisionDiffResult;
