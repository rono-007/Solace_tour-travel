import { Hono } from "hono";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import { retrieveImageObject } from "../../services/storage/retrieve";
import { MAX_IMAGE_BYTES } from "../../services/storage/validation";
import type { AppEnv } from "../../types/env";
import { BadRequestError, NotFoundError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import { formatMediaDto } from "./mapper";
import {
  countMediaReferences,
  findMediaById,
  findPublishedMediaById,
  listMediaAssets,
} from "./repository";
import {
  listMediaQuerySchema,
  replaceMediaMetaSchema,
  uploadMediaMetaSchema,
} from "./schemas";
import {
  deleteMediaService,
  replaceMediaService,
  uploadMediaService,
} from "./service";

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

    const requestedVersion = c.req.query("v");
    const isCurrentVersion =
      requestedVersion !== undefined &&
      Number(requestedVersion) === asset.version;

    c.header("Content-Type", asset.mimeType || stored.contentType);
    c.header(
      "Cache-Control",
      isCurrentVersion
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300",
    );
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Content-Security-Policy", "default-src 'none'");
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
    const query = listMediaQuerySchema.parse(c.req.query());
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
    const refs = await countMediaReferences(db, id);
    return ok(
      c,
      { ...formatMediaDto(row), references: refs },
      200,
      undefined,
      "no-store",
    );
  });

  router.get("/:id/references", requirePermission("media:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const row = await findMediaById(db, id);
    if (!row) throw new NotFoundError("Media asset not found.");
    const refs = await countMediaReferences(db, id);
    return ok(c, refs, 200, undefined, "no-store");
  });

  router.get("/:id/raw", requirePermission("media:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const asset = await findMediaById(db, id);
    if (!asset) throw new NotFoundError("Media asset not found.");
    const stored = await retrieveImageObject(c.env, asset.objectKey);
    if (!stored) throw new NotFoundError("Media content is unavailable.");
    return new Response(stored.body as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType || stored.contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  router.post(
    "/",
    requirePermission("media:write"),
    rateLimitMiddleware({
      bucket: "media-upload",
      bindingName: "RL_MEDIA_UPLOAD",
      maxRequests: 15,
      windowSeconds: 60,
    }),
    bodyLimitMiddleware(MAX_IMAGE_BYTES + 256 * 1024),
    async (c) => {
      let formData: FormData;
      try {
        formData = await c.req.formData();
      } catch {
        throw new BadRequestError("Malformed multipart/form-data upload.");
      }

      const file = getUploadedFileField(formData);
      const meta = uploadMediaMetaSchema.parse({
        folder: formData.get("folder") ?? undefined,
        kind: formData.get("kind") ?? undefined,
        alt: formData.get("alt") ?? undefined,
        focalX: formData.get("focalX") ?? undefined,
        focalY: formData.get("focalY") ?? undefined,
        status: formData.get("status") ?? undefined,
      });

      const bytes = new Uint8Array(await file.arrayBuffer());
      const created = await uploadMediaService(c, c.get("staff")!, {
        bytes,
        declaredMimeType: file.type || undefined,
        meta,
      });
      return ok(c, created, 201, undefined, "no-store");
    },
  );

  router.put(
    "/:id",
    requirePermission("media:write"),
    rateLimitMiddleware({
      bucket: "media-upload",
      bindingName: "RL_MEDIA_UPLOAD",
      maxRequests: 15,
      windowSeconds: 60,
    }),
    bodyLimitMiddleware(MAX_IMAGE_BYTES + 256 * 1024),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const contentType = c.req.header("Content-Type") || "";
      let meta: ReturnType<typeof replaceMediaMetaSchema.parse>;
      let newFileBytes: Uint8Array | null = null;
      let declaredMime: string | undefined;

      if (contentType.includes("multipart/form-data")) {
        let formData: FormData;
        try {
          formData = await c.req.formData();
        } catch {
          throw new BadRequestError("Malformed multipart/form-data upload.");
        }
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
        meta = replaceMediaMetaSchema.parse({
          version: formData.get("version"),
          folder: formData.get("folder") ?? undefined,
          kind: formData.get("kind") ?? undefined,
          alt: formData.get("alt") ?? undefined,
          focalX: formData.get("focalX") ?? undefined,
          focalY: formData.get("focalY") ?? undefined,
          status: formData.get("status") ?? undefined,
        });
      } else {
        meta = replaceMediaMetaSchema.parse(await c.req.json());
      }

      const updated = await replaceMediaService(c, id, {
        newFileBytes,
        declaredMime,
        meta,
      });
      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.delete(
    "/:id",
    requirePermission("media:delete"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const result = await deleteMediaService(c, id);
      return ok(c, result, 200, undefined, "no-store");
    },
  );

  return router;
}
