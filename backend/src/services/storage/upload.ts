import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getMediaKeyPrefix } from "../../config/env";
import type { AppBindings } from "../../types/env";
import { ServiceUnavailableError } from "../../utils/errors";
import { createS3Client } from "./client";
import type {
  MediaFolder,
  MediaKind,
  StoredObjectResult,
} from "./types";
import { buildMediaObjectKey, validateImageUpload } from "./validation";

const STORAGE_OPERATION_TIMEOUT_MS = 10_000;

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
  const prefix = getMediaKeyPrefix(bindings);
  const objectKey = buildMediaObjectKey(
    input.folder,
    input.mediaId,
    validated.extension,
    input.kind ?? "cover",
    input.variantUuid || crypto.randomUUID(),
    prefix,
  );

  const { client, config } = createS3Client(bindings);
  let result;
  try {
    result = await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
        Body: validated.bytes,
        ContentType: validated.mimeType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
      { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
    );
  } catch (err) {
    const s3Err = err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
    const code = s3Err?.Code || s3Err?.name || "UploadError";
    const status = s3Err?.$metadata?.httpStatusCode;
    console.error(
      JSON.stringify({
        level: "error",
        event: "s3_put_failed",
        code,
        status: status ?? null,
      }),
    );
    throw new ServiceUnavailableError(
      `Object storage upload failed (${code}${status ? ` ${status}` : ""}).`,
    );
  }

  return {
    objectKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    width: validated.width,
    height: validated.height,
    etag: result.ETag,
  };
}
