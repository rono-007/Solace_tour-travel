import type { siteSettings } from "../../database/schema";
import type { AppBindings } from "../../types/env";
import { parseJsonSafe } from "../../utils/slug";
import type { AdminSettingDto, PublicConfigDto } from "./types";

type SiteSettingRow = typeof siteSettings.$inferSelect;

export function mapAdminSetting(row: SiteSettingRow): AdminSettingDto {
  return {
    key: row.key,
    value: parseJsonSafe(row.valueJson, null),
    isPublic: row.isPublic === 1,
    description: row.description,
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

export function mapPublicConfig(
  rows: Array<{ key: string; valueJson: string }>,
  env: AppBindings,
): PublicConfigDto {
  const map = new Map<string, unknown>();
  for (const row of rows) {
    map.set(row.key, parseJsonSafe<unknown>(row.valueJson, null));
  }

  const whatsappRaw =
    (typeof map.get("whatsapp_number") === "string"
      ? (map.get("whatsapp_number") as string)
      : "") ||
    env.WHATSAPP_NUMBER ||
    "";

  const whatsappNumber = /^[1-9]\d{6,14}$/.test(whatsappRaw)
    ? whatsappRaw
    : "";

  return {
    whatsappNumber,
    siteUrl: env.SITE_URL || "",
    mediaOrigin: env.MEDIA_ORIGIN || "",
    agencyName:
      typeof map.get("agency_name") === "string"
        ? (map.get("agency_name") as string)
        : "Solace Tours and Travels",
    bookingNotice:
      typeof map.get("booking_notice") === "string"
        ? (map.get("booking_notice") as string)
        : "",
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
    turnstileRequired: env.TURNSTILE_REQUIRED === "true",
  };
}
