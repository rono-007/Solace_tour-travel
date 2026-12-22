import type { Context } from "hono";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { createDb, type AppDatabase } from "../../database/client";
import { mediaAssets } from "../../database/schema";
import type { AppEnv, AuthStaff } from "../../types/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../utils/errors";
import { parseJsonSafe } from "../../utils/slug";
import { recordAudit } from "../audit/service";
import { bumpSyncVersions } from "../../services/cache/sync-state";
import { purgePublicEdgeCaches } from "../../services/cache/edge-cache";
import {
  CMS_SEED_DOCUMENTS,
  getDefaultCmsBundle,
  getDefaultCmsByKey,
} from "./defaults";
import {
  formatAdminCmsDocumentDetail,
  formatAdminCmsDocumentSummary,
  formatAdminCmsRevision,
  formatPublicCmsDefault,
  formatPublicCmsDocument,
} from "./mapper";
import {
  archiveCmsDocumentAtomic,
  createCmsDocumentWithInitialRevisionAtomic,
  deleteRedirectRow,
  findCmsDocumentById,
  findCmsDocumentByKey,
  findCmsRevisionById,
  findCmsRevisionsByIds,
  findPublishedCmsDocumentByKey,
  findRedirectByFromPath,
  getNextCmsRevisionNumber,
  listCmsDocuments,
  listCmsRevisionsForDocument,
  listPublishedCmsDocuments,
  listRedirects,
  publishCmsDocumentAtomic,
  saveCmsDraftRevisionAtomic,
  upsertRedirectRow,
} from "./repository";
import {
  assertNoUnsafeMarkup,
  BUILTIN_PAGE_SLUGS,
  cmsPageContentSchema,
  cmsSeoSchema,
  createCmsPageSchema,
  createRedirectSchema,
  extractMediaReferencesFromJson,
  RESERVED_CMS_PAGE_SLUGS,
  updateCmsDocumentSchema,
  validateContentByKind,
} from "./schemas";
import type { CmsDocumentKind } from "./types";

async function assertMediaIdsExist(db: AppDatabase, mediaIds: string[]) {
  const unique = [...new Set(mediaIds.filter(Boolean))];
  if (!unique.length) return;
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(inArray(mediaAssets.id, unique), isNull(mediaAssets.deletedAt)));
  if (rows.length !== unique.length) {
    throw new NotFoundError("One or more referenced media assets do not exist.");
  }
}

async function assertNoRedirectLoop(
  db: AppDatabase,
  fromPath: string,
  toPath: string,
) {
  if (!toPath.startsWith("/")) return;
  const active = await listRedirects(db, true);
  const map = new Map<string, string>(
    active.map((r) => [r.fromPath, r.toPath]),
  );
  map.set(fromPath, toPath);

  let current = toPath;
  const visited = new Set<string>([fromPath]);
  for (let i = 0; i < 16; i += 1) {
    if (visited.has(current)) {
      throw new ValidationError(
        `Redirect loop detected involving "${current}".`,
      );
    }
    visited.add(current);
    const next = map.get(current);
    if (!next || !next.startsWith("/")) break;
    current = next;
  }
}

function assertStaffCanEditKind(staff: AuthStaff, kind: CmsDocumentKind) {
  if (kind === "appearance" || kind === "copy") {
    if (!staff.permissions.includes("cms:appearance")) {
      throw new ForbiddenError(
        "Missing permission: cms:appearance is required to modify global appearance or shared copy.",
      );
    }
  } else if (!staff.permissions.includes("cms:write")) {
    throw new ForbiddenError("Missing permission: cms:write.");
  }
}

export async function ensureCmsSeededService(db: AppDatabase, d1: D1Database) {
  const existing = await listCmsDocuments(db, {});
  const existingKeys = new Set(existing.map((d) => d.key));
  const now = Math.floor(Date.now() / 1000);

  for (const seed of CMS_SEED_DOCUMENTS) {
    if (existingKeys.has(seed.key)) continue;
    const refs = extractMediaReferencesFromJson(
      { content: seed.content, seo: seed.seo },
      "doc",
    );
    await createCmsDocumentWithInitialRevisionAtomic(d1, {
      docId: seed.id,
      revisionId: seed.revisionId,
      kind: seed.kind,
      key: seed.key,
      slug: seed.slug,
      title: seed.title,
      status: "published",
      schemaVersion: 1,
      contentJson: JSON.stringify(seed.content),
      seoJson: JSON.stringify(seed.seo),
      summary: "Initial seeded content",
      createdBy: null,
      now,
      mediaRefs: refs,
    });
  }
}

