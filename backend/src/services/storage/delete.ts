import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import type { AppBindings } from "../../types/env";
import { createS3Client } from "./client";

const STORAGE_OPERATION_TIMEOUT_MS = 10_000;

export async function deleteImageObject(
  bindings: AppBindings,
  objectKey: string,
): Promise<void> {
  const { client, config } = createS3Client(bindings);
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    }),
    { abortSignal: AbortSignal.timeout(STORAGE_OPERATION_TIMEOUT_MS) },
  );
}
