"use client";
import { trackAnalyticsEvent } from "../lib/analytics.client";
import { whatsappLink } from "../lib/whatsapp";

export default function BookingLink({ number, className = "btn" }) {
  const href = whatsappLink(
    number,
    "Hello Solace! I’d like help planning a trip.",
  );
  return href ? (
    <a
      className={className}
      href={href}
      onClick={() =>
        trackAnalyticsEvent({
          eventType: "whatsapp_handoff",
          service: "tour",
        })
      }
    >
      Book on WhatsApp <b>↗</b>
    </a>
  ) : (
    <span
      className={className}
      role="link"
      aria-disabled="true"
      title="The agency’s WhatsApp number has not been configured."
    >
      WhatsApp unavailable
    </span>
  );
}
