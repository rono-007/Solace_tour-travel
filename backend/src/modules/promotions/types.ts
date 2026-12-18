export interface PublicPromotionDto {
  id: string;
  revision: number;
  headline: string;
  message: string;
  expiresAt: number;
  planPath: string;
  bannerImage: { url: string; alt: string } | null;
}

export interface AdminPromotionDto {
  id: string;
  revision: number;
  packageId: string;
  categoryId: string;
  bannerImageId: string | null;
  headline: string;
  message: string;
  placement: string;
  priority: number;
  enabled: boolean;
  startsAt: number;
  endsAt: number;
  version: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}
