import { and, eq } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import { siteSettings } from "../../database/schema";

export async function listPublicSettingsRows(db: AppDatabase) {
  return db
    .select({
      key: siteSettings.key,
      valueJson: siteSettings.valueJson,
    })
    .from(siteSettings)
    .where(eq(siteSettings.isPublic, 1));
}

export async function listAllSettingsRows(db: AppDatabase) {
  return db.select().from(siteSettings);
}

export async function findSettingByKey(db: AppDatabase, key: string) {
  const rows = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, key))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateSettingWithVersion(
  db: AppDatabase,
  key: string,
  expectedVersion: number,
  values: {
    valueJson: string;
    isPublic: number;
    description: string;
    updatedBy: string;
    now: number;
  },
) {
  const updated = await db
    .update(siteSettings)
    .set({
      valueJson: values.valueJson,
      isPublic: values.isPublic,
      description: values.description,
      updatedBy: values.updatedBy,
      version: expectedVersion + 1,
      updatedAt: values.now,
    })
    .where(
      and(eq(siteSettings.key, key), eq(siteSettings.version, expectedVersion)),
    )
    .returning();
  return updated[0] ?? null;
}

export async function insertSettingRow(
  db: AppDatabase,
  key: string,
  values: {
    valueJson: string;
    isPublic: number;
    description: string;
    updatedBy: string;
    now: number;
  },
) {
  await db.insert(siteSettings).values({
    key,
    valueJson: values.valueJson,
    isPublic: values.isPublic,
    description: values.description,
    updatedBy: values.updatedBy,
    version: 1,
    updatedAt: values.now,
  });
}
