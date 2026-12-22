import { sql } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { catalogueSync } from "../../database/schema";

export type SyncScope =
  | "global"
  | "tours"
  | "destinations"
  | "categories"
  | "promotions"
  | "cms";

export interface SyncVersions {
  global: number;
  tours: number;
  destinations: number;
  categories: number;
  promotions: number;
  cms: number;
  updatedAt: number;
}

const ALL_SCOPES: SyncScope[] = [
  "global",
  "tours",
  "destinations",
  "categories",
  "promotions",
  "cms",
];

export async function readSyncVersions(db: AppDatabase): Promise<SyncVersions> {
  const rows = await db
    .select({
      scope: catalogueSync.scope,
      version: catalogueSync.version,
      updatedAt: catalogueSync.updatedAt,
    })
    .from(catalogueSync);

  const versions: SyncVersions = {
    global: 1,
    tours: 1,
    destinations: 1,
    categories: 1,
    promotions: 1,
    cms: 1,
    updatedAt: 0,
  };

  for (const row of rows) {
    const scope = row.scope as SyncScope;
    if (scope in versions && typeof row.version === "number") {
      versions[scope] = row.version;
    }
    if (typeof row.updatedAt === "number" && row.updatedAt > versions.updatedAt) {
      versions.updatedAt = row.updatedAt;
    }
  }

  return versions;
}

export async function readScopeVersion(
  db: AppDatabase,
  scope: SyncScope = "global",
): Promise<number> {
  try {
    const rows = await db
      .select({ version: catalogueSync.version })
      .from(catalogueSync)
      .where(sql`${catalogueSync.scope} = ${scope}`)
      .limit(1);
    return typeof rows[0]?.version === "number" ? rows[0].version : 1;
  } catch {
    return 1;
  }
}

export async function bumpSyncVersions(
  db: AppDatabase,
  scopes: Exclude<SyncScope, "global">[],
  now = Math.floor(Date.now() / 1000),
): Promise<void> {
  const uniqueScopes: SyncScope[] = ["global", ...new Set(scopes)];
  try {
    for (const scope of ALL_SCOPES) {
      if (!uniqueScopes.includes(scope)) continue;
      await db
        .insert(catalogueSync)
        .values({ scope, version: 2, updatedAt: now })
        .onConflictDoUpdate({
          target: catalogueSync.scope,
          set: {
            version: sql`${catalogueSync.version} + 1`,
            updatedAt: now,
          },
        });
    }
  } catch {
    // Non-fatal fallback if a standalone test DB lacks the sync table
  }
}
