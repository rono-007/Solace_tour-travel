import type { Context } from "hono";
import { createDb } from "../../database/client";
import type { AppEnv, AuthStaff } from "../../types/env";
import { ConflictError, NotFoundError, ValidationError } from "../../utils/errors";
import { recordAudit } from "../audit/service";
import { mapAdminSetting, mapPublicConfig } from "./mapper";
import {
  findSettingByKey,
  insertSettingRow,
  listAllSettingsRows,
  listPublicSettingsRows,
  updateSettingWithVersion,
} from "./repository";
import { ALLOWED_SETTING_KEYS, type UpdateSettingInput } from "./schemas";

function validateSettingValue(key: string, value: string | number | boolean) {
  if (key === "whatsapp_number") {
    if (typeof value !== "string" || !/^[1-9]\d{6,14}$/.test(value.trim())) {
      throw new ValidationError("whatsapp_number must be 7-15 international digits with no + prefix.");
    }
  }
  if (key === "support_email") {
    if (
      typeof value !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
    ) {
      throw new ValidationError("support_email must be a valid email address.");
    }
  }
}

export async function getPublicConfigService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const rows = await listPublicSettingsRows(db);
  return mapPublicConfig(rows, c.env);
}

export async function listSettingsService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const rows = await listAllSettingsRows(db);
  return rows.map(mapAdminSetting);
}

export async function upsertSettingService(
  c: Context<AppEnv>,
  staff: AuthStaff,
  key: string,
  input: UpdateSettingInput,
) {
  if (!ALLOWED_SETTING_KEYS.has(key)) {
    throw new NotFoundError("Unknown setting key.");
  }

  validateSettingValue(key, input.value);

  const db = createDb(c.env.DB);
  const now = Math.floor(Date.now() / 1000);
  const existing = await findSettingByKey(db, key);
  let nextVersion = 1;

  if (existing) {
    if (input.version !== undefined && existing.version !== input.version) {
      throw new ConflictError("Setting was modified concurrently.");
    }
    const updated = await updateSettingWithVersion(db, key, existing.version, {
      valueJson: JSON.stringify(input.value),
      isPublic: input.isPublic ? 1 : 0,
      description: input.description || existing.description,
      updatedBy: staff.id,
      now,
    });
    if (!updated) throw new ConflictError("Concurrent setting update.");
    nextVersion = updated.version;
  } else {
    await insertSettingRow(db, key, {
      valueJson: JSON.stringify(input.value),
      isPublic: input.isPublic ? 1 : 0,
      description: input.description,
      updatedBy: staff.id,
      now,
    });
  }

  await recordAudit(c, db, {
    action: "setting.upsert",
    resourceType: "site_setting",
    resourceId: key,
    changes: { isPublic: input.isPublic, version: nextVersion },
  });

  return {
    key,
    value: input.value,
    isPublic: input.isPublic,
    version: nextVersion,
    updatedAt: now,
  };
}
