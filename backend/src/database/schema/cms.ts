import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { users } from "./auth";
import { tourPackages } from "./catalogue";
import { mediaAssets } from "./media";

export const cmsDocuments = sqliteTable(
  "cms_documents",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(), // 'page' | 'template' | 'appearance' | 'copy'
    key: text("key").notNull().unique(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull().default("draft"), // 'draft' | 'published' | 'archived'
    draftRevisionId: text("draft_revision_id"),
    publishedRevisionId: text("published_revision_id"),
    version: integer("version").notNull().default(1),
    publishedAt: integer("published_at"),
    deletedAt: integer("deleted_at"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("uq_cms_documents_kind_slug").on(table.kind, table.slug),
    index("idx_cms_documents_status").on(
      table.kind,
      table.status,
      table.deletedAt,
    ),
  ],
);

export const cmsRevisions = sqliteTable(
  "cms_revisions",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => cmsDocuments.id, { onDelete: "cascade" }),
    revisionNumber: integer("revision_number").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    title: text("title").notNull().default(""),
    slug: text("slug").notNull().default(""),
    createRedirectOnSlugChange: integer("create_redirect_on_slug_change")
      .notNull()
      .default(0),
    contentJson: text("content_json").notNull(),
    seoJson: text("seo_json").notNull().default("{}"),
    summary: text("summary").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("uq_cms_revisions_doc_rev").on(
      table.documentId,
      table.revisionNumber,
    ),
    index("idx_cms_revisions_doc_created").on(
      table.documentId,
      table.createdAt,
    ),
  ],
);

export const cmsRedirects = sqliteTable(
  "cms_redirects",
  {
    id: text("id").primaryKey(),
    fromPath: text("from_path").notNull().unique(),
    toPath: text("to_path").notNull(),
    statusCode: integer("status_code").notNull().default(301),
    isActive: integer("is_active").notNull().default(1),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("idx_cms_redirects_active").on(table.isActive, table.fromPath),
  ],
);

export const cmsMediaReferences = sqliteTable(
  "cms_media_references",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    sourceType: text("source_type").notNull(), // 'document' | 'tour' | 'destination' | 'promotion'
    sourceId: text("source_id").notNull(),
    fieldPath: text("field_path").notNull(),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    primaryKey({
      columns: [table.mediaId, table.sourceType, table.sourceId, table.fieldPath],
    }),
    index("idx_cms_media_ref_media").on(table.mediaId),
    index("idx_cms_media_ref_source").on(table.sourceType, table.sourceId),
  ],
);

export const tourRevisions = sqliteTable(
  "tour_revisions",
  {
    id: text("id").primaryKey(),
    packageId: text("package_id")
      .notNull()
      .references(() => tourPackages.id, { onDelete: "cascade" }),
    revisionNumber: integer("revision_number").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    summary: text("summary").notNull().default(""),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("uq_tour_revisions_pkg_rev").on(
      table.packageId,
      table.revisionNumber,
    ),
    index("idx_tour_revisions_pkg_created").on(
      table.packageId,
      table.createdAt,
    ),
  ],
);
