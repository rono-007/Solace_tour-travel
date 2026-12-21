"use client";
import Image from "next/image";
import { useState } from "react";

export default function Media({ image, sizes, priority = false }) {
  const [failed, setFailed] = useState(false);
  const prefix = process.env.NEXT_PUBLIC_MEDIA_ORIGIN;
  const approved =
    image?.url?.startsWith("/assets/") ||
    image?.url?.startsWith("/api/v1/media/") ||
    image?.url?.startsWith("/api/admin/media/") ||
    (prefix && image?.url?.startsWith(prefix.replace(/\/$/, "") + "/"));

  return (
    <Image
      src={failed || !approved ? "/assets/alpine-lake.webp" : image.url}
      alt={failed || !image?.url ? "Mountain lake landscape" : image.alt || ""}
      fill
      priority={priority}
      sizes={sizes}
      onError={() => setFailed(true)}
      style={{
        objectFit: "cover",
        objectPosition: `${(image?.focalX ?? 0.5) * 100}% ${(image?.focalY ?? 0.5) * 100}%`,
      }}
    />
  );
}
