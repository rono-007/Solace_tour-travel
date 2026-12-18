import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import { mediaAssets } from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { deleteImageObject } from "../../services/storage/delete";
import { retrieveImageObject } from "../../services/storage/retrieve";
import type { MediaFolder, MediaKind } from "../../services/storage/types";
import { uploadImageObject } from "../../services/storage/upload";
import { MAX_IMAGE_BYTES } from "../../services/storage/validation";
import type { AppEnv } from "../../types/env";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../utils/errors";
import { paginationQuerySchema } from "../../utils/pagination";
import { ok } from "../../utils/response";
import { publishStatusSchema, uuidSchema } from "../../validators/common";
import { recordAudit } from "../audit/service";
import {
  countMediaReferences,
  findMediaById,
  findPublishedMediaById,
  listMediaAssets,
} from "./repository";

const listQuerySchema = paginationQuerySchema.extend({
  status: publishStatusSchema.optional(),
});

const uploadMetaSchema = z.object({
  folder: z.enum(["tours", "destinations", "promotions"]).default("tours"),
  kind: z.enum(["cover", "gallery", "banner"]).default("cover"),
  alt: z.string().trim().max(240).default(""),
  focalX: z.coerce.number().min(0).max(1).default(0.5),
  focalY: z.coerce.number().min(0).max(1).default(0.5),
  status: publishStatusSchema.default("draft"),
});

const replaceMetaSchema = z.object({
  version: z.coerce.number().int().min(1),
  folder: z.enum(["tours", "destinations", "promotions"]).optional(),
  kind: z.enum(["cover", "gallery", "banner"]).optional(),
  alt: z.string().trim().max(240).optional(),
  focalX: z.coerce.number().min(0).max(1).optional(),
  focalY: z.coerce.number().min(0).max(1).optional(),
  status: publishStatusSchema.optional(),
});

function formatMediaDto(row: typeof mediaAssets.$inferSelect) {
  return {
    id: row.id,
    objectKey: row.objectKey,
    url: row.url,
    alt: row.alt,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    focalX: row.focalX,
    focalY: row.focalY,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getUploadedFileField(formData: FormData): File {
  const entry = formData.get("file") as unknown;
  if (
    !entry ||
    typeof entry === "string" ||
    typeof (entry as File).arrayBuffer !== "function"
  ) {
    throw new BadRequestError("Multipart field 'file' is required.");
  }
  return entry as File;
}

export function createPublicMediaRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/:id", async (c) => {
    const parsed = uuidSchema.safeParse(c.req.param("id"));
    if (!parsed.success) {
      throw new NotFoundError("Media asset not found.");
    }

    const db = createDb(c.env.DB);
    const asset = await findPublishedMediaById(db, parsed.data);
    if (!asset) {
      throw new NotFoundError("Media asset not found.");
    }

    const stored = await retrieveImageObject(c.env, asset.objectKey);
    if (!stored) {
      throw new NotFoundError("Media content is unavailable.");
    }

    c.header("Content-Type", asset.mimeType || stored.contentType);
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    c.header("X-Content-Type-Options", "nosniff");
    if (stored.etag) c.header("ETag", stored.etag);
    if (stored.contentLength !== undefined) {
      c.header("Content-Length", String(stored.contentLength));
    }

    return new Response(stored.body as BodyInit, {
      status: 200,
      headers: c.res.headers,
    });
  });

  return router;
}