export async function getPublicSiteCmsService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const docs = await listPublishedCmsDocuments(db);

  const revIds = docs
    .map((d) => d.publishedRevisionId)
    .filter((id): id is string => Boolean(id));
  const revs = await findCmsRevisionsByIds(db, revIds);
  const revMap = new Map(revs.map((r) => [r.id, r]));

  const defaults = getDefaultCmsBundle();
  const byKey = new Map<string, ReturnType<typeof formatPublicCmsDocument>>();

  for (const doc of docs) {
    const rev = doc.publishedRevisionId
      ? revMap.get(doc.publishedRevisionId)
      : undefined;
    if (rev) {
      byKey.set(doc.key, formatPublicCmsDocument(doc, rev));
    }
  }

  const appearance =
    byKey.get("appearance:global") ??
    (defaults.appearance ? formatPublicCmsDefault(defaults.appearance) : null);
  const copy =
    byKey.get("copy:ui") ??
    (defaults.copy ? formatPublicCmsDefault(defaults.copy) : null);

  const templates: Record<string, ReturnType<typeof formatPublicCmsDocument>> = {};
  for (const tpl of defaults.templates) {
    templates[tpl.slug] = byKey.get(tpl.key) ?? formatPublicCmsDefault(tpl);
  }

  const pages = [...byKey.values()]
    .filter((d) => d.kind === "page")
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      seo: p.seo,
      publishedAt: p.publishedAt,
      updatedAt: p.updatedAt,
    }));

  return {
    appearance,
    copy,
    templates,
    pages,
  };
}

export async function getPublicCmsPageService(
  c: Context<AppEnv>,
  slug: string,
) {
  const db = createDb(c.env.DB);
  const doc = await findPublishedCmsDocumentByKey(db, `page:${slug}`);
  if (doc && doc.publishedRevisionId) {
    const rev = await findCmsRevisionById(db, doc.publishedRevisionId);
    if (rev) return formatPublicCmsDocument(doc, rev);
  }

  // Only fall back to built-in default pages if the document has not been created/archived in DB
  const anyDoc = await findCmsDocumentByKey(db, `page:${slug}`);
  if (!anyDoc && BUILTIN_PAGE_SLUGS.has(slug)) {
    const fallback = getDefaultCmsByKey(`page:${slug}`);
    if (fallback) return formatPublicCmsDefault(fallback);
  }

  return null;
}

