export type PublishStatus = "draft" | "published" | "archived";
export type Classification = "domestic" | "international";

export interface AdminCategoryDto {
  id: string;
  slug: string;
  label: string;
  caption: string;
  icon: string;
  sortOrder: number;
  seo: Record<string, unknown>;
  status: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface AdminDestinationDto {
  id: string;
  slug: string;
  name: string;
  country: string;
  region: string;
  classification: string;
  summary: string;
  description: string;
  coverImageId: string | null;
  seo: Record<string, unknown>;
  status: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  coverImage?: { url: string; alt: string } | null;
  tourCount?: number;
}
