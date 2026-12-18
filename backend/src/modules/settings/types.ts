export interface PublicConfigDto {
  whatsappNumber: string;
  siteUrl: string;
  mediaOrigin: string;
  agencyName: string;
  bookingNotice: string;
  turnstileSiteKey: string;
  turnstileRequired: boolean;
}

export interface AdminSettingDto {
  key: string;
  value: unknown;
  isPublic: boolean;
  description: string;
  version: number;
  updatedAt: number;
}
