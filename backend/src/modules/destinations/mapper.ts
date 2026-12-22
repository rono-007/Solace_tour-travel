import type { destinations, tourCategories } from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";
import type { AdminCategoryDto, AdminDestinationDto } from "./types";

type CategoryRow = typeof tourCategories.$inferSelect;
type DestinationRow = typeof destinations.$inferSelect;

export function mapCategoryRow(row: CategoryRow): AdminCategoryDto {
  return {
    ...row,
    seo: parseJsonSafe<Record<string, unknown>>(row.seoJson ?? "{}", {}),
  };
}

export function mapDestinationRow(
  row: DestinationRow,
  coverImage?: { url: string | null; alt: string | null },
  tourCount?: number,
): AdminDestinationDto {
  const base: AdminDestinationDto = {
    ...row,
    seo: parseJsonSafe<Record<string, unknown>>(row.seoJson ?? "{}", {}),
  };
  if (coverImage !== undefined) {
    base.coverImage = coverImage.url
      ? { url: coverImage.url, alt: coverImage.alt || "" }
      : null;
  }
  if (tourCount !== undefined) {
    base.tourCount = tourCount;
  }
  return base;
}
