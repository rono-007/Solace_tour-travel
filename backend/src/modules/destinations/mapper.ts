import type { destinations, tourCategories } from "../../database/schema";
import type { AdminCategoryDto, AdminDestinationDto } from "./types";

type CategoryRow = typeof tourCategories.$inferSelect;
type DestinationRow = typeof destinations.$inferSelect;

export function mapCategoryRow(row: CategoryRow): AdminCategoryDto {
  return { ...row };
}

export function mapDestinationRow(
  row: DestinationRow,
  coverImage?: { url: string | null; alt: string | null },
): AdminDestinationDto {
  const base: AdminDestinationDto = { ...row };
  if (coverImage !== undefined) {
    base.coverImage = coverImage.url
      ? { url: coverImage.url, alt: coverImage.alt || "" }
      : null;
  }
  return base;
}
