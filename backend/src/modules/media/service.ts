import type { Context } from "hono";
import { createDb } from "../../database/client";
import { mediaAssets } from "../../database/schema";
import { enqueueMediaCleanupJob } from "../../jobs/process-cleanup";
import { deleteImageObject } from "../../services/storage/delete";
import { objectExists } from "../../services/storage/retrieve";
import type { MediaFolder, MediaKind } from "../../services/storage/types";
import { uploadImageObject } from "../../services/storage/upload";
import type { AppEnv, AuthStaff } from "../../types/env";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../utils/errors";
import { recordAudit } from "../audit/service";
import { buildVersionedMediaUrl, formatMediaDto } from "./mapper";
import {
  countMediaReferences,
  findMediaById,
  softDeleteMediaAsset,
  updateMediaAssetOptimistic,
} from "./repository";
import type { ReplaceMediaMeta, UploadMediaMeta } from "./schemas";

async function cleanupOrEnqueue(
  c: Context<AppEnv>,
  objectKey: string,
  mediaId: string,
  reason: string,
) {
  if (objectKey.startsWith("seed/")) return;
  try {
    await deleteImageObject(c.env, objectKey);
  } catch (err) {
    try {
      await enqueueMediaCleanupJob(c.env, {
        objectKey,
        mediaId,
        reason,
        errorMessage: err instanceof Error ? err.name : "DELETE_FAILED",
      });
    } catch {
      /* cleanup queue write failure logged softly below */
    }
  }
}

function inferFolderAndKind(
  objectKey: string,
  overrideFolder?: MediaFolder,
  overrideKind?: MediaKind,
): { folder: MediaFolder; kind: MediaKind } {
  const parts = objectKey.split("/");
  const hasPrefix = ["dev", "staging", "prod"].includes(parts[0] || "");
  const folderRaw = hasPrefix ? parts[1] : parts[0];
  const folder = (overrideFolder ||
    (folderRaw === "destinations" || folderRaw === "promotions"
      ? folderRaw
      : "tours")) as MediaFolder;

  const kind = (overrideKind ||
    (objectKey.includes("/gallery/")
      ? "gallery"
      : objectKey.includes("-banner.") || objectKey.includes("/banner.")
        ? "banner"
        : "cover")) as MediaKind;

  return { folder, kind };
}

