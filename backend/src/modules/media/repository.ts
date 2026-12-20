import { and, desc, eq, inArray, isNull, like, or } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  cmsDocuments,
  cmsMediaReferences,
  destinations,
  mediaAssets,
  specialPackages,
  tourPackages,
} from "../../database/schema";

export async function findMediaById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, id), isNull(mediaAssets.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findPublishedMediaById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.id, id),
        eq(mediaAssets.status, "published"),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listMediaAssets(
  db: AppDatabase,
  options: { status?: string; limit: number; offset: number },
) {
  const conditions = [isNull(mediaAssets.deletedAt)];
  if (options.status) {
    conditions.push(eq(mediaAssets.status, options.status));
  }
  return db
    .select()
    .from(mediaAssets)
    .where(and(...conditions))
    .orderBy(desc(mediaAssets.createdAt))
    .limit(options.limit)
    .offset(options.offset);
}

export interface MediaReferenceDetail {
  ownerType: string;
  ownerId: string;
  title: string;
  slug: string;
  scope: "live" | "draft";
  fieldPath: string;
}

export async function countMediaReferences(
  db: AppDatabase,
  mediaId: string,
): Promise<{
  destinations: number;
  packages: number;
  promotions: number;
  cmsDocuments: number;
  inUse: boolean;
  items: MediaReferenceDetail[];
}> {
  const [destRefs, pkgRefs, promoRefs, cmsRefs] = await Promise.all([
    db
      .select({
        id: destinations.id,
        name: destinations.name,
        slug: destinations.slug,
        status: destinations.status,
      })
      .from(destinations)
      .where(
        and(
          eq(destinations.coverImageId, mediaId),
          isNull(destinations.deletedAt),
        ),
      ),
    db
      .select({
        id: tourPackages.id,
        title: tourPackages.title,
        slug: tourPackages.slug,
        status: tourPackages.status,
        coverImageId: tourPackages.coverImageId,
        galleryJson: tourPackages.galleryJson,
        draftJson: tourPackages.draftJson,
      })
      .from(tourPackages)
      .where(
        and(
          or(
            eq(tourPackages.coverImageId, mediaId),
            like(tourPackages.galleryJson, `%${mediaId}%`),
            like(tourPackages.draftJson, `%${mediaId}%`),
          ),
          isNull(tourPackages.deletedAt),
        ),
      ),
    db
      .select({
        id: specialPackages.id,
        headline: specialPackages.headline,
        enabled: specialPackages.enabled,
      })
      .from(specialPackages)
      .where(
        and(
          eq(specialPackages.bannerImageId, mediaId),
          isNull(specialPackages.deletedAt),
        ),
      ),
    db
      .select({
        sourceType: cmsMediaReferences.sourceType,
        sourceId: cmsMediaReferences.sourceId,
        fieldPath: cmsMediaReferences.fieldPath,
        docKind: cmsDocuments.kind,
        docTitle: cmsDocuments.title,
        docSlug: cmsDocuments.slug,
      })
      .from(cmsMediaReferences)
      .innerJoin(cmsDocuments, eq(cmsMediaReferences.sourceId, cmsDocuments.id))
      .where(
        and(
          eq(cmsMediaReferences.mediaId, mediaId),
          inArray(cmsMediaReferences.sourceType, [
            "document",
            "document_draft",
            "document_published",
          ]),
          isNull(cmsDocuments.deletedAt),
        ),
      ),
  ]);

  const items: MediaReferenceDetail[] = [];

  for (const d of destRefs) {
    items.push({
      ownerType: "destination",
      ownerId: d.id,
      title: d.name,
      slug: d.slug,
      scope: d.status === "published" ? "live" : "draft",
      fieldPath: "coverImageId",
    });
  }

  for (const p of pkgRefs) {
    const inLiveFields =
      p.coverImageId === mediaId || p.galleryJson.includes(mediaId);
    const inDraft = Boolean(p.draftJson && p.draftJson.includes(mediaId));
    if (inLiveFields) {
      items.push({
        ownerType: "tour",
        ownerId: p.id,
        title: p.title,
        slug: p.slug,
        scope: p.status === "published" ? "live" : "draft",
        fieldPath: p.coverImageId === mediaId ? "coverImageId" : "gallery",
      });
    }
    if (inDraft) {
      items.push({
        ownerType: "tour",
        ownerId: p.id,
        title: p.title,
        slug: p.slug,
        scope: "draft",
        fieldPath: "draftJson",
      });
    }
  }

  for (const pr of promoRefs) {
    items.push({
      ownerType: "promotion",
      ownerId: pr.id,
      title: pr.headline,
      slug: "",
      scope: pr.enabled === 1 ? "live" : "draft",
      fieldPath: "bannerImageId",
    });
  }

  const distinctCmsDocs = new Set<string>();
  for (const ref of cmsRefs) {
    distinctCmsDocs.add(ref.sourceId);
    items.push({
      ownerType: `cms_${ref.docKind}`,
      ownerId: ref.sourceId,
      title: ref.docTitle,
      slug: ref.docSlug,
      scope: ref.sourceType === "document_published" ? "live" : "draft",
      fieldPath: ref.fieldPath,
    });
  }

  return {
    destinations: destRefs.length,
    packages: pkgRefs.length,
    promotions: promoRefs.length,
    cmsDocuments: distinctCmsDocs.size,
    inUse:
      destRefs.length + pkgRefs.length + promoRefs.length + distinctCmsDocs.size >
      0,
    items,
  };
}

export async function updateMediaAssetOptimistic(
  db: AppDatabase,
  params: {
    id: string;
    expectedVersion: number;
    objectKey: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    alt: string;
    focalX: number;
    focalY: number;
    status: string;
    now: number;
  },
) {
  const updated = await db
    .update(mediaAssets)
    .set({
      objectKey: params.objectKey,
      url: params.url,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      width: params.width,
      height: params.height,
      alt: params.alt,
      focalX: params.focalX,
      focalY: params.focalY,
      status: params.status,
      version: params.expectedVersion + 1,
      updatedAt: params.now,
    })
    .where(
      and(
        eq(mediaAssets.id, params.id),
        eq(mediaAssets.version, params.expectedVersion),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .returning();

  return updated[0] ?? null;
}

export async function softDeleteMediaAsset(
  db: AppDatabase,
  id: string,
  expectedVersion: number,
  now: number,
) {
  const rows = await db
    .update(mediaAssets)
    .set({
      deletedAt: now,
      status: "archived",
      version: expectedVersion + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(mediaAssets.id, id),
        eq(mediaAssets.version, expectedVersion),
        isNull(mediaAssets.deletedAt),
      ),
    )
    .returning({ id: mediaAssets.id, version: mediaAssets.version });
  return rows[0] ?? null;
}
