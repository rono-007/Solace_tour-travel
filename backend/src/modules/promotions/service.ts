import type { Context } from "hono";
import { createDb } from "../../database/client";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError, ValidationError } from "../../utils/errors";
import { recordAudit } from "../audit/service";
import { bumpSyncVersions } from "../../services/cache/sync-state";
import { purgePublicEdgeCaches } from "../../services/cache/edge-cache";
import { mapAdminPromotion, mapPublicPromotion } from "./mapper";
import {
  activeMediaExists,
  findActivePublicPromotion,
  findPromotionById,
  insertPromotion,
  listAdminPromotions,
  packageCategoryLinkExists,
  restorePromotionRow,
  softDeletePromotion,
  updatePromotionWithVersion,
} from "./repository";
import type { PromotionUpdateInput, PromotionWriteInput } from "./schemas";

export async function getPublicPromotionService(
  c: Context<AppEnv>,
  placement: string,
) {
  const db = createDb(c.env.DB);
  const now = Math.floor(Date.now() / 1000);
  const hit = await findActivePublicPromotion(db, placement, now);
  if (!hit) return null;
  return mapPublicPromotion(hit);
}

export async function listPromotionsService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const rows = await listAdminPromotions(db);
  return rows.map(mapAdminPromotion);
}

export async function createPromotionService(
  c: Context<AppEnv>,
  input: PromotionWriteInput,
) {
  const db = createDb(c.env.DB);

  const hasLink = await packageCategoryLinkExists(
    db,
    input.packageId,
    input.categoryId,
  );
  if (!hasLink) {
    throw new ValidationError(
      "The selected package is not linked to the specified category.",
    );
  }

  if (input.bannerImageId) {
    const hasBanner = await activeMediaExists(db, input.bannerImageId);
    if (!hasBanner) {
      throw new NotFoundError("Referenced banner image not found.");
    }
  }

  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const created = await insertPromotion(db, id, input, now);

  await recordAudit(c, db, {
    action: "promotion.create",
    resourceType: "special_package",
    resourceId: id,
    changes: { headline: input.headline, enabled: input.enabled },
  });

  await bumpSyncVersions(db, ["promotions"], now);
  await purgePublicEdgeCaches(c);

  return mapAdminPromotion(created);
}

export async function updatePromotionService(
  c: Context<AppEnv>,
  id: string,
  input: PromotionUpdateInput,
) {
  const db = createDb(c.env.DB);
  const existing = await findPromotionById(db, id, false);
  if (!existing) throw new NotFoundError("Promotion not found.");
  if (existing.version !== input.version) {
    throw new ConflictError("Promotion was modified concurrently.");
  }

  const nextPackageId = input.packageId ?? existing.packageId;
  const nextCategoryId = input.categoryId ?? existing.categoryId;
  if (
    nextPackageId !== existing.packageId ||
    nextCategoryId !== existing.categoryId
  ) {
    const hasLink = await packageCategoryLinkExists(
      db,
      nextPackageId,
      nextCategoryId,
    );
    if (!hasLink) {
      throw new ValidationError(
        "The selected package is not linked to the specified category.",
      );
    }
  }

  const startsAt = input.startsAt ?? existing.startsAt;
  const endsAt = input.endsAt ?? existing.endsAt;
  if (endsAt <= startsAt) {
    throw new ValidationError("End date must be after start date.");
  }

  if (input.bannerImageId) {
    const hasBanner = await activeMediaExists(db, input.bannerImageId);
    if (!hasBanner) {
      throw new NotFoundError("Referenced banner image not found.");
    }
  }

  const bumpRevision =
    (input.headline !== undefined && input.headline !== existing.headline) ||
    (input.message !== undefined && input.message !== existing.message) ||
    nextPackageId !== existing.packageId ||
    nextCategoryId !== existing.categoryId ||
    (input.enabled === true && existing.enabled === 0);

  const now = Math.floor(Date.now() / 1000);
  const updated = await updatePromotionWithVersion(db, id, input.version, {
    packageId: nextPackageId,
    categoryId: nextCategoryId,
    headline: input.headline ?? existing.headline,
    message: input.message ?? existing.message,
    priority: input.priority ?? existing.priority,
    enabled:
      input.enabled === undefined ? existing.enabled : input.enabled ? 1 : 0,
    startsAt,
    endsAt,
    bannerImageId:
      input.bannerImageId === undefined
        ? existing.bannerImageId
        : input.bannerImageId,
    revision: bumpRevision ? existing.revision + 1 : existing.revision,
    now,
  });

  if (!updated) throw new ConflictError("Concurrent promotion update.");

  await recordAudit(c, db, {
    action: "promotion.update",
    resourceType: "special_package",
    resourceId: id,
    changes: { enabled: updated.enabled === 1, revision: updated.revision },
  });

  await bumpSyncVersions(db, ["promotions"], now);
  await purgePublicEdgeCaches(c);

  return mapAdminPromotion(updated);
}

export async function softDeletePromotionService(
  c: Context<AppEnv>,
  id: string,
) {
  const db = createDb(c.env.DB);
  const existing = await findPromotionById(db, id, false);
  if (!existing) throw new NotFoundError("Promotion not found.");

  const now = Math.floor(Date.now() / 1000);
  const deleted = await softDeletePromotion(db, id, existing.version, now);
  if (!deleted) throw new ConflictError("Concurrent promotion update.");

  await recordAudit(c, db, {
    action: "promotion.delete",
    resourceType: "special_package",
    resourceId: id,
  });

  await bumpSyncVersions(db, ["promotions"], now);
  await purgePublicEdgeCaches(c);

  return { deleted: true };
}

export async function restorePromotionService(
  c: Context<AppEnv>,
  id: string,
  expectedVersion?: number,
) {
  const db = createDb(c.env.DB);
  const existing = await findPromotionById(db, id, true);
  if (!existing) throw new NotFoundError("Promotion not found.");
  if (!existing.deletedAt) {
    throw new ConflictError("Promotion is not deleted.");
  }
  const version = expectedVersion ?? existing.version;
  if (existing.version !== version) {
    throw new ConflictError("Promotion was modified concurrently.");
  }

  const now = Math.floor(Date.now() / 1000);
  const restored = await restorePromotionRow(db, id, version, now);
  if (!restored) throw new ConflictError("Concurrent promotion restore.");

  await recordAudit(c, db, {
    action: "promotion.restore",
    resourceType: "special_package",
    resourceId: id,
  });

  await bumpSyncVersions(db, ["promotions"], now);
  await purgePublicEdgeCaches(c);

  return mapAdminPromotion(restored);
}
