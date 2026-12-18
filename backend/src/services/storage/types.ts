export type AllowedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/avif";

export type ImageExtension = "jpg" | "png" | "webp" | "avif";

export type MediaFolder = "tours" | "destinations" | "promotions";

export type MediaKind = "cover" | "gallery" | "banner";

export interface ValidatedImage {
  bytes: Uint8Array;
  mimeType: AllowedImageMime;
  extension: ImageExtension;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface StoredObjectResult {
  objectKey: string;
  mimeType: AllowedImageMime;
  sizeBytes: number;
  width: number;
  height: number;
  etag?: string;
}

export interface RetrievedObject {
  body: ReadableStream<Uint8Array> | Uint8Array;
  contentType: string;
  contentLength?: number;
  etag?: string;
}
