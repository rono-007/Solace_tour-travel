import { S3Client } from "@aws-sdk/client-s3";
import { requireStorageConfig, type StorageConfig } from "../../config/env";
import type { AppBindings } from "../../types/env";

export function createS3Client(bindings: AppBindings): {
  client: S3Client;
  config: StorageConfig;
} {
  const config = requireStorageConfig(bindings);
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  return { client, config };
}
