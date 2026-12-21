"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isValidPublicOffer } from "./offer-toast";

export default function OfferDealBar({ offer }) {
  const pathname = usePathname();
  if (!isValidPublicOffer(offer)) return null;

  const isHome = pathname === "/";

  return (
    <aside
      className={isHome ? "offer-deal-bar-wrap is-home" : "offer-deal-bar-wrap"}
      aria-label="Highlighted offers deal"
    >
      <Link href={offer.planPath} className="offer-deal-bar">
        <span className="offer-deal-badge">Offers Deal</span>
        <span className="offer-deal-copy">
          <strong>{offer.headline}</strong>
          <span className="offer-deal-sep" aria-hidden="true">
            ·
          </span>
          <span className="offer-deal-msg">{offer.message}</span>
        </span>
        <span className="offer-deal-cta">
          View Deal <span aria-hidden="true">↗</span>
        </span>
      </Link>
    </aside>
  );
}
