"use client";

const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_WEBP_QUALITY = 0.82;
const SKIP_IF_WEBP_UNDER_BYTES = 450 * 1024;

function replaceExtensionWithWebp(name = "image.webp") {
  const base = String(name || "image").replace(/\.[^/.]+$/, "") || "image";
  return `${base}.webp`;
}

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {}
        },
      };
    } catch {
      // Fall through to HTMLImageElement loader
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to read image file for WebP conversion."));
    };
    img.src = objectUrl;
  });
}

function canvasToWebpBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Browser failed to encode WebP image."));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      quality,
    );
  });
}

export async function convertImageToWebp(
  file,
  { maxDimension = DEFAULT_MAX_DIMENSION, quality = DEFAULT_WEBP_QUALITY } = {},
) {
  if (!file || typeof window === "undefined") {
    return { file, converted: false, originalBytes: file?.size || 0, finalBytes: file?.size || 0 };
  }

  const originalBytes = file.size || 0;
  const decoded = await decodeImage(file);
  try {
    const { source, width, height } = decoded;
    const needsResize = width > maxDimension || height > maxDimension;

    if (
      file.type === "image/webp" &&
      !needsResize &&
      originalBytes <= SKIP_IF_WEBP_UNDER_BYTES
    ) {
      return { file, converted: false, originalBytes, finalBytes: originalBytes };
    }

    const scale = needsResize
      ? Math.min(maxDimension / width, maxDimension / height)
      : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, converted: false, originalBytes, finalBytes: originalBytes };
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);

    const blob = await canvasToWebpBlob(canvas, quality);
    if (blob.type !== "image/webp") {
      throw new Error("WebP encoding is not supported in this browser.");
    }

    // Keep the original only if it was already WebP and strictly smaller
    if (file.type === "image/webp" && !needsResize && blob.size >= originalBytes) {
      return { file, converted: false, originalBytes, finalBytes: originalBytes };
    }

    const webpFile = new File([blob], replaceExtensionWithWebp(file.name), {
      type: "image/webp",
      lastModified: Date.now(),
    });

    return {
      file: webpFile,
      converted: true,
      originalBytes,
      finalBytes: webpFile.size,
      width: targetW,
      height: targetH,
    };
  } finally {
    decoded.cleanup();
  }
}

export function formatKb(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