export function createAdminMediaRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("media:read"), async (c) => {
    const query = listQuerySchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const rows = await listMediaAssets(db, {
      status: query.status,
      limit: query.limit,
      offset,
    });
    return ok(
      c,
      rows.map(formatMediaDto),
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  router.get("/:id", requirePermission("media:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const row = await findMediaById(db, id);
    if (!row) throw new NotFoundError("Media asset not found.");
    return ok(c, formatMediaDto(row), 200, undefined, "no-store");
  });

  router.post(
    "/",
    requirePermission("media:write"),
    bodyLimitMiddleware(MAX_IMAGE_BYTES + 256 * 1024),
    async (c) => {
      const formData = await c.req.formData();
      const file = getUploadedFileField(formData);
      const meta = uploadMetaSchema.parse({
        folder: formData.get("folder") ?? undefined,
        kind: formData.get("kind") ?? undefined,
        alt: formData.get("alt") ?? undefined,
        focalX: formData.get("focalX") ?? undefined,
        focalY: formData.get("focalY") ?? undefined,
        status: formData.get("status") ?? undefined,
      });

      const bytes = new Uint8Array(await file.arrayBuffer());
      const mediaId = crypto.randomUUID();
      const uploaded = await uploadImageObject(c.env, {
        mediaId,
        folder: meta.folder as MediaFolder,
        kind: meta.kind as MediaKind,
        bytes,
        declaredMimeType: file.type || undefined,
      });

      const db = createDb(c.env.DB);
      const now = Math.floor(Date.now() / 1000);
      const publicUrl = `/api/v1/media/${mediaId}`;

      try {
        await db.insert(mediaAssets).values({
          id: mediaId,
          objectKey: uploaded.objectKey,
          url: publicUrl,
          alt: meta.alt,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          width: uploaded.width,
          height: uploaded.height,
          focalX: meta.focalX,
          focalY: meta.focalY,
          status: meta.status,
          uploadedBy: c.get("staff")?.id ?? null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      } catch (dbErr) {
        // Prevent orphaned S3 object if DB write fails
        try {
          await deleteImageObject(c.env, uploaded.objectKey);
        } catch {
          /* best effort cleanup */
        }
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
          status: meta.status,
        },
      });

      const created = await findMediaById(db, mediaId);
      if (!created) throw new NotFoundError("Media creation failed.");
      return ok(c, formatMediaDto(created), 201, undefined, "no-store");
    },
  );

  router.put(
    "/:id",
    requirePermission("media:write"),
    bodyLimitMiddleware(MAX_IMAGE_BYTES + 256 * 1024),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const db = createDb(c.env.DB);
      const existing = await findMediaById(db, id);
      if (!existing) throw new NotFoundError("Media asset not found.");

      const contentType = c.req.header("Content-Type") || "";
      let metaInput: z.infer<typeof replaceMetaSchema>;
      let newFileBytes: Uint8Array | null = null;
      let declaredMime: string | undefined;

      if (contentType.includes("multipart/form-data")) {
        const formData = await c.req.formData();
        const maybeFile = formData.get("file") as unknown;
        if (
          maybeFile &&
          typeof maybeFile !== "string" &&
          typeof (maybeFile as File).arrayBuffer === "function" &&
          (maybeFile as File).size > 0
        ) {
          const fileObj = maybeFile as File;
          newFileBytes = new Uint8Array(await fileObj.arrayBuffer());
          declaredMime = fileObj.type || undefined;
        }
        metaInput = replaceMetaSchema.parse({
          version: formData.get("version"),
          folder: formData.get("folder") ?? undefined,
          kind: formData.get("kind") ?? undefined,
          alt: formData.get("alt") ?? undefined,
          focalX: formData.get("focalX") ?? undefined,
          focalY: formData.get("focalY") ?? undefined,
          status: formData.get("status") ?? undefined,
        });
      } else {
        metaInput = replaceMetaSchema.parse(await c.req.json());
      }

      if (existing.version !== metaInput.version) {
        throw new ConflictError("Media asset was modified by another session.");
      }

      let nextObjectKey = existing.objectKey;
      let nextMime = existing.mimeType;
      let nextSize = existing.sizeBytes;
      let nextWidth = existing.width;
      let nextHeight = existing.height;
      let newlyUploadedKey: string | null = null;

      if (newFileBytes) {
        const inferredFolder = (metaInput.folder ||
          existing.objectKey.split("/")[0] ||
          "tours") as MediaFolder;
        const inferredKind = (metaInput.kind ||
          (existing.objectKey.includes("/gallery/")
            ? "gallery"
            : existing.objectKey.includes("/banner.")
              ? "banner"
              : "cover")) as MediaKind;

        const uploaded = await uploadImageObject(c.env, {
          mediaId: id,
          folder: inferredFolder,
          kind: inferredKind,
          variantUuid: crypto.randomUUID(),
          bytes: newFileBytes,
          declaredMimeType: declaredMime,
        });
        nextObjectKey = uploaded.objectKey;
        nextMime = uploaded.mimeType;
        nextSize = uploaded.sizeBytes;
        nextWidth = uploaded.width;
        nextHeight = uploaded.height;
        newlyUploadedKey = uploaded.objectKey;
      }

      const now = Math.floor(Date.now() / 1000);
      try {
        const updated = await db
          .update(mediaAssets)
          .set({
            objectKey: nextObjectKey,
            mimeType: nextMime,
            sizeBytes: nextSize,
            width: nextWidth,
            height: nextHeight,
            alt: metaInput.alt ?? existing.alt,
            focalX: metaInput.focalX ?? existing.focalX,
            focalY: metaInput.focalY ?? existing.focalY,
            status: metaInput.status ?? existing.status,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(
            and(
              eq(mediaAssets.id, id),
              eq(mediaAssets.version, metaInput.version),
            ),
          )
          .returning();

        if (!updated[0]) {
          throw new ConflictError("Concurrent media update detected.");
        }
      } catch (err) {
        if (newlyUploadedKey && newlyUploadedKey !== existing.objectKey) {
          try {
            await deleteImageObject(c.env, newlyUploadedKey);
          } catch {
            /* best effort cleanup */
          }
        }
        throw err;
      }

      if (newlyUploadedKey && newlyUploadedKey !== existing.objectKey) {
        try {
          if (!existing.objectKey.startsWith("seed/")) {
      await deleteImageObject(c.env, existing.objectKey);
    }
        } catch {
          /* non-fatal cleanup failure; old object is no longer referenced */
        }
      }

      await recordAudit(c, db, {
        action: "media.update",
        resourceType: "media_asset",
        resourceId: id,
        changes: {
          replacedObject: Boolean(newlyUploadedKey),
          status: metaInput.status ?? existing.status,
        },
      });

      const refreshed = await findMediaById(db, id);
      return ok(c, formatMediaDto(refreshed!), 200, undefined, "no-store");
    },
  );

  router.delete("/:id", requirePermission("media:delete"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const existing = await findMediaById(db, id);
    if (!existing) throw new NotFoundError("Media asset not found.");

    const refs = await countMediaReferences(db, id);
    if (refs.destinations + refs.packages + refs.promotions > 0) {
      throw new ConflictError(
        `Cannot delete media asset while referenced by ${refs.destinations} destination(s), ${refs.packages} package(s), and ${refs.promotions} promotion(s).`,
      );
    }

    if (!existing.objectKey.startsWith("seed/")) {
      await deleteImageObject(c.env, existing.objectKey);
    }

    const now = Math.floor(Date.now() / 1000);
    await db
      .update(mediaAssets)
      .set({ deletedAt: now, status: "archived", updatedAt: now })
      .where(eq(mediaAssets.id, id));

    await recordAudit(c, db, {
      action: "media.delete",
      resourceType: "media_asset",
      resourceId: id,
      changes: { objectKey: existing.objectKey },
    });

    return ok(c, { deleted: true }, 200, undefined, "no-store");
  });

  // Expose validation errors cleanly if someone passes invalid query
  router.onError((err) => {
    if (err instanceof ValidationError) throw err;
    throw err;
  });

  return router;
}
