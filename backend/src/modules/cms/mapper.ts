import { cmsDocuments, cmsRevisions } from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";
import type { CmsSeedDefinition } from "./defaults";

type DocRow = typeof cmsDocuments.$inferSelect;
type RevRow = typeof cmsRevisions.$inferSelect;

export function formatPublicCmsDocument(doc: DocRow, rev: RevRow) {
  return {
    kind: doc.kind,
    key: doc.key,
    slug: rev.slug || doc.slug,
    title: rev.title || doc.title,
    content: parseJsonSafe<Record<string, unknown>>(rev.contentJson, {}),
    seo: parseJsonSafe<Record<string, unknown>>(rev.seoJson, {}),
    publishedAt: doc.publishedAt as number | null,
    updatedAt: doc.updatedAt as number | null,
  };
}

export function formatPublicCmsDefault(seed: CmsSeedDefinition) {
  return {
    kind: seed.kind as string,
    key: seed.key,
    slug: seed.slug,
    title: seed.title,
    content: seed.content,
    seo: seed.seo,
    publishedAt: null as number | null,
    updatedAt: null as number | null,
  };
}

export function formatAdminCmsDocumentSummary(
  doc: DocRow,
  draftRev?: RevRow | null,
  publishedRev?: RevRow | null,
) {
  const draftSlug = draftRev?.slug || doc.slug;
  const draftTitle = draftRev?.title || doc.title;
  return {
    id: doc.id,
    kind: doc.kind,
    key: doc.key,
    slug: doc.slug,
    title: doc.title,
    draftSlug,
    draftTitle,
    status: doc.status,
    version: doc.version,
    draftRevisionId: doc.draftRevisionId,
    publishedRevisionId: doc.publishedRevisionId,
    draftRevisionNumber: draftRev?.revisionNumber ?? null,
    publishedRevisionNumber: publishedRev?.revisionNumber ?? null,
    hasUnpublishedChanges:
      Boolean(doc.draftRevisionId) &&
      doc.draftRevisionId !== doc.publishedRevisionId,
    publishedAt: doc.publishedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function formatAdminCmsDocumentDetail(
  doc: DocRow,
  draftRev: RevRow | null,
  publishedRev: RevRow | null,
) {
  return {
    ...formatAdminCmsDocumentSummary(doc, draftRev, publishedRev),
    draft: draftRev
      ? {
          revisionId: draftRev.id,
          revisionNumber: draftRev.revisionNumber,
          schemaVersion: draftRev.schemaVersion,
          title: draftRev.title || doc.title,
          slug: draftRev.slug || doc.slug,
          createRedirectOnSlugChange: Boolean(draftRev.createRedirectOnSlugChange),
          content: parseJsonSafe<Record<string, unknown>>(
            draftRev.contentJson,
            {},
          ),
          seo: parseJsonSafe<Record<string, unknown>>(draftRev.seoJson, {}),
          summary: draftRev.summary,
          createdAt: draftRev.createdAt,
        }
      : null,
    published: publishedRev
      ? {
          revisionId: publishedRev.id,
          revisionNumber: publishedRev.revisionNumber,
          schemaVersion: publishedRev.schemaVersion,
          title: publishedRev.title || doc.title,
          slug: publishedRev.slug || doc.slug,
          createRedirectOnSlugChange: Boolean(publishedRev.createRedirectOnSlugChange),
          content: parseJsonSafe<Record<string, unknown>>(
            publishedRev.contentJson,
            {},
          ),
          seo: parseJsonSafe<Record<string, unknown>>(
            publishedRev.seoJson,
            {},
          ),
          summary: publishedRev.summary,
          createdAt: publishedRev.createdAt,
        }
      : null,
  };
}

export function formatAdminCmsRevision(rev: RevRow) {
  return {
    id: rev.id,
    documentId: rev.documentId,
    revisionNumber: rev.revisionNumber,
    schemaVersion: rev.schemaVersion,
    title: rev.title || "",
    slug: rev.slug || "",
    createRedirectOnSlugChange: Boolean(rev.createRedirectOnSlugChange),
    content: parseJsonSafe<Record<string, unknown>>(rev.contentJson, {}),
    seo: parseJsonSafe<Record<string, unknown>>(rev.seoJson, {}),
    summary: rev.summary,
    createdBy: rev.createdBy,
    createdAt: rev.createdAt,
  };
}