export async function resolvePublicCmsPathService(
  c: Context<AppEnv>,
  pathInput: string,
) {
  const cleanPath =
    pathInput.length > 1 ? pathInput.replace(/\/+$/, "") : pathInput;
  const db = createDb(c.env.DB);
  const redirect = await findRedirectByFromPath(db, cleanPath);
  if (redirect) {
    return {
      type: "redirect" as const,
      toPath: redirect.toPath,
      statusCode: redirect.statusCode,
    };
  }

  const slug = cleanPath === "/" ? "home" : cleanPath.replace(/^\//, "");
  if (slug && !slug.includes("/")) {
    const page = await getPublicCmsPageService(c, slug);
    if (page) {
      return { type: "page" as const, page };
    }
  }

  return { type: "not_found" as const };
}

export async function listAdminCmsDocumentsService(
  c: Context<AppEnv>,
  options: { kind?: CmsDocumentKind; status?: string },
) {
  const db = createDb(c.env.DB);
  await ensureCmsSeededService(db, c.env.DB);
  const docs = await listCmsDocuments(db, options);
  const revIds = [
    ...new Set(
      docs
        .flatMap((d) => [d.draftRevisionId, d.publishedRevisionId])
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const revs = await findCmsRevisionsByIds(db, revIds);
  const revMap = new Map(revs.map((r) => [r.id, r]));

  return docs.map((doc) =>
    formatAdminCmsDocumentSummary(
      doc,
      doc.draftRevisionId ? revMap.get(doc.draftRevisionId) : null,
      doc.publishedRevisionId ? revMap.get(doc.publishedRevisionId) : null,
    ),
  );
}

export async function getAdminCmsDocumentService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  await ensureCmsSeededService(db, c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");

  const [draftRev, pubRev] = await Promise.all([
    doc.draftRevisionId ? findCmsRevisionById(db, doc.draftRevisionId) : null,
    doc.publishedRevisionId
      ? findCmsRevisionById(db, doc.publishedRevisionId)
      : null,
  ]);
  return formatAdminCmsDocumentDetail(doc, draftRev, pubRev);
}

export async function previewAdminCmsDocumentService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");
  const revId = doc.draftRevisionId || doc.publishedRevisionId;
  const rev = revId ? await findCmsRevisionById(db, revId) : null;
  if (!rev) throw new NotFoundError("No draft revision found to preview.");

  return {
    id: doc.id,
    kind: doc.kind,
    key: doc.key,
    slug: rev.slug || doc.slug,
    title: rev.title || doc.title,
    liveSlug: doc.slug,
    liveTitle: doc.title,
    status: doc.status,
    revisionId: rev.id,
    revisionNumber: rev.revisionNumber,
    content: parseJsonSafe<Record<string, unknown>>(rev.contentJson, {}),
    seo: parseJsonSafe<Record<string, unknown>>(rev.seoJson, {}),
    updatedAt: doc.updatedAt,
  };
}

export async function createAdminCmsPageService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  rawInput: unknown,
) {
  assertStaffCanEditKind(staff, "page");
  const input = createCmsPageSchema.parse(rawInput);
  const unsafe = assertNoUnsafeMarkup(input);
  if (unsafe) throw new ValidationError(unsafe);

  const db = createDb(c.env.DB);
  await ensureCmsSeededService(db, c.env.DB);

  const key = `page:${input.slug}`;
  const existing = await findCmsDocumentByKey(db, key);
  if (existing) {
    throw new ConflictError("A CMS page with this slug already exists.");
  }

  const content = cmsPageContentSchema.parse(
    input.content ?? {
      schemaVersion: 1,
      sections: [
        {
          id: `hero-${Date.now()}`,
          type: "hero",
          hidden: false,
          props: {
            eyebrow: "Solace Editorial",
            heading: input.title,
            subheading: "",
            variant: "editorial",
            backLinkLabel: "← Back to home",
            backLinkHref: "/",
          },
        },
      ],
    },
  );
  const seo = cmsSeoSchema.parse(
    input.seo ?? {
      h1: input.title,
      seoTitle: `${input.title} | Solace`,
      canonicalUrl: `/${input.slug}`,
    },
  );

  const mediaRefs = extractMediaReferencesFromJson({ content, seo }, "doc");
  await assertMediaIdsExist(
    db,
    mediaRefs.map((r) => r.mediaId),
  );

  const docId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);

  await createCmsDocumentWithInitialRevisionAtomic(c.env.DB, {
    docId,
    revisionId,
    kind: "page",
    key,
    slug: input.slug,
    title: input.title,
    status: "draft",
    schemaVersion: content.schemaVersion,
    contentJson: JSON.stringify(content),
    seoJson: JSON.stringify(seo),
    summary: input.summary,
    createdBy: staff.id,
    now,
    mediaRefs,
  });

  await recordAudit(c, db, {
    action: "cms.create",
    resourceType: "cms_document",
    resourceId: docId,
    changes: { key, slug: input.slug },
  });

  return getAdminCmsDocumentService(c, docId);
}

