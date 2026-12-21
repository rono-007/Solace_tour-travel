import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import type { AppBindings } from "../../types/env";
import { createS3Client } from "./client";

const STORAGE_OPERATION_TIMEOUT_MS = 10_000;

export async function deleteImageObject(
  bindings: AppBindings,
  objectKey: string,
): Promise<void> {
  const { client, config } = createS3Client(bindings);
  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
      }),
      { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
    );
  } catch (err: unknown) {
    const candidate = err as {
      name?: string;
      Code?: string;
      $metadata?: { httpStatusCode?: number };
    };
    if (
      candidate?.name === "NoSuchKey" ||
      candidate?.name === "NotFound" ||
      candidate?.Code === "NoSuchKey" ||
      candidate?.$metadata?.httpStatusCode === 404
    ) {
      return;
    }
    throw err;
  }
}
