import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { users } from "./auth";

export const analyticsEvents = sqliteTable(
  "analytics_events",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull(),
    path: text("path").notNull().default(""),
    categorySlug: text("category_slug"),
    destinationSlug: text("destination_slug"),
    packageSlug: text("package_slug"),
    service: text("service"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("idx_analytics_type_time").on(table.eventType, table.createdAt),
    index("idx_analytics_package").on(table.packageSlug, table.createdAt),
    index("idx_analytics_created_at").on(table.createdAt),
  ],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorEmail: text("actor_email").notNull().default("system"),
    actorRole: text("actor_role").notNull().default("system"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    result: text("result").notNull().default("success"),
    changesJson: text("changes_json").notNull().default("{}"),
    requestId: text("request_id").notNull(),
    ipHash: text("ip_hash").notNull().default(""),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("idx_audit_resource").on(table.resourceType, table.resourceId),
    index("idx_audit_actor_time").on(table.actorId, table.createdAt),
    index("idx_audit_action_time").on(table.action, table.createdAt),
    index("idx_audit_result_time").on(table.result, table.createdAt),
  ],
);

export const rateLimitBuckets = sqliteTable("rate_limit_buckets", {
  bucketKey: text("bucket_key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: integer("reset_at").notNull(),
});

export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  isPublic: integer("is_public").notNull().default(0),
  description: text("description").notNull().default(""),
  updatedBy: text("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  version: integer("version").notNull().default(1),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

export const catalogueSync = sqliteTable("catalogue_sync", {
  scope: text("scope").primaryKey(),
  version: integer("version").notNull().default(1),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});
