import type {
  AllowedImageMime,
  ImageExtension,
  MediaFolder,
  MediaKind,
  ValidatedImage,
} from "./types";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_IMAGE_BYTES = 64;
export const MAX_IMAGE_DIMENSION = 8000;

const MIME_TO_EXT: Record<AllowedImageMime, ImageExtension> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export class MediaValidationError extends Error {
  status = 422 as const;
}

function readU16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << 8) | (buf[offset + 1] ?? 0);
}

function readU32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] ?? 0) * 16777216) +
    (((buf[offset + 1] ?? 0) << 16) |
      ((buf[offset + 2] ?? 0) << 8) |
      (buf[offset + 3] ?? 0))
  );
}

function readU16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function matchAscii(buf: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > buf.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (buf[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function parsePngDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    return null;
  }
  if (!matchAscii(buf, 12, "IHDR")) return null;
  const width = readU32BE(buf, 16);
  const height = readU32BE(buf, 20);
  return { width, height };
}

function parseJpegDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    return null;
  }
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;
    const marker = buf[offset] ?? 0;
    offset += 1;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00) continue;
    if (offset + 2 > buf.length) break;
    const segLength = readU16BE(buf, offset);
    if (segLength < 2 || offset + segLength > buf.length) break;
    // Start Of Frame markers carrying image dimensions
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (offset + 7 > buf.length) return null;
      const height = readU16BE(buf, offset + 3);
      const width = readU16BE(buf, offset + 5);
      return { width, height };
    }
    offset += segLength;
  }
  return null;
}

function parseWebpDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  if (!matchAscii(buf, 0, "RIFF") || !matchAscii(buf, 8, "WEBP")) return null;

  if (matchAscii(buf, 12, "VP8X")) {
    const w = 1 + ((buf[24] ?? 0) | ((buf[25] ?? 0) << 8) | ((buf[26] ?? 0) << 16));
    const h = 1 + ((buf[27] ?? 0) | ((buf[28] ?? 0) << 8) | ((buf[29] ?? 0) << 16));
    return { width: w, height: h };
  }
  if (matchAscii(buf, 12, "VP8 ")) {
    if (buf.length < 30) return null;
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    const width = readU16LE(buf, 26) & 0x3fff;
    const height = readU16LE(buf, 28) & 0x3fff;
    return { width, height };
  }
  if (matchAscii(buf, 12, "VP8L")) {
    if (buf.length < 25 || buf[20] !== 0x2f) return null;
    const b1 = buf[21] ?? 0;
    const b2 = buf[22] ?? 0;
    const b3 = buf[23] ?? 0;
    const b4 = buf[24] ?? 0;
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    return { width, height };
  }
  return null;
}

function parseAvifDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 16 || !matchAscii(buf, 4, "ftyp")) return null;
  const ftypSize = readU32BE(buf, 0);
  if (ftypSize < 16 || ftypSize > 4096 || ftypSize > buf.length) return null;
  let isAvif = false;
  for (let off = 8; off + 4 <= ftypSize; off += 4) {
    if (matchAscii(buf, off, "avif") || matchAscii(buf, off, "avis")) {
      isAvif = true;
      break;
    }
  }
  if (!isAvif) return null;

  // Scan top-level/nested boxes for `ispe` (Image Spatial Extents)
  for (let i = ftypSize; i + 20 <= buf.length; i += 1) {
    if (matchAscii(buf, i + 4, "ispe")) {
      const boxSize = readU32BE(buf, i);
      if (boxSize === 20 && i + 20 <= buf.length) {
        const width = readU32BE(buf, i + 12);
        const height = readU32BE(buf, i + 16);
        return { width, height };
      }
    }
  }
  return null;
}

export function detectAndMeasureImage(
  bytes: Uint8Array,
): { mimeType: AllowedImageMime; width: number; height: number } | null {
  const png = parsePngDimensions(bytes);
  if (png) return { mimeType: "image/png", ...png };

  const jpeg = parseJpegDimensions(bytes);
  if (jpeg) return { mimeType: "image/jpeg", ...jpeg };

  const webp = parseWebpDimensions(bytes);
  if (webp) return { mimeType: "image/webp", ...webp };

  const avif = parseAvifDimensions(bytes);
  if (avif) return { mimeType: "image/avif", ...avif };

  return null;
}

export function validateImageUpload(
  bytes: Uint8Array,
  declaredMimeType?: string,
): ValidatedImage {
  if (bytes.byteLength < MIN_IMAGE_BYTES) {
    throw new MediaValidationError("Image file is empty or too small.");
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new MediaValidationError("Image file exceeds the 5 MB upload limit.");
  }

  // Block SVG/HTML script payloads disguised as binary uploads
  const headText = new TextDecoder("utf-8", {
    fatal: false,
    ignoreBOM: true,
  })
    .decode(bytes.subarray(0, 256))
    .trimStart()
    .toLowerCase();
  if (
    headText.startsWith("<svg") ||
    headText.startsWith("<?xml") ||
    headText.startsWith("<!doctype") ||
    headText.startsWith("<html")
  ) {
    throw new MediaValidationError(
      "SVG and HTML files are not permitted. Upload JPEG, PNG, WebP, or AVIF.",
    );
  }

  const detected = detectAndMeasureImage(bytes);
  if (!detected) {
    throw new MediaValidationError(
      "Unsupported or corrupted image file. Only valid JPEG, PNG, WebP, and AVIF images are allowed.",
    );
  }

  if (
    declaredMimeType &&
    declaredMimeType !== "application/octet-stream" &&
    declaredMimeType.toLowerCase() !== detected.mimeType
  ) {
    throw new MediaValidationError(
      `File content (${detected.mimeType}) does not match declared Content-Type (${declaredMimeType}).`,
    );
  }

  if (
    detected.width < 1 ||
    detected.height < 1 ||
    detected.width > MAX_IMAGE_DIMENSION ||
    detected.height > MAX_IMAGE_DIMENSION
  ) {
    throw new MediaValidationError(
      `Image dimensions must be between 1×1 and ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION}.`,
    );
  }

  return {
    bytes,
    mimeType: detected.mimeType,
    extension: MIME_TO_EXT[detected.mimeType],
    width: detected.width,
    height: detected.height,
    sizeBytes: bytes.byteLength,
  };
}

export function buildMediaObjectKey(
  folder: MediaFolder,
  mediaId: string,
  extension: ImageExtension,
  kind: MediaKind = "cover",
  variantUuid?: string,
): string {
  if (folder === "promotions") {
    return `promotions/${mediaId}/banner.${extension}`;
  }
  if (folder === "tours" && kind === "gallery") {
    const subId = variantUuid || crypto.randomUUID();
    return `tours/${mediaId}/gallery/${subId}.${extension}`;
  }
  return `${folder}/${mediaId}/cover.${extension}`;
}
