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
export const MAX_IMAGE_PIXELS = 40_000_000; // 40 MP decompression bomb ceiling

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
    (buf[offset] ?? 0) * 16777216 +
    (((buf[offset + 1] ?? 0) << 16) |
      ((buf[offset + 2] ?? 0) << 8) |
      (buf[offset + 3] ?? 0))
  );
}

function readU16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function readU32LE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] ?? 0) |
      ((buf[offset + 1] ?? 0) << 8) |
      ((buf[offset + 2] ?? 0) << 16) |
      ((buf[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function writeU32LE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

function matchAscii(buf: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > buf.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (buf[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function parsePngDimensions(
  buf: Uint8Array,
): { width: number; height: number } | null {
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

function parseJpegDimensions(
  buf: Uint8Array,
): { width: number; height: number } | null {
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

function parseWebpDimensions(
  buf: Uint8Array,
): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  if (!matchAscii(buf, 0, "RIFF") || !matchAscii(buf, 8, "WEBP")) return null;

  if (matchAscii(buf, 12, "VP8X")) {
    const w =
      1 + ((buf[24] ?? 0) | ((buf[25] ?? 0) << 8) | ((buf[26] ?? 0) << 16));
    const h =
      1 + ((buf[27] ?? 0) | ((buf[28] ?? 0) << 8) | ((buf[29] ?? 0) << 16));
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

function parseAvifDimensions(
  buf: Uint8Array,
): { width: number; height: number } | null {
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

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

const PNG_META_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readU32BE(bytes, offset);
    const totalChunk = 12 + length;
    if (offset + totalChunk > bytes.length) return bytes;
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    if (!PNG_META_CHUNKS.has(type)) {
      out.push(bytes.subarray(offset, offset + totalChunk));
    }
    offset += totalChunk;
    if (type === "IEND") break;
  }
  const stripped = concatUint8Arrays(out);
  return stripped.byteLength >= MIN_IMAGE_BYTES ? stripped : bytes;
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  let offset = 2;
  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) return bytes;
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset] ?? 0;
    offset += 1;

    if (marker === 0xda) {
      // SOS: keep remainder of compressed entropy scan through EOI
      out.push(bytes.subarray(markerStart));
      break;
    }
    if (marker === 0xd9) {
      out.push(bytes.subarray(markerStart, offset));
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      out.push(bytes.subarray(markerStart, offset));
      continue;
    }
    if (offset + 2 > bytes.length) return bytes;
    const segLen = readU16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) return bytes;
    const segEnd = offset + segLen;
    // Strip APP1..APP13 (EXIF, GPS, XMP, IPTC) & COM comment segments
    const shouldDrop =
      marker === 0xfe || (marker >= 0xe1 && marker <= 0xed);
    if (!shouldDrop) {
      out.push(bytes.subarray(markerStart, segEnd));
    }
    offset = segEnd;
  }
  const stripped = concatUint8Arrays(out);
  return stripped.byteLength >= MIN_IMAGE_BYTES &&
    parseJpegDimensions(stripped) !== null
    ? stripped
    : bytes;
}

function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 16 || !matchAscii(bytes, 12, "VP8X")) {
    return bytes;
  }
  const out: Uint8Array[] = [bytes.subarray(0, 12)];
  let offset = 12;
  let vp8xOffset = -1;
  while (offset + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(
      bytes[offset] ?? 0,
      bytes[offset + 1] ?? 0,
      bytes[offset + 2] ?? 0,
      bytes[offset + 3] ?? 0,
    );
    const size = readU32LE(bytes, offset + 4);
    const padded = size + (size % 2);
    const chunkEnd = offset + 8 + padded;
    if (chunkEnd > bytes.length) return bytes;
    if (fourcc !== "EXIF" && fourcc !== "XMP ") {
      if (fourcc === "VP8X") {
        vp8xOffset = out.reduce((acc, c) => acc + c.byteLength, 0);
      }
      out.push(bytes.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }
  const stripped = concatUint8Arrays(out);
  if (vp8xOffset >= 0 && vp8xOffset + 9 < stripped.length) {
    // Clear EXIF (bit 3) and XMP (bit 2) flags in VP8X header
    stripped[vp8xOffset + 8] = (stripped[vp8xOffset + 8] ?? 0) & ~0x0c;
  }
  writeU32LE(stripped, 4, stripped.byteLength - 8);
  return stripped.byteLength >= MIN_IMAGE_BYTES &&
    parseWebpDimensions(stripped) !== null
    ? stripped
    : bytes;
}

export function stripImageMetadata(
  bytes: Uint8Array,
  mimeType: AllowedImageMime,
): Uint8Array {
  try {
    if (mimeType === "image/png") return stripPngMetadata(bytes);
    if (mimeType === "image/jpeg") return stripJpegMetadata(bytes);
    if (mimeType === "image/webp") return stripWebpMetadata(bytes);
    return bytes;
  } catch {
    return bytes;
  }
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

  if (detected.width * detected.height > MAX_IMAGE_PIXELS) {
    throw new MediaValidationError(
      `Image total pixel count exceeds ${MAX_IMAGE_PIXELS} pixels.`,
    );
  }

  const sanitizedBytes = stripImageMetadata(bytes, detected.mimeType);

  return {
    bytes: sanitizedBytes,
    mimeType: detected.mimeType,
    extension: MIME_TO_EXT[detected.mimeType],
    width: detected.width,
    height: detected.height,
    sizeBytes: sanitizedBytes.byteLength,
  };
}

export function buildMediaObjectKey(
  folder: MediaFolder,
  mediaId: string,
  extension: ImageExtension,
  kind: MediaKind = "cover",
  variantUuid?: string,
  envPrefix?: string,
): string {
  const versionSegment = variantUuid || crypto.randomUUID();
  const basePath =
    folder === "promotions"
      ? `promotions/${mediaId}/${versionSegment}-banner.${extension}`
      : folder === "tours" && kind === "gallery"
        ? `tours/${mediaId}/gallery/${versionSegment}.${extension}`
        : `${folder}/${mediaId}/${versionSegment}-${kind}.${extension}`;

  return envPrefix ? `${envPrefix}/${basePath}` : basePath;
}