export async function updateAdminCmsDocumentDraftService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  rawInput: unknown,
) {
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");

  const kind = doc.kind as CmsDocumentKind;
  assertStaffCanEditKind(staff, kind);

  const input = updateCmsDocumentSchema.parse(rawInput);
  if (doc.version !== input.version) {
    throw new ConflictError(
      "This document was updated by another editor. Reload the latest draft before saving.",
    );
  }

  let nextSlug = doc.slug;
  let nextKey = doc.key;
  if (input.slug && input.slug !== doc.slug) {
    if (kind !== "page" || BUILTIN_PAGE_SLUGS.has(doc.slug)) {
      throw new ValidationError(
        "The slug of built-in system pages, templates, or global appearance cannot be changed.",
      );
    }
    if (RESERVED_CMS_PAGE_SLUGS.has(input.slug)) {
      throw new ValidationError("This slug is reserved by the application.");
    }
    const candidateKey = `page:${input.slug}`;
    const conflict = await findCmsDocumentByKey(db, candidateKey);
    if (conflict && conflict.id !== doc.id) {
      throw new ConflictError("Another page already uses this slug.");
    }
    // Check if another unpublished/staged draft claims this slug
    const allPages = await listCmsDocuments(db, { kind: "page" });
    const otherDraftRevIds = allPages
      .filter((p) => p.id !== doc.id && p.draftRevisionId)
      .map((p) => p.draftRevisionId!);
    const otherDraftRevs = await findCmsRevisionsByIds(db, otherDraftRevIds);
    if (otherDraftRevs.some((r) => r.slug === input.slug)) {
      throw new ConflictError("Another staged page draft already uses this slug.");
    }
    nextSlug = input.slug;
    nextKey = candidateKey;
  }

  const validatedContent = validateContentByKind(kind, input.content);
  const currentDraft = doc.draftRevisionId
    ? await findCmsRevisionById(db, doc.draftRevisionId)
    : null;
  const fallbackSeo = currentDraft
    ? parseJsonSafe<Record<string, unknown>>(currentDraft.seoJson, {})
    : {};
  const validatedSeo = cmsSeoSchema.parse(input.seo ?? fallbackSeo);

  const mediaRefs = extractMediaReferencesFromJson(
    { content: validatedContent, seo: validatedSeo },
    "doc",
  );
  await assertMediaIdsExist(
    db,
    mediaRefs.map((r) => r.mediaId),
  );

  // Pre-validate redirect loop before saving draft intent, without writing any live redirect yet.
  const willRedirectOnPublish =
    kind === "page" &&
    doc.status === "published" &&
    nextSlug !== doc.slug &&
    Boolean(input.createRedirectOnSlugChange);
  if (willRedirectOnPublish) {
    await assertNoRedirectLoop(db, `/${doc.slug}`, `/${nextSlug}`);
  }

  const now = Math.floor(Date.now() / 1000);
  const revisionId = crypto.randomUUID();
  const revisionNumber = await getNextCmsRevisionNumber(db, doc.id);
  const canSyncUnpublishedIdentity =
    doc.publishedRevisionId === null && doc.status === "draft";

  const saved = await saveCmsDraftRevisionAtomic(c.env.DB, {
    docId: doc.id,
    expectedVersion: input.version,
    revisionId,
    revisionNumber,
    schemaVersion: validatedContent.schemaVersion,
    draftTitle: input.title,
    draftSlug: nextSlug,
    createRedirectOnSlugChange: Boolean(input.createRedirectOnSlugChange),
    updateDocIdentity: canSyncUnpublishedIdentity,
    docKey: nextKey,
    contentJson: JSON.stringify(validatedContent),
    seoJson: JSON.stringify(validatedSeo),
    summary: input.summary,
    createdBy: staff.id,
    now,
    mediaRefs,
  });

  if (!saved) {
    throw new ConflictError("Concurrent CMS edit detected.");
  }

  await recordAudit(c, db, {
    action: "cms.draft_saved",
    resourceType: "cms_document",
    resourceId: doc.id,
    changes: {
      key: doc.key,
      draftSlug: nextSlug,
      revisionNumber,
      version: input.version + 1,
    },
  });

  return getAdminCmsDocumentService(c, doc.id);
}

