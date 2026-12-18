import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { AppBindings } from "../../types/env";
import { createS3Client } from "./client";
import type {
  MediaFolder,
  MediaKind,
  StoredObjectResult,
} from "./types";
import { buildMediaObjectKey, validateImageUpload } from "./validation";

export interface UploadImageInput {
  mediaId: string;
  folder: MediaFolder;
  kind?: MediaKind;
  variantUuid?: string;
  bytes: Uint8Array;
  declaredMimeType?: string;
}

export async function uploadImageObject(
  bindings: AppBindings,
  input: UploadImageInput,
): Promise<StoredObjectResult> {
  const validated = validateImageUpload(input.bytes, input.declaredMimeType);
  const objectKey = buildMediaObjectKey(
    input.folder,
    input.mediaId,
    validated.extension,
    input.kind ?? "cover",
    input.variantUuid,
  );

  const { client, config } = createS3Client(bindings);
  const result = await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
      Body: validated.bytes,
      ContentType: validated.mimeType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return {
    objectKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    width: validated.width,
    height: validated.height,
    etag: result.ETag,
  };
}

export async function uploadImageAtKey(
  bindings: AppBindings,
  objectKey: string,
  bytes: Uint8Array,
  declaredMimeType?: string,
): Promise<StoredObjectResult> {
  const validated = validateImageUpload(bytes, declaredMimeType);
  const { client, config } = createS3Client(bindings);
  const result = await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
      Body: validated.bytes,
      ContentType: validated.mimeType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return {
    objectKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    width: validated.width,
    height: validated.height,
    etag: result.ETag,
  };
}
