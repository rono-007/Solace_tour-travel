import "server-only";
import { cache } from "react";
import { apiRequest, hasBackendConnection } from "./api.server";

export const getPublicConfig = cache(async () => {
  const fallback = {
    whatsappNumber: "",
    siteUrl: process.env.SITE_URL || "https://solacetour.in",
    mediaOrigin: "",
    agencyName: "Solace Tours and Travels",
    bookingNotice: "",
    turnstileSiteKey: "",
    turnstileRequired: false,
  };

  try {
    if (!(await hasBackendConnection())) {
      return fallback;
    }
    const remote = await apiRequest("/public-config", {
      next: { revalidate: 60, tags: ["site-config"] },
    });
    return {
      whatsappNumber: remote?.whatsappNumber || fallback.whatsappNumber,
      siteUrl: remote?.siteUrl || fallback.siteUrl,
      mediaOrigin: remote?.mediaOrigin || fallback.mediaOrigin,
      agencyName: remote?.agencyName || fallback.agencyName,
      bookingNotice: remote?.bookingNotice || fallback.bookingNotice,
      turnstileSiteKey:
        typeof remote?.turnstileSiteKey === "string"
          ? remote.turnstileSiteKey
          : "",
      turnstileRequired: Boolean(remote?.turnstileRequired),
    };
  } catch {
    return fallback;
  }
});
