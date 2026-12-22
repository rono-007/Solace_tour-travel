import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import type { AppBindings } from "../../types/env";
import { ServiceUnavailableError } from "../../utils/errors";
import { createS3Client } from "./client";
import type { RetrievedObject } from "./types";

const STORAGE_OPERATION_TIMEOUT_MS = 10_000;

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === "NoSuchKey" ||
    err.name === "NotFound" ||
    err.$metadata?.httpStatusCode === 404
  );
}

export async function retrieveImageObject(
  bindings: AppBindings,
  objectKey: string,
): Promise<RetrievedObject | null> {
  const { client, config } = createS3Client(bindings);
  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
      }),
      { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
    );
    if (!response.Body) return null;

    let body: ReadableStream<Uint8Array> | Uint8Array;
    if (typeof response.Body.transformToWebStream === "function") {
      body = response.Body.transformToWebStream();
    } else {
      body = await response.Body.transformToByteArray();
    }

    return {
      body,
      contentType: response.ContentType || "application/octet-stream",
      contentLength: response.ContentLength,
      etag: response.ETag,
    };
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

export async function objectExists(
  bindings: AppBindings,
  objectKey: string,
): Promise<boolean> {
  const { client, config } = createS3Client(bindings);
  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
      }),
      { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
    );
    return true;
  } catch (error) {
    if (isNotFoundError(error)) return false;
    const s3Err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
    if (s3Err?.$metadata?.httpStatusCode === 403) {
      // Use the same ordinary GET as public image delivery. Some endpoints
      // handle metadata or ranged requests differently from full reads.
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: objectKey }),
          { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
        );
        const bytes = await response.Body?.transformToByteArray();
        return Boolean(bytes?.byteLength);
      } catch (getErr) {
        if (isNotFoundError(getErr)) return false;
        const gErr = getErr as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
        const gCode = gErr?.Code || gErr?.name || "GetError";
        const gStatus = gErr?.$metadata?.httpStatusCode;
        if (gStatus === 403) {
          throw new ServiceUnavailableError(
            "Storage accepted the upload but denied GetObject. Check read access for the backend Worker credential on the configured Neon bucket and media prefix.",
          );
        }
        throw new ServiceUnavailableError(
          `Object storage read verification failed (${gCode}${gStatus ? ` ${gStatus}` : ""}).`,
        );
      }
    }
    const code = s3Err?.Code || s3Err?.name || "HeadError";
    const status = s3Err?.$metadata?.httpStatusCode;
    throw new ServiceUnavailableError(
      `Object storage verification failed (${code}${status ? ` ${status}` : ""}).`,
    );
  }
}
