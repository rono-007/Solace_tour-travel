export const REVALIDATE_SCOPES: Record<string, string[]>;
export function hasRevalidatePermission(
  permissions: string[] | Set<string>,
  scope: string,
): boolean;
export function isValidSlugSegment(value: unknown): boolean;
export function isSafeRelativePath(value: unknown): boolean;
