import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  cmsDocuments,
  cmsMediaReferences,
  cmsRedirects,
  cmsRevisions,
} from "../../database/schema";
import type { CmsDocumentKind } from "./types";

export async function listCmsDocuments(
  db: AppDatabase,
  options: { kind?: CmsDocumentKind; status?: string },
) {
  const conditions = [isNull(cmsDocuments.deletedAt)];
  if (options.kind) conditions.push(eq(cmsDocuments.kind, options.kind));
  if (options.status) conditions.push(eq(cmsDocuments.status, options.status));
  return db
    .select()
    .from(cmsDocuments)
    .where(and(...conditions))
    .orderBy(cmsDocuments.kind, cmsDocuments.slug);
}

export async function findCmsDocumentById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(cmsDocuments)
    .where(and(eq(cmsDocuments.id, id), isNull(cmsDocuments.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findCmsDocumentByKey(db: AppDatabase, key: string) {
  const rows = await db
    .select()
    .from(cmsDocuments)
    .where(and(eq(cmsDocuments.key, key), isNull(cmsDocuments.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findPublishedCmsDocumentByKey(
  db: AppDatabase,
  key: string,
) {
  const rows = await db
    .select()
    .from(cmsDocuments)
    .where(
      and(
        eq(cmsDocuments.key, key),
        eq(cmsDocuments.status, "published"),
        isNull(cmsDocuments.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listPublishedCmsDocuments(
  db: AppDatabase,
  kind?: CmsDocumentKind,
) {
  const conditions = [
    eq(cmsDocuments.status, "published"),
    isNull(cmsDocuments.deletedAt),
  ];
  if (kind) conditions.push(eq(cmsDocuments.kind, kind));
  return db
    .select()
    .from(cmsDocuments)
    .where(and(...conditions))
    .orderBy(cmsDocuments.slug);
}

export async function findCmsRevisionById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(cmsRevisions)
    .where(eq(cmsRevisions.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function findCmsRevisionsByIds(db: AppDatabase, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(cmsRevisions).where(inArray(cmsRevisions.id, ids));
}

export async function listCmsRevisionsForDocument(
  db: AppDatabase,
  documentId: string,
) {
  return db
    .select()
    .from(cmsRevisions)
    .where(eq(cmsRevisions.documentId, documentId))
    .orderBy(desc(cmsRevisions.revisionNumber));
}

export async function getNextCmsRevisionNumber(
  db: AppDatabase,
  documentId: string,
): Promise<number> {
  const rows = await db
    .select({
      maxRev: sql<number>`COALESCE(MAX(${cmsRevisions.revisionNumber}), 0)`,
    })
    .from(cmsRevisions)
    .where(eq(cmsRevisions.documentId, documentId));
  return Number(rows[0]?.maxRev ?? 0) + 1;
}

export async function createCmsDocumentWithInitialRevisionAtomic(
  d1: D1Database,
  params: {
    docId: string;
    revisionId: string;
    kind: CmsDocumentKind;
    key: string;
    slug: string;
    title: string;
    status: "draft" | "published";
    schemaVersion: number;
    contentJson: string;
    seoJson: string;
    summary: string;
    createdBy: string | null;
    now: number;
    mediaRefs: Array<{ mediaId: string; fieldPath: string }>;
  },
) {
  const publishedRevId =
    params.status === "published" ? params.revisionId : null;
  const publishedAt = params.status === "published" ? params.now : null;

  const stmts: D1PreparedStatement[] = [
    d1
      .prepare(
        `INSERT INTO cms_documents (id, kind, key, slug, title, status, draft_revision_id, published_revision_id, version, published_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      )
      .bind(
        params.docId,
        params.kind,
        params.key,
        params.slug,
        params.title,
        params.status,
        params.revisionId,
        publishedRevId,
        publishedAt,
        params.now,
        params.now,
      ),
    d1
      .prepare(
        `INSERT INTO cms_revisions (id, document_id, revision_number, schema_version, title, slug, create_redirect_on_slug_change, content_json, seo_json, summary, created_by, created_at)
         VALUES (?, ?, 1, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      )
      .bind(
        params.revisionId,
        params.docId,
        params.schemaVersion,
        params.title,
        params.slug,
        params.contentJson,
        params.seoJson,
        params.summary,
        params.createdBy,
        params.now,
      ),
  ];

  for (const ref of params.mediaRefs) {
    stmts.push(
      d1
        .prepare(
          `INSERT OR IGNORE INTO cms_media_references (media_id, source_type, source_id, field_path, created_at)
           VALUES (?, 'document_draft', ?, ?, ?)`,
        )
        .bind(ref.mediaId, params.docId, ref.fieldPath, params.now),
    );
    if (params.status === "published") {
      stmts.push(
        d1
          .prepare(
            `INSERT OR IGNORE INTO cms_media_references (media_id, source_type, source_id, field_path, created_at)
             VALUES (?, 'document_published', ?, ?, ?)`,
          )
          .bind(ref.mediaId, params.docId, ref.fieldPath, params.now),
      );
    }
  }

  await d1.batch(stmts);
}

export async function saveCmsDraftRevisionAtomic(
  d1: D1Database,
  params: {
    docId: string;
    expectedVersion: number;
    revisionId: string;
    revisionNumber: number;
    schemaVersion: number;
    draftTitle: string;
    draftSlug: string;
    createRedirectOnSlugChange: boolean;
    updateDocIdentity: boolean;
    docKey: string;
    contentJson: string;
    seoJson: string;
    summary: string;
    createdBy: string | null;
    now: number;
    mediaRefs: Array<{ mediaId: string; fieldPath: string }>;
  },
): Promise<boolean> {
  // Every mutation in the batch is version-gated and runs before the final version bump.
  const stmts: D1PreparedStatement[] = [
    d1
      .prepare(
        `INSERT INTO cms_revisions (id, document_id, revision_number, schema_version, title, slug, create_redirect_on_slug_change, content_json, seo_json, summary, created_by, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         FROM (SELECT 1)
         WHERE EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
      )
      .bind(
        params.revisionId,
        params.docId,
        params.revisionNumber,
        params.schemaVersion,
        params.draftTitle,
        params.draftSlug,
        params.createRedirectOnSlugChange ? 1 : 0,
        params.contentJson,
        params.seoJson,
        params.summary,
        params.createdBy,
        params.now,
        params.docId,
        params.expectedVersion,
      ),
    d1
      .prepare(
        `DELETE FROM cms_media_references
         WHERE source_type = 'document_draft' AND source_id = ?
           AND EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
      )
      .bind(params.docId, params.docId, params.expectedVersion),
  ];

  for (const ref of params.mediaRefs) {
    stmts.push(
      d1
        .prepare(
          `INSERT OR IGNORE INTO cms_media_references (media_id, source_type, source_id, field_path, created_at)
           SELECT ?, 'document_draft', ?, ?, ?
           FROM (SELECT 1)
           WHERE EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
        )
        .bind(
          ref.mediaId,
          params.docId,
          ref.fieldPath,
          params.now,
          params.docId,
          params.expectedVersion,
        ),
    );
  }

  // Update cms_documents last so EXISTS(... version = expectedVersion) stayed valid for earlier statements.
  // Never overwrite live doc title/slug/key when a published revision exists.
  if (params.updateDocIdentity) {
    stmts.push(
      d1
        .prepare(
          `UPDATE cms_documents
           SET title = ?, slug = ?, key = ?, draft_revision_id = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .bind(
          params.draftTitle,
          params.draftSlug,
          params.docKey,
          params.revisionId,
          params.now,
          params.docId,
          params.expectedVersion,
        ),
    );
  } else {
    stmts.push(
      d1
        .prepare(
          `UPDATE cms_documents
           SET draft_revision_id = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND version = ? AND deleted_at IS NULL`,
        )
        .bind(
          params.revisionId,
          params.now,
          params.docId,
          params.expectedVersion,
        ),
    );
  }

  const results = await d1.batch(stmts);
  const updateResult = results[results.length - 1];
  return (updateResult?.meta?.changes ?? 0) > 0;
}

export async function publishCmsDocumentAtomic(
  d1: D1Database,
  params: {
    docId: string;
    expectedVersion: number;
    revisionId: string;
    targetTitle: string;
    targetSlug: string;
    targetKey: string;
    mediaRefs: Array<{ mediaId: string; fieldPath: string }>;
    redirect?: {
      id: string;
      fromPath: string;
      toPath: string;
      statusCode: number;
      createdBy: string | null;
    } | null;
    now: number;
  },
): Promise<boolean> {
  const stmts: D1PreparedStatement[] = [];

  if (params.redirect) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO cms_redirects (id, from_path, to_path, status_code, is_active, created_by, created_at, updated_at)
           SELECT ?, ?, ?, ?, 1, ?, ?, ?
           FROM (SELECT 1)
           WHERE EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)
           ON CONFLICT(from_path) DO UPDATE SET
             to_path = excluded.to_path,
             status_code = excluded.status_code,
             is_active = 1,
             updated_at = excluded.updated_at`,
        )
        .bind(
          params.redirect.id,
          params.redirect.fromPath,
          params.redirect.toPath,
          params.redirect.statusCode,
          params.redirect.createdBy,
          params.now,
          params.now,
          params.docId,
          params.expectedVersion,
        ),
    );
  }

  stmts.push(
    d1
      .prepare(
        `DELETE FROM cms_media_references
         WHERE source_type = 'document_published' AND source_id = ?
           AND EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
      )
      .bind(params.docId, params.docId, params.expectedVersion),
  );

  for (const ref of params.mediaRefs) {
    stmts.push(
      d1
        .prepare(
          `INSERT OR IGNORE INTO cms_media_references (media_id, source_type, source_id, field_path, created_at)
           SELECT ?, 'document_published', ?, ?, ?
           FROM (SELECT 1)
           WHERE EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
        )
        .bind(
          ref.mediaId,
          params.docId,
          ref.fieldPath,
          params.now,
          params.docId,
          params.expectedVersion,
        ),
    );
  }

  stmts.push(
    d1
      .prepare(
        `UPDATE cms_documents
         SET status = 'published',
             title = ?,
             slug = ?,
             key = ?,
             published_revision_id = ?,
             published_at = COALESCE(published_at, ?),
             version = version + 1,
             updated_at = ?
         WHERE id = ? AND version = ? AND deleted_at IS NULL`,
      )
      .bind(
        params.targetTitle,
        params.targetSlug,
        params.targetKey,
        params.revisionId,
        params.now,
        params.now,
        params.docId,
        params.expectedVersion,
      ),
  );

  const results = await d1.batch(stmts);
  const updateResult = results[results.length - 1];
  return (updateResult?.meta?.changes ?? 0) > 0;
}

export async function archiveCmsDocumentAtomic(
  d1: D1Database,
  docId: string,
  expectedVersion: number,
  now: number,
): Promise<boolean> {
  const results = await d1.batch([
    d1
      .prepare(
        `DELETE FROM cms_media_references
         WHERE source_type = 'document_published' AND source_id = ?
           AND EXISTS (SELECT 1 FROM cms_documents WHERE id = ? AND version = ? AND deleted_at IS NULL)`,
      )
      .bind(docId, docId, expectedVersion),
    d1
      .prepare(
        `UPDATE cms_documents
         SET status = 'archived', version = version + 1, updated_at = ?
         WHERE id = ? AND version = ? AND deleted_at IS NULL`,
      )
      .bind(now, docId, expectedVersion),
  ]);
  const updateResult = results[results.length - 1];
  return (updateResult?.meta?.changes ?? 0) > 0;
}

export async function listRedirects(db: AppDatabase, activeOnly = false) {
  const conditions = activeOnly ? [eq(cmsRedirects.isActive, 1)] : [];
  return db
    .select()
    .from(cmsRedirects)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(cmsRedirects.fromPath);
}

export async function findRedirectByFromPath(
  db: AppDatabase,
  fromPath: string,
) {
  const rows = await db
    .select()
    .from(cmsRedirects)
    .where(and(eq(cmsRedirects.fromPath, fromPath), eq(cmsRedirects.isActive, 1)))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertRedirectRow(
  db: AppDatabase,
  params: {
    id: string;
    fromPath: string;
    toPath: string;
    statusCode: number;
    isActive: number;
    createdBy: string | null;
    now: number;
  },
) {
  const existing = await db
    .select()
    .from(cmsRedirects)
    .where(eq(cmsRedirects.fromPath, params.fromPath))
    .limit(1);

  if (existing[0]) {
    await db
      .update(cmsRedirects)
      .set({
        toPath: params.toPath,
        statusCode: params.statusCode,
        isActive: params.isActive,
        updatedAt: params.now,
      })
      .where(eq(cmsRedirects.id, existing[0].id));
    return existing[0].id;
  }

  await db.insert(cmsRedirects).values({
    id: params.id,
    fromPath: params.fromPath,
    toPath: params.toPath,
    statusCode: params.statusCode,
    isActive: params.isActive,
    createdBy: params.createdBy,
    createdAt: params.now,
    updatedAt: params.now,
  });
  return params.id;
}

export async function deleteRedirectRow(db: AppDatabase, id: string) {
  const deleted = await db
    .delete(cmsRedirects)
    .where(eq(cmsRedirects.id, id))
    .returning({ id: cmsRedirects.id });
  return deleted.length > 0;
}
