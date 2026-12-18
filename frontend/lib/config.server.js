import "server-only";
import { cache } from "react";
import { apiRequest, hasBackendConnection } from "./api.server";

export const getPublicConfig = cache(async () => {
  const fallback = {
    whatsappNumber: process.env.WHATSAPP_NUMBER || "",
    siteUrl: process.env.SITE_URL || "",
    mediaOrigin: process.env.MEDIA_ORIGIN || "",
    agencyName: "Solace Tours and Travels",
    bookingNotice: "",
  };

  try {
    if (!(await hasBackendConnection())) {
      return fallback;
    }
    const remote = await apiRequest("/public-config", {
      next: { revalidate: 60 },
    });
    return {
      whatsappNumber: remote?.whatsappNumber || fallback.whatsappNumber,
      siteUrl: remote?.siteUrl || fallback.siteUrl,
      mediaOrigin: remote?.mediaOrigin || fallback.mediaOrigin,
      agencyName: remote?.agencyName || fallback.agencyName,
      bookingNotice: remote?.bookingNotice || fallback.bookingNotice,
    };
  } catch {
    return fallback;
  }
});
