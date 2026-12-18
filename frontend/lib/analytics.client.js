"use client";

export function trackAnalyticsEvent(payload) {
  try {
    if (typeof window === "undefined") return;
    const body = JSON.stringify({
      ...payload,
      path: payload.path || window.location.pathname || "/",
    });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/analytics/events", blob)) {
        return;
      }
    }
    fetch("/api/analytics/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Non-blocking analytics */
  }
}
