import type { specialPackages } from "../../database/schema";
import type { AdminPromotionDto, PublicPromotionDto } from "./types";

type PromotionRow = typeof specialPackages.$inferSelect;

export function mapPublicPromotion(hit: {
  offer: PromotionRow;
  pkgSlug: string;
  destSlug: string;
  catSlug: string;
  bannerUrl: string | null;
  bannerAlt: string | null;
}): PublicPromotionDto {
  return {
    id: hit.offer.id,
    revision: hit.offer.revision,
    headline: hit.offer.headline,
    message: hit.offer.message,
    expiresAt: hit.offer.endsAt,
    planPath: `/tours/${hit.catSlug}/${hit.destSlug}/${hit.pkgSlug}`,
    bannerImage: hit.bannerUrl
      ? { url: hit.bannerUrl, alt: hit.bannerAlt || "" }
      : null,
  };
}

export function mapAdminPromotion(row: PromotionRow): AdminPromotionDto {
  return {
    ...row,
    enabled: row.enabled === 1,
  };
}
