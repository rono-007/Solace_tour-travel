import type { Context } from "hono";
import { createDb } from "../../database/client";
import type { AppEnv } from "../../types/env";
import { mapDashboardDto, mapSummaryDto } from "./mapper";
import {
  insertAnalyticsEvent,
  queryAnalyticsSummary,
  queryDashboardCounters,
  querySecurityRejectionMetrics,
} from "./repository";
import type { EventInput } from "./schemas";

export async function recordAnalyticsEventService(
  c: Context<AppEnv>,
  input: EventInput,
) {
  const db = createDb(c.env.DB);
  await insertAnalyticsEvent(db, crypto.randomUUID(), input);
  return { recorded: true };
}

export async function getAnalyticsSummaryService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const sinceTs = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
  const raw = await queryAnalyticsSummary(db, sinceTs);
  return mapSummaryDto(raw);
}

export async function getAnalyticsDashboardService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const sinceTs = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
  const raw = await queryDashboardCounters(db, sinceTs);
  return mapDashboardDto(raw);
}

export async function getSecurityRejectionMetricsService(
  c: Context<AppEnv>,
  hours: number,
) {
  const db = createDb(c.env.DB);
  const sinceTs = Math.floor(Date.now() / 1000) - hours * 60 * 60;
  const rows = await querySecurityRejectionMetrics(db, sinceTs);
  const byAction: Record<string, number> = {};
  let totalRejections = 0;

  for (const row of rows) {
    byAction[row.action] = (byAction[row.action] ?? 0) + row.count;
    totalRejections += row.count;
  }

  return {
    windowHours: hours,
    sinceTs,
    totalRejections,
    byAction,
  };
}