export async function uploadMediaService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  input: {
    bytes: Uint8Array;
    declaredMimeType?: string;
    meta: UploadMediaMeta;
  },
) {
  const mediaId = crypto.randomUUID();
  const variantUuid = crypto.randomUUID();
  const uploaded = await uploadImageObject(c.env, {
    mediaId,
    folder: input.meta.folder as MediaFolder,
    kind: input.meta.kind as MediaKind,
    variantUuid,
    bytes: input.bytes,
    declaredMimeType: input.declaredMimeType,
  });

  const confirmed = await objectExists(c.env, uploaded.objectKey);
  if (!confirmed) {
    await cleanupOrEnqueue(c, uploaded.objectKey, mediaId, "unverified_upload");
    throw new ServiceUnavailableError(
      "Uploaded image could not be verified in object storage.",
    );
  }

  const db = createDb(c.env.DB);
  const now = Math.floor(Date.now() / 1000);
  const publicUrl = buildVersionedMediaUrl(mediaId, 1);

  try {
    await db.insert(mediaAssets).values({
      id: mediaId,
      objectKey: uploaded.objectKey,
      url: publicUrl,
      alt: input.meta.alt,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      width: uploaded.width,
      height: uploaded.height,
      focalX: input.meta.focalX,
      focalY: input.meta.focalY,
      status: input.meta.status,
      uploadedBy: staff.id,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
  } catch (dbErr) {
    await cleanupOrEnqueue(c, uploaded.objectKey, mediaId, "db_insert_failed");
    throw dbErr;
  }

  await recordAudit(c, db, {
    action: "media.upload",
    resourceType: "media_asset",
    resourceId: mediaId,
    changes: {
      objectKey: uploaded.objectKey,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      status: input.meta.status,
    },
  });

  const created = await findMediaById(db, mediaId);
  if (!created) throw new NotFoundError("Media creation failed.");
  return formatMediaDto(created);
}

export async function replaceMediaService(
  c: Context<AppEnv>,
  id: string,
  input: {
    newFileBytes: Uint8Array | null;
    declaredMime?: string;
    meta: ReplaceMediaMeta;
  },
) {
  const db = createDb(c.env.DB);
  const existing = await findMediaById(db, id);
  if (!existing) throw new NotFoundError("Media asset not found.");
  if (existing.version !== input.meta.version) {
    throw new ConflictError("Media asset was modified by another session.");
  }

  let nextObjectKey = existing.objectKey;
  let nextMime = existing.mimeType;
  let nextSize = existing.sizeBytes;
  let nextWidth = existing.width;
  let nextHeight = existing.height;
  let newlyUploadedKey: string | null = null;

  if (input.newFileBytes) {
    // Step 1: Upload under a brand-new immutable object key (never overwrite old object)
    const { folder, kind } = inferFolderAndKind(
      existing.objectKey,
      input.meta.folder as MediaFolder | undefined,
      input.meta.kind as MediaKind | undefined,
    );
    const uploaded = await uploadImageObject(c.env, {
      mediaId: id,
      folder,
      kind,
      variantUuid: crypto.randomUUID(),
      bytes: input.newFileBytes,
      declaredMimeType: input.declaredMime,
    });

    // Step 2: Confirm uploaded object persisted in Neon S3
    const verified = await objectExists(c.env, uploaded.objectKey);
    if (!verified) {
      await cleanupOrEnqueue(c, uploaded.objectKey, id, "unverified_replace");
      throw new ServiceUnavailableError(
        "Replacement image could not be verified in object storage.",
      );
    }

    nextObjectKey = uploaded.objectKey;
    nextMime = uploaded.mimeType;
    nextSize = uploaded.sizeBytes;
    nextWidth = uploaded.width;
    nextHeight = uploaded.height;
    newlyUploadedKey = uploaded.objectKey;
  }

  // Step 3 & 4: Conditionally update D1 metadata & versioned URL and confirm success
  const nextVersion = existing.version + 1;
  const now = Math.floor(Date.now() / 1000);
  let updatedRow: typeof mediaAssets.$inferSelect | null = null;

  try {
    updatedRow = await updateMediaAssetOptimistic(db, {
      id,
      expectedVersion: input.meta.version,
      objectKey: nextObjectKey,
      url: buildVersionedMediaUrl(id, nextVersion),
      mimeType: nextMime,
      sizeBytes: nextSize,
      width: nextWidth,
      height: nextHeight,
      alt: input.meta.alt ?? existing.alt,
      focalX: input.meta.focalX ?? existing.focalX,
      focalY: input.meta.focalY ?? existing.focalY,
      status: input.meta.status ?? existing.status,
      now,
    });

    if (!updatedRow) {
      throw new ConflictError("Concurrent media update detected.");
    }
  } catch (err) {
    // Roll back newly uploaded replacement without losing the previous valid image
    if (newlyUploadedKey && newlyUploadedKey !== existing.objectKey) {
      await cleanupOrEnqueue(c, newlyUploadedKey, id, "db_conflict_rollback");
    }
    throw err;
  }

  // Step 5: Delete or enqueue old S3 key now that D1 points to the new valid object
  if (newlyUploadedKey && newlyUploadedKey !== existing.objectKey) {
    await cleanupOrEnqueue(c, existing.objectKey, id, "replacement");
  }

  await recordAudit(c, db, {
    action: "media.update",
    resourceType: "media_asset",
    resourceId: id,
    changes: {
      replacedObject: Boolean(newlyUploadedKey),
      status: updatedRow.status,
      version: updatedRow.version,
    },
  });

  return formatMediaDto(updatedRow);
}

export async function deleteMediaService(c: Context<AppEnv>, id: string) {
  const db = createDb(c.env.DB);
  const existing = await findMediaById(db, id);
  if (!existing) throw new NotFoundError("Media asset not found.");

  const refs = await countMediaReferences(db, id);
  if (refs.destinations + refs.packages + refs.promotions + refs.cmsDocuments > 0) {
    throw new ConflictError(
      `Cannot delete media asset while referenced by ${refs.destinations} destination(s), ${refs.packages} package(s), ${refs.promotions} promotion(s), and ${refs.cmsDocuments} CMS document(s).`,
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const deleted = await softDeleteMediaAsset(db, id, existing.version, now);
  if (!deleted) {
    throw new ConflictError("Concurrent update during media deletion.");
  }

  await cleanupOrEnqueue(c, existing.objectKey, id, "media_deleted");

  await recordAudit(c, db, {
    action: "media.delete",
    resourceType: "media_asset",
    resourceId: id,
    changes: { objectKey: existing.objectKey },
  });

  return { deleted: true, version: deleted.version };
}
