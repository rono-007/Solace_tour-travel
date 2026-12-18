import { Hono } from "hono";
import { count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import {
  analyticsEvents,
  destinations,
  emailOutbox,
  enquiries,
  mediaAssets,
  tourPackages,
} from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import type { AppEnv } from "../../types/env";
import { ok } from "../../utils/response";
import { slugSchema } from "../../validators/common";

const eventInputSchema = z.object({
  eventType: z.enum([
    "page_view",
    "whatsapp_handoff",
    "offer_shown",
    "search_filter",
  ]),
  path: z.string().trim().max(200).default(""),
  categorySlug: slugSchema.optional(),
  destinationSlug: slugSchema.optional(),
  packageSlug: slugSchema.optional(),
  service: z.enum(["tour", "flight", "hotel"]).optional(),
  metadata: z
    .record(z.string().max(40), z.union([z.string().max(120), z.number(), z.boolean()]))
    .optional(),
});

export function createPublicAnalyticsRoutes() {
  const router = new Hono<AppEnv>();

  router.post(
    "/events",
    bodyLimitMiddleware(8 * 1024),
    rateLimitMiddleware({ bucket: "analytics", maxRequests: 60, windowSeconds: 60 }),
    async (c) => {
      const body = eventInputSchema.parse(await c.req.json());
      const db = createDb(c.env.DB);
      await db.insert(analyticsEvents).values({
        id: crypto.randomUUID(),
        eventType: body.eventType,
        path: body.path,
        categorySlug: body.categorySlug ?? null,
        destinationSlug: body.destinationSlug ?? null,
        packageSlug: body.packageSlug ?? null,
        service: body.service ?? null,
        metadataJson: JSON.stringify(body.metadata ?? {}),
      });
      return ok(c, { recorded: true }, 202, undefined, "no-store");
    },
  );

  return router;
}

export function createAdminAnalyticsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff, requirePermission("analytics:read"));

  router.get("/summary", async (c) => {
    const db = createDb(c.env.DB);

    const [
      pkgCounts,
      destCounts,
      mediaCounts,
      enquiryCounts,
      outboxCounts,
      eventCounts,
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
    ]);

    const recentEvents = await db
      .select({
        eventType: analyticsEvents.eventType,
        packageSlug: analyticsEvents.packageSlug,
        destinationSlug: analyticsEvents.destinationSlug,
        createdAt: analyticsEvents.createdAt,
      })
      .from(analyticsEvents)
      .orderBy(desc(analyticsEvents.createdAt))
      .limit(25);

    const toRecord = (rows: Array<{ count: number } & Record<string, unknown>>, key: string) =>
      Object.fromEntries(rows.map((r) => [String(r[key]), r.count]));

    return ok(
      c,
      {
        packagesByStatus: toRecord(pkgCounts, "status"),
        destinationsByStatus: toRecord(destCounts, "status"),
        mediaByStatus: toRecord(mediaCounts, "status"),
        enquiriesByStatus: toRecord(enquiryCounts, "status"),
        outboxByState: toRecord(outboxCounts, "state"),
        eventsByType: toRecord(eventCounts, "eventType"),
        recentEvents,
      },
      200,
      undefined,
      "no-store",
    );
  });

  // Expose dashboard route alias cleanly
  router.get("/dashboard", async (c) => {
    const db = createDb(c.env.DB);
    const [totalPackages] = await db
      .select({ value: count() })
      .from(tourPackages)
      .where(isNull(tourPackages.deletedAt));
    const [totalEnquiries] = await db
      .select({ value: count() })
      .from(enquiries)
      .where(isNull(enquiries.deletedAt));
    const [failedOutbox] = await db
      .select({ value: count() })
      .from(emailOutbox)
      .where(eq(emailOutbox.state, "failed"));
    const [pendingOutbox] = await db
      .select({ value: count() })
      .from(emailOutbox)
      .where(eq(emailOutbox.state, "pending"));
    const [publishedDestinations] = await db
      .select({ value: count() })
      .from(destinations)
      .where(
        sql`${destinations.status} = 'published' AND ${destinations.deletedAt} IS NULL`,
      );

    return ok(
      c,
      {
        totalPackages: totalPackages?.value ?? 0,
        publishedDestinations: publishedDestinations?.value ?? 0,
        totalEnquiries: totalEnquiries?.value ?? 0,
        pendingOutboxJobs: pendingOutbox?.value ?? 0,
        failedOutboxJobs: failedOutbox?.value ?? 0,
      },
      200,
      undefined,
      "no-store",
    );
  });

  return router;
}
