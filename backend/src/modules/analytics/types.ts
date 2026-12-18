export type AnalyticsEventType =
  | "page_view"
  | "whatsapp_handoff"
  | "offer_shown"
  | "search_filter";

export interface AnalyticsSummaryDto {
  packagesByStatus: Record<string, number>;
  destinationsByStatus: Record<string, number>;
  mediaByStatus: Record<string, number>;
  enquiriesByStatus: Record<string, number>;
  outboxByState: Record<string, number>;
  eventsByType: Record<string, number>;
  securityEventsLast24h: Record<string, number>;
  recentEvents: Array<{
    eventType: string;
    packageSlug: string | null;
    destinationSlug: string | null;
    createdAt: number;
  }>;
}

export interface AnalyticsDashboardDto {
  totalPackages: number;
  publishedDestinations: number;
  totalEnquiries: number;
  pendingOutboxJobs: number;
  failedOutboxJobs: number;
  securityRejectionsLast24h: number;
}