export async function publishAdminCmsDocumentService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  input: { version: number; revisionId?: string },
) {
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");

  const kind = doc.kind as CmsDocumentKind;
  if (kind === "appearance" || kind === "copy") {
    if (!staff.permissions.includes("cms:appearance")) {
      throw new ForbiddenError(
        "Missing permission: cms:appearance is required to publish global appearance.",
      );
    }
  } else if (!staff.permissions.includes("cms:publish")) {
    throw new ForbiddenError("Missing permission: cms:publish.");
  }

  if (doc.version !== input.version) {
    throw new ConflictError("Document version mismatch. Reload and retry.");
  }

  const targetRevisionId = input.revisionId || doc.draftRevisionId;
  if (!targetRevisionId) {
    throw new ValidationError("No revision available to publish.");
  }
  const rev = await findCmsRevisionById(db, targetRevisionId);
  if (!rev || rev.documentId !== doc.id) {
    throw new NotFoundError("Revision does not belong to this document.");
  }

  // Re-validate stored revision before promotion
  const contentObj = parseJsonSafe<unknown>(rev.contentJson, {});
  const seoObj = parseJsonSafe<unknown>(rev.seoJson, {});
  validateContentByKind(kind, contentObj);
  cmsSeoSchema.parse(seoObj);

  const targetTitle = rev.title || doc.title;
  const targetSlug = rev.slug || doc.slug;
  const targetKey = kind === "page" ? `page:${targetSlug}` : doc.key;

  if (targetSlug !== doc.slug) {
    if (kind !== "page" || BUILTIN_PAGE_SLUGS.has(doc.slug)) {
      throw new ValidationError(
        "The slug of built-in system pages, templates, or global appearance cannot be changed.",
      );
    }
    if (RESERVED_CMS_PAGE_SLUGS.has(targetSlug)) {
      throw new ValidationError("This slug is reserved by the application.");
    }
    const conflict = await findCmsDocumentByKey(db, targetKey);
    if (conflict && conflict.id !== doc.id) {
      throw new ConflictError("Another live page already uses this slug.");
    }
  }

  const refs = extractMediaReferencesFromJson(
    { content: contentObj, seo: seoObj },
    "doc",
  );
  await assertMediaIdsExist(
    db,
    refs.map((r) => r.mediaId),
  );

  let redirectPlan: {
    id: string;
    fromPath: string;
    toPath: string;
    statusCode: number;
    createdBy: string | null;
  } | null = null;

  if (
    kind === "page" &&
    doc.status === "published" &&
    targetSlug !== doc.slug &&
    rev.createRedirectOnSlugChange === 1
  ) {
    const fromPath = `/${doc.slug}`;
    const toPath = `/${targetSlug}`;
    await assertNoRedirectLoop(db, fromPath, toPath);
    redirectPlan = {
      id: crypto.randomUUID(),
      fromPath,
      toPath,
      statusCode: 301,
      createdBy: staff.id,
    };
  }

  const now = Math.floor(Date.now() / 1000);
  const okPublish = await publishCmsDocumentAtomic(c.env.DB, {
    docId: doc.id,
    expectedVersion: input.version,
    revisionId: rev.id,
    targetTitle,
    targetSlug,
    targetKey,
    mediaRefs: refs,
    redirect: redirectPlan,
    now,
  });
  if (!okPublish) throw new ConflictError("Concurrent publish conflict.");

  await recordAudit(c, db, {
    action: "cms.publish",
    resourceType: "cms_document",
    resourceId: doc.id,
    changes: {
      key: targetKey,
      previousKey: doc.key,
      redirectCreated: redirectPlan ? `${redirectPlan.fromPath}->${redirectPlan.toPath}` : null,
      revisionId: rev.id,
      revisionNumber: rev.revisionNumber,
    },
  });

  await bumpSyncVersions(db, ["cms"], now);
  await purgePublicEdgeCaches(c, [
    `/api/v1/cms/pages/${encodeURIComponent(targetSlug)}`,
    `/api/v1/cms/pages/${encodeURIComponent(doc.slug)}`,
  ]);

  return getAdminCmsDocumentService(c, doc.id);
}

export async function archiveAdminCmsDocumentService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  version: number,
) {
  if (!staff.permissions.includes("cms:publish")) {
    throw new ForbiddenError("Missing permission: cms:publish.");
  }
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");
  if (doc.kind !== "page" || BUILTIN_PAGE_SLUGS.has(doc.slug)) {
    throw new ValidationError(
      "Built-in pages, templates, and appearance cannot be archived.",
    );
  }
  const now = Math.floor(Date.now() / 1000);
  const archived = await archiveCmsDocumentAtomic(c.env.DB, doc.id, version, now);
  if (!archived) throw new ConflictError("Concurrent archive conflict.");

  await recordAudit(c, db, {
    action: "cms.archive",
    resourceType: "cms_document",
    resourceId: doc.id,
    changes: { key: doc.key },
  });

  await bumpSyncVersions(db, ["cms"], now);
  await purgePublicEdgeCaches(c, [`/api/v1/cms/pages/${encodeURIComponent(doc.slug)}`]);

  return getAdminCmsDocumentService(c, doc.id);
}

