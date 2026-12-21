import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
} from "drizzle-orm/sqlite-core";
import { users } from "./auth";
import { tourPackages } from "./catalogue";

export const enquiries = sqliteTable(
  "enquiries",
  {
    id: text("id").primaryKey(),
    service: text("service").notNull(),
    channel: text("channel").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    requestHash: text("request_hash").notNull(),
    contactName: text("contact_name").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    packageId: text("package_id").references(() => tourPackages.id, {
      onDelete: "set null",
    }),
    packageSlug: text("package_slug"),
    categorySlug: text("category_slug"),
    destinationSlug: text("destination_slug"),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull().default("new"),
    assignedTo: text("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    retentionExpiresAt: integer("retention_expires_at"),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
    deletedAt: integer("deleted_at"),
  },
  (table) => [
    index("idx_enquiries_status").on(
      table.status,
      table.deletedAt,
      table.createdAt,
    ),
    index("idx_enquiries_assigned").on(table.assignedTo, table.status),
    index("idx_enquiries_service").on(table.service, table.createdAt),
    index("idx_enquiries_retention").on(table.retentionExpiresAt),
  ],
);

export const enquiryNotes = sqliteTable(
  "enquiry_notes",
  {
    id: text("id").primaryKey(),
    enquiryId: text("enquiry_id")
      .notNull()
      .references(() => enquiries.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    note: text("note").notNull(),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
    deletedAt: integer("deleted_at"),
  },
  (table) => [
    index("idx_enquiry_notes_enquiry").on(table.enquiryId, table.createdAt),
  ],
);

export const emailOutbox = sqliteTable(
  "email_outbox",
  {
    id: text("id").primaryKey(),
    enquiryId: text("enquiry_id")
      .notNull()
      .unique()
      .references(() => enquiries.id, { onDelete: "cascade" }),
    recipient: text("recipient").notNull(),
    replyTo: text("reply_to").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    state: text("state").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    deliveryGeneration: integer("delivery_generation").notNull().default(1),
    maxAttempts: integer("max_attempts").notNull().default(5),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    processingStartedAt: integer("processing_started_at"),
    leaseUntil: integer("lease_until"),
    leaseToken: text("lease_token"),
    providerMessageId: text("provider_message_id"),
    lastErrorCode: text("last_error_code"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("idx_email_outbox_due").on(table.state, table.nextAttemptAt),
    index("idx_email_outbox_lease").on(table.state, table.leaseUntil),
  ],
);

export const emailOutboxEvents = sqliteTable(
  "email_outbox_events",
  {
    id: text("id").primaryKey(),
    outboxId: text("outbox_id")
      .notNull()
      .references(() => emailOutbox.id, { onDelete: "cascade" }),
    enquiryId: text("enquiry_id")
      .notNull()
      .references(() => enquiries.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    attemptNumber: integer("attempt_number").notNull().default(0),
    errorCode: text("error_code"),
    providerMessageId: text("provider_message_id"),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    requestId: text("request_id").notNull().default("system"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("idx_outbox_events_outbox").on(table.outboxId, table.createdAt),
  ],
);
