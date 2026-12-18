import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import type { AppBindings } from "../../types/env";
import { createS3Client } from "./client";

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
  );
}
