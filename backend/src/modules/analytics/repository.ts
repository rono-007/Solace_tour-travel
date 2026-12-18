import { and, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  analyticsEvents,
  auditLogs,
  destinations,
  emailOutbox,
  enquiries,
  mediaAssets,
  tourPackages,
} from "../../database/schema";
import type { EventInput } from "./schemas";

const TRACKED_SECURITY_ACTIONS = [
  "auth.failure",
  "authz.denied",
  "rate_limit.rejected",
  "turnstile.failed",
];

export async function insertAnalyticsEvent(
  db: AppDatabase,
  id: string,
  body: EventInput,
) {
  await db.insert(analyticsEvents).values({
    id,
    eventType: body.eventType,
    path: body.path,
    categorySlug: body.categorySlug ?? null,
    destinationSlug: body.destinationSlug ?? null,
    packageSlug: body.packageSlug ?? null,
    service: body.service ?? null,
    metadataJson: JSON.stringify(body.metadata ?? {}),
  });
}

export async function queryAnalyticsSummary(db: AppDatabase, sinceTs: number) {
  const [
    pkgCounts,
    destCounts,
    mediaCounts,
    enquiryCounts,
    outboxCounts,
    eventCounts,
    securityCounts,
    recentEvents,
  ] = await Promise.all([
    db
      .select({ status: tourPackages.status, count: count() })
      .from(tourPackages)
      .where(isNull(tourPackages.deletedAt))
      .groupBy(tourPackages.status),
    db
      .select({ status: destinations.status, count: count() })
      .from(destinations)
      .where(isNull(destinations.deletedAt))
      .groupBy(destinations.status),
    db
      .select({ status: mediaAssets.status, count: count() })
      .from(mediaAssets)
      .where(isNull(mediaAssets.deletedAt))
      .groupBy(mediaAssets.status),
    db
      .select({ status: enquiries.status, count: count() })
      .from(enquiries)
      .where(isNull(enquiries.deletedAt))
      .groupBy(enquiries.status),
    db
      .select({ state: emailOutbox.state, count: count() })
      .from(emailOutbox)
      .groupBy(emailOutbox.state),
    db
      .select({ eventType: analyticsEvents.eventType, count: count() })
      .from(analyticsEvents)
      .groupBy(analyticsEvents.eventType),
    db
      .select({ action: auditLogs.action, count: count() })
      .from(auditLogs)
      .where(
        and(
          gte(auditLogs.createdAt, sinceTs),
          inArray(auditLogs.action, TRACKED_SECURITY_ACTIONS),
        ),
      )
      .groupBy(auditLogs.action),
    db
      .select({
        eventType: analyticsEvents.eventType,
        packageSlug: analyticsEvents.packageSlug,
        destinationSlug: analyticsEvents.destinationSlug,
        createdAt: analyticsEvents.createdAt,
      })
      .from(analyticsEvents)
      .orderBy(desc(analyticsEvents.createdAt))
      .limit(25),
  ]);

  return {
    pkgCounts,
    destCounts,
    mediaCounts,
    enquiryCounts,
    outboxCounts,
    eventCounts,
    securityCounts,
    recentEvents,
  };
}

export async function queryDashboardCounters(db: AppDatabase, sinceTs: number) {
  const [
    [totalPackages],
    [totalEnquiries],
    [failedOutbox],
    [pendingOutbox],
    [publishedDestinations],
    [securityRejections],
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(tourPackages)
      .where(isNull(tourPackages.deletedAt)),
    db
      .select({ value: count() })
      .from(enquiries)
      .where(isNull(enquiries.deletedAt)),
    db
      .select({ value: count() })
      .from(emailOutbox)
      .where(eq(emailOutbox.state, "failed")),
    db
      .select({ value: count() })
      .from(emailOutbox)
      .where(eq(emailOutbox.state, "pending")),
    db
      .select({ value: count() })
      .from(destinations)
      .where(
        sql`${destinations.status} = 'published' AND ${destinations.deletedAt} IS NULL`,
      ),
    db
      .select({ value: count() })
      .from(auditLogs)
      .where(
        and(
          gte(auditLogs.createdAt, sinceTs),
          inArray(auditLogs.action, TRACKED_SECURITY_ACTIONS),
        ),
      ),
  ]);

  return {
    totalPackages: totalPackages?.value ?? 0,
    publishedDestinations: publishedDestinations?.value ?? 0,
    totalEnquiries: totalEnquiries?.value ?? 0,
    pendingOutboxJobs: pendingOutbox?.value ?? 0,
    failedOutboxJobs: failedOutbox?.value ?? 0,
    securityRejectionsLast24h: securityRejections?.value ?? 0,
  };
}

export async function querySecurityRejectionMetrics(
  db: AppDatabase,
  sinceTs: number,
) {
  const rows = await db
    .select({
      action: auditLogs.action,
      result: auditLogs.result,
      count: count(),
    })
    .from(auditLogs)
    .where(
      and(
        gte(auditLogs.createdAt, sinceTs),
        inArray(auditLogs.action, TRACKED_SECURITY_ACTIONS),
      ),
    )
    .groupBy(auditLogs.action, auditLogs.result);

  return rows;
}
