export const REVALIDATE_SCOPES = {
  cms_page: ["cms:publish"],
  cms_template: ["cms:publish"],
  cms_appearance: ["cms:appearance"],
  catalogue: ["tours:publish", "tours:write", "destinations:write"],
  promotions: ["promotions:write"],
  settings: ["settings:write"],
  media: ["media:write"],
};

export function hasRevalidatePermission(permissions, scope) {
  const requiredAny = REVALIDATE_SCOPES[scope];
  if (!requiredAny) return false;
  const granted =
    permissions instanceof Set ? permissions : new Set(permissions || []);
  return requiredAny.some((perm) => granted.has(perm));
}

export function isValidSlugSegment(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function isSafeRelativePath(value) {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("..") &&
    value.length <= 200
  );
}
