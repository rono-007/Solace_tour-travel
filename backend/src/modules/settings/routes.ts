import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import { siteSettings } from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { parseJsonSafe } from "../../utils/slug";
import { recordAudit } from "../audit/service";

const ALLOWED_SETTING_KEYS = new Set([
  "whatsapp_number",
  "agency_name",
  "support_email",
  "default_currency",
  "booking_notice",
]);

const updateSettingSchema = z.object({
  version: z.number().int().min(1).optional(),
  value: z.union([z.string().max(1000), z.number(), z.boolean()]),
  isPublic: z.boolean().default(false),
  description: z.string().trim().max(300).default(""),
});

export function createPublicSettingsRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/", async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select({
        key: siteSettings.key,
        valueJson: siteSettings.valueJson,
      })
      .from(siteSettings)
      .where(eq(siteSettings.isPublic, 1));

    const map = new Map<string, unknown>();
    for (const row of rows) {
      map.set(row.key, parseJsonSafe<unknown>(row.valueJson, null));
    }

    const whatsappRaw =
      (typeof map.get("whatsapp_number") === "string"
        ? (map.get("whatsapp_number") as string)
        : "") ||
      c.env.WHATSAPP_NUMBER ||
      "";
    const whatsappNumber = /^[1-9]\d{6,14}$/.test(whatsappRaw)
      ? whatsappRaw
      : "";

    return ok(
      c,
      {
        whatsappNumber,
        siteUrl: c.env.SITE_URL || "",
        mediaOrigin: c.env.MEDIA_ORIGIN || "",
        agencyName:
          typeof map.get("agency_name") === "string"
            ? map.get("agency_name")
            : "Solace Tours and Travels",
        bookingNotice:
          typeof map.get("booking_notice") === "string"
            ? map.get("booking_notice")
            : "",
      },
      200,
      undefined,
      "public, max-age=60",
    );
  });

  return router;
}

export function createAdminSettingsRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("settings:read"), async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db.select().from(siteSettings);
    return ok(
      c,
      rows.map((r) => ({
        key: r.key,
        value: parseJsonSafe(r.valueJson, null),
        isPublic: r.isPublic === 1,
        description: r.description,
        version: r.version,
        updatedAt: r.updatedAt,
      })),
      200,
      undefined,
      "no-store",
    );
  });

  router.put("/:key", requirePermission("settings:write"), async (c) => {
    const key = c.req.param("key").trim();
    if (!ALLOWED_SETTING_KEYS.has(key)) {
      throw new NotFoundError("Unknown setting key.");
    }

    const input = updateSettingSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const staff = c.get("staff")!;
    const now = Math.floor(Date.now() / 1000);

    const existingRows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, key))
      .limit(1);
    const existing = existingRows[0];

    if (existing) {
      if (input.version !== undefined && existing.version !== input.version) {
        throw new ConflictError("Setting was modified concurrently.");
      }
      const updated = await db
        .update(siteSettings)
        .set({
          valueJson: JSON.stringify(input.value),
          isPublic: input.isPublic ? 1 : 0,
          description: input.description || existing.description,
          updatedBy: staff.id,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(siteSettings.key, key),
            eq(siteSettings.version, existing.version),
          ),
        )
        .returning();
      if (!updated[0]) throw new ConflictError("Concurrent setting update.");
    } else {
      await db.insert(siteSettings).values({
        key,
        valueJson: JSON.stringify(input.value),
        isPublic: input.isPublic ? 1 : 0,
        description: input.description,
        updatedBy: staff.id,
        version: 1,
        updatedAt: now,
      });
    }

    await recordAudit(c, db, {
      action: "setting.upsert",
      resourceType: "site_setting",
      resourceId: key,
      changes: { isPublic: input.isPublic },
    });

    return ok(
      c,
      { key, value: input.value, isPublic: input.isPublic, updatedAt: now },
      200,
      undefined,
      "no-store",
    );
  });

  return router;
}
