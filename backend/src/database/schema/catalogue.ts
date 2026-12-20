import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { mediaAssets } from "./media";

export const tourCategories = sqliteTable(
  "tour_categories",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    label: text("label").notNull(),
    caption: text("caption").notNull().default(""),
    icon: text("icon").notNull().default("compass"),
    sortOrder: integer("sort_order").notNull().default(0),
    seoJson: text("seo_json").notNull().default("{}"),
    status: text("status").notNull().default("published"),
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
    index("idx_tour_categories_status_order").on(
      table.status,
      table.deletedAt,
      table.sortOrder,
    ),
  ],
);

export const destinations = sqliteTable(
  "destinations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    country: text("country").notNull().default(""),
    region: text("region").notNull().default(""),
    classification: text("classification").notNull().default("international"),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    coverImageId: text("cover_image_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    seoJson: text("seo_json").notNull().default("{}"),
    status: text("status").notNull().default("draft"),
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
    index("idx_destinations_status").on(table.status, table.deletedAt),
    index("idx_destinations_classification").on(
      table.classification,
      table.status,
    ),
  ],
);

export const tourPackages = sqliteTable(
  "tour_packages",
  {
    id: text("id").primaryKey(),
    destinationId: text("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "restrict" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    classification: text("classification").notNull().default("international"),
    format: text("format").notNull().default("private"),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    days: integer("days").notNull(),
    nights: integer("nights").notNull(),
    minTravellers: integer("min_travellers").notNull().default(1),
    maxTravellers: integer("max_travellers").notNull().default(50),
    minDepartureTravellers: integer("min_departure_travellers")
      .notNull()
      .default(1),
    travellerRulesJson: text("traveller_rules_json")
      .notNull()
      .default('{"adultsMin":1,"childrenAllowed":true,"infantsAllowed":true}'),
    itineraryJson: text("itinerary_json").notNull().default("[]"),
    inclusionsJson: text("inclusions_json").notNull().default("[]"),
    exclusionsJson: text("exclusions_json").notNull().default("[]"),
    galleryJson: text("gallery_json").notNull().default("[]"),
    additionalInfoJson: text("additional_info_json").notNull().default("{}"),
    seoJson: text("seo_json").notNull().default("{}"),
    draftJson: text("draft_json"),
    coverImageId: text("cover_image_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    themeKey: text("theme_key").notNull().default("solace"),
    isSample: integer("is_sample").notNull().default(1),
    isFeatured: integer("is_featured").notNull().default(0),
    status: text("status").notNull().default("draft"),
    publishedAt: integer("published_at"),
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
    uniqueIndex("uq_tour_packages_dest_slug").on(
      table.destinationId,
      table.slug,
    ),
    uniqueIndex("uq_tour_packages_slug").on(table.slug),
    index("idx_tour_packages_filter").on(
      table.destinationId,
      table.status,
      table.deletedAt,
      table.days,
    ),
    index("idx_tour_packages_featured").on(
      table.isFeatured,
      table.status,
      table.deletedAt,
    ),
  ],
);

export const packageCategories = sqliteTable(
  "package_categories",
  {
    packageId: text("package_id")
      .notNull()
      .references(() => tourPackages.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => tourCategories.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.packageId, table.categoryId] }),
    index("idx_package_categories_category").on(table.categoryId, table.packageId),
  ],
);

export const specialPackages = sqliteTable(
  "special_packages",
  {
    id: text("id").primaryKey(),
    revision: integer("revision").notNull().default(1),
    packageId: text("package_id")
      .notNull()
      .references(() => tourPackages.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => tourCategories.id, { onDelete: "cascade" }),
    bannerImageId: text("banner_image_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    headline: text("headline").notNull(),
    message: text("message").notNull(),
    placement: text("placement").notNull().default("homepage"),
    priority: integer("priority").notNull().default(0),
    enabled: integer("enabled").notNull().default(0),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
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
    index("idx_special_packages_active").on(
      table.placement,
      table.enabled,
      table.startsAt,
      table.endsAt,
      table.deletedAt,
    ),
  ],
);
