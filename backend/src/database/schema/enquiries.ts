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
    maxAttempts: integer("max_attempts").notNull().default(5),
    nextAttemptAt: integer("next_attempt_at").notNull(),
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
  ],
);
