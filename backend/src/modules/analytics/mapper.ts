import type { AnalyticsDashboardDto, AnalyticsSummaryDto } from "./types";

function toRecord<T extends { count: number } & Record<string, unknown>>(
  rows: T[],
  key: keyof T,
): Record<string, number> {
  return Object.fromEntries(rows.map((r) => [String(r[key]), r.count]));
}

export function mapSummaryDto(input: {
  pkgCounts: Array<{ status: string; count: number }>;
  destCounts: Array<{ status: string; count: number }>;
  mediaCounts: Array<{ status: string; count: number }>;
  enquiryCounts: Array<{ status: string; count: number }>;
  outboxCounts: Array<{ state: string; count: number }>;
  eventCounts: Array<{ eventType: string; count: number }>;
  securityCounts: Array<{ action: string; count: number }>;
  recentEvents: Array<{
    eventType: string;
    packageSlug: string | null;
    destinationSlug: string | null;
    createdAt: number;
  }>;
}): AnalyticsSummaryDto {
  return {
    packagesByStatus: toRecord(input.pkgCounts, "status"),
    destinationsByStatus: toRecord(input.destCounts, "status"),
    mediaByStatus: toRecord(input.mediaCounts, "status"),
    enquiriesByStatus: toRecord(input.enquiryCounts, "status"),
    outboxByState: toRecord(input.outboxCounts, "state"),
    eventsByType: toRecord(input.eventCounts, "eventType"),
    securityEventsLast24h: toRecord(input.securityCounts, "action"),
    recentEvents: input.recentEvents,
  };
}

export function mapDashboardDto(input: {
  totalPackages: number;
  publishedDestinations: number;
  totalEnquiries: number;
  pendingOutboxJobs: number;
  failedOutboxJobs: number;
  securityRejectionsLast24h: number;
}): AnalyticsDashboardDto {
  return input;
}
