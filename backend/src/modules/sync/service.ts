import type { Context } from "hono";
import { createDb } from "../../database/client";
import { readSyncVersions } from "../../services/cache/sync-state";
import type { AppEnv } from "../../types/env";
import { mapPublicPromotion } from "../promotions/mapper";
import { findActivePublicPromotion } from "../promotions/repository";
import { queryBootstrapSnapshot } from "./repository";

export function buildOfferSignature(
  offer: { id: string; revision: number } | null,
): string {
  return offer ? `${offer.id}:${offer.revision}` : "none";
}

export async function getCatalogueBootstrapService(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const now = Math.floor(Date.now() / 1000);
  const snapshot = await queryBootstrapSnapshot(db, now);
  const offerKey = buildOfferSignature(snapshot.offer);
  const etag = `"bootstrap-v${snapshot.versions.global}-o${offerKey}"`;
  return {
    payload: {
      version: snapshot.versions.global,
      versions: snapshot.versions,
      offerKey,
      generatedAt: now,
      categories: snapshot.categories,
      destinations: snapshot.destinations,
      tours: snapshot.tours,
      offer: snapshot.offer,
    },
    etag,
  };
}

export async function getCatalogueManifestService(
  c: Context<AppEnv>,
  options: {
    since?: number;
    sinceTours?: number;
    sinceDestinations?: number;
    sinceCategories?: number;
    sinceOfferKey?: string;
  },
) {
  const db = createDb(c.env.DB);
  const now = Math.floor(Date.now() / 1000);
  const [versions, promoHit] = await Promise.all([
    readSyncVersions(db),
    findActivePublicPromotion(db, "homepage", now),
  ]);

  const offer = promoHit ? mapPublicPromotion(promoHit) : null;
  const offerKey = buildOfferSignature(offer);
  const etag = `"manifest-v${versions.global}-o${offerKey}"`;

  const versionMatched =
    options.since !== undefined && options.since === versions.global;
  const offerMatched =
    options.sinceOfferKey === undefined || options.sinceOfferKey === offerKey;

  if (versionMatched && offerMatched) {
    return {
      payload: {
        upToDate: true,
        version: versions.global,
        versions,
        offerKey,
        offerChanged: false,
        toursChanged: false,
      },
      etag,
      ttlSeconds: offer
        ? Math.max(15, Math.min(300, offer.expiresAt - now))
        : 300,
    };
  }

  const toursNeedSync =
    options.since === undefined ||
    (options.sinceTours !== undefined
      ? options.sinceTours !== versions.tours ||
        (options.sinceDestinations !== undefined &&
          options.sinceDestinations !== versions.destinations) ||
        (options.sinceCategories !== undefined &&
          options.sinceCategories !== versions.categories)
      : options.since !== versions.global);

  if (!toursNeedSync && !offerMatched) {
    return {
      payload: {
        upToDate: false,
        version: versions.global,
        versions,
        offerKey,
        offerChanged: true,
        offer,
        toursChanged: false,
      },
      etag,
      ttlSeconds: offer
        ? Math.max(15, Math.min(300, offer.expiresAt - now))
        : 300,
    };
  }

  const snapshot = await queryBootstrapSnapshot(db, now);
  return {
    payload: {
      upToDate: false,
      version: snapshot.versions.global,
      versions: snapshot.versions,
      offerKey,
      offerChanged: !offerMatched || options.since === undefined,
      offer,
      toursChanged: true,
      categories: snapshot.categories,
      destinations: snapshot.destinations,
      tours: snapshot.tours,
    },
    etag,
    ttlSeconds: offer
      ? Math.max(15, Math.min(300, offer.expiresAt - now))
      : 300,
  };
}