export async function listAdminCmsRevisionsService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");
  const rows = await listCmsRevisionsForDocument(db, doc.id);
  return rows.map(formatAdminCmsRevision);
}

export async function restoreAdminCmsRevisionService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  id: string,
  input: { version: number; revisionId: string; summary?: string },
) {
  const db = createDb(c.env.DB);
  const doc = await findCmsDocumentById(db, id);
  if (!doc) throw new NotFoundError("CMS document not found.");

  const kind = doc.kind as CmsDocumentKind;
  assertStaffCanEditKind(staff, kind);

  const sourceRev = await findCmsRevisionById(db, input.revisionId);
  if (!sourceRev || sourceRev.documentId !== doc.id) {
    throw new NotFoundError("Revision not found for this document.");
  }

  const contentObj = parseJsonSafe<unknown>(sourceRev.contentJson, {});
  const seoObj = parseJsonSafe<unknown>(sourceRev.seoJson, {});
  const validatedContent = validateContentByKind(kind, contentObj);
  cmsSeoSchema.parse(seoObj);

  const refs = extractMediaReferencesFromJson(
    { content: contentObj, seo: seoObj },
    "doc",
  );
  await assertMediaIdsExist(
    db,
    refs.map((r) => r.mediaId),
  );

  const newRevisionId = crypto.randomUUID();
  const nextNumber = await getNextCmsRevisionNumber(db, doc.id);
  const now = Math.floor(Date.now() / 1000);
  const restoredTitle = sourceRev.title || doc.title;
  const restoredSlug = sourceRev.slug || doc.slug;
  const canSyncUnpublishedIdentity =
    doc.publishedRevisionId === null && doc.status === "draft";

  const okRestore = await saveCmsDraftRevisionAtomic(c.env.DB, {
    docId: doc.id,
    expectedVersion: input.version,
    revisionId: newRevisionId,
    revisionNumber: nextNumber,
    schemaVersion: validatedContent.schemaVersion,
    draftTitle: restoredTitle,
    draftSlug: restoredSlug,
    createRedirectOnSlugChange: Boolean(sourceRev.createRedirectOnSlugChange),
    updateDocIdentity: canSyncUnpublishedIdentity,
    docKey: kind === "page" ? `page:${restoredSlug}` : doc.key,
    contentJson: sourceRev.contentJson,
    seoJson: sourceRev.seoJson,
    summary:
      input.summary || `Restored from revision #${sourceRev.revisionNumber}`,
    createdBy: staff.id,
    now,
    mediaRefs: refs,
  });

  if (!okRestore) throw new ConflictError("Concurrent restore conflict.");

  await recordAudit(c, db, {
    action: "cms.restore_revision",
    resourceType: "cms_document",
    resourceId: doc.id,
    changes: {
      restoredFromRevision: sourceRev.revisionNumber,
      newRevisionNumber: nextNumber,
    },
  });

  return getAdminCmsDocumentService(c, doc.id);
}

export async function listAdminRedirectsService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  return listRedirects(db, false);
}

export async function createAdminRedirectService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  rawInput: unknown,
) {
  const input = createRedirectSchema.parse(rawInput);
  const db = createDb(c.env.DB);
  await assertNoRedirectLoop(db, input.fromPath, input.toPath);

  const now = Math.floor(Date.now() / 1000);
  const id = await upsertRedirectRow(db, {
    id: crypto.randomUUID(),
    fromPath: input.fromPath,
    toPath: input.toPath,
    statusCode: input.statusCode,
    isActive: input.isActive ? 1 : 0,
    createdBy: staff.id,
    now,
  });

  await recordAudit(c, db, {
    action: "cms.redirect_upsert",
    resourceType: "cms_redirect",
    resourceId: id,
    changes: { fromPath: input.fromPath, toPath: input.toPath },
  });

  const rows = await listRedirects(db, false);
  return rows.find((r) => r.id === id) ?? null;
}

export async function deleteAdminRedirectService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const okDelete = await deleteRedirectRow(db, id);
  if (!okDelete) throw new NotFoundError("Redirect rule not found.");
  await recordAudit(c, db, {
    action: "cms.redirect_delete",
    resourceType: "cms_redirect",
    resourceId: id,
    changes: {},
  });
  return { deleted: true, id };
}
