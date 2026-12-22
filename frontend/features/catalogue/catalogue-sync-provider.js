"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  diffTourCatalogues,
  readCachedCatalogueState,
  writeCachedCatalogueState,
} from "./browser-cache.client";

const CatalogueSyncContext = createContext({
  offer: null,
  categories: null,
  destinations: null,
  tours: null,
  syncVersion: null,
  lastDelta: null,
});

export function useSyncedCatalogue() {
  return useContext(CatalogueSyncContext);
}

const MIN_RECHECK_MS = 30_000;

export default function CatalogueSyncProvider({
  initialOffer = null,
  children,
}) {
  const [offer, setOffer] = useState(initialOffer);
  const [categories, setCategories] = useState(null);
  const [destinations, setDestinations] = useState(null);
  const [tours, setTours] = useState(null);
  const [syncVersion, setSyncVersion] = useState(null);
  const [lastDelta, setLastDelta] = useState(null);

  const inFlightRef = useRef(false);
  const lastCheckAtRef = useRef(0);

  useEffect(() => {
    setOffer(initialOffer);
  }, [initialOffer]);

  useEffect(() => {
    let active = true;

    async function syncWithBackend(force = false) {
      const nowMs = Date.now();
      if (inFlightRef.current) return;
      if (!force && nowMs - lastCheckAtRef.current < MIN_RECHECK_MS) return;

      inFlightRef.current = true;
      lastCheckAtRef.current = nowMs;

      try {
        const { meta, snapshot } = await readCachedCatalogueState();

        // First-ever visit: hydrate React from cache if present, or fetch single bootstrap once
        if (snapshot && active) {
          if (Array.isArray(snapshot.categories)) setCategories(snapshot.categories);
          if (Array.isArray(snapshot.destinations)) setDestinations(snapshot.destinations);
          if (Array.isArray(snapshot.tours)) setTours(snapshot.tours);
          if (snapshot.offer !== undefined) setOffer(snapshot.offer);
        }

        if (!meta?.version || !snapshot) {
          const bootRes = await fetch("/api/v1/catalogue/bootstrap", {
            method: "GET",
            headers: { Accept: "application/json" },
          });
          if (!bootRes.ok) return;
          const bootJson = await bootRes.json();
          const boot = bootJson?.data;
          if (!boot || !active) return;

          const etag = bootRes.headers.get("ETag") || "";
          await writeCachedCatalogueState({
            meta: {
              version: boot.version,
              toursVersion: boot.versions?.tours ?? boot.version,
              destinationsVersion: boot.versions?.destinations ?? boot.version,
              categoriesVersion: boot.versions?.categories ?? boot.version,
              promotionsVersion: boot.versions?.promotions ?? boot.version,
              offerKey: boot.offerKey || "none",
              etag,
              checkedAt: nowMs,
            },
            snapshot: {
              categories: boot.categories,
              destinations: boot.destinations,
              tours: boot.tours,
              offer: boot.offer ?? null,
              updatedAt: nowMs,
            },
          });

          setCategories(boot.categories);
          setDestinations(boot.destinations);
          setTours(boot.tours);
          setOffer(boot.offer ?? null);
          setSyncVersion(boot.version);
          return;
        }

        // Repeat visit: ask manifest if anything changed since our cached IndexedDB version
        const qs = new URLSearchParams({
          since: String(meta.version),
          toursSince: String(meta.toursVersion ?? meta.version),
          destSince: String(meta.destinationsVersion ?? meta.version),
          catsSince: String(meta.categoriesVersion ?? meta.version),
          offerKey: meta.offerKey || "none",
        });

        const headers = { Accept: "application/json" };
        if (meta.etag) headers["If-None-Match"] = meta.etag;

        const manifestRes = await fetch(`/api/v1/catalogue/manifest?${qs.toString()}`, {
          method: "GET",
          cache: "no-cache",
          headers,
        });

        if (manifestRes.status === 304) {
          setSyncVersion(meta.version);
          return;
        }
        if (!manifestRes.ok) return;

        const manifestJson = await manifestRes.json();
        const delta = manifestJson?.data;
        if (!delta || !active) return;

        const nextEtag = manifestRes.headers.get("ETag") || meta.etag || "";
        if (delta.upToDate) {
          await writeCachedCatalogueState({
            meta: { ...meta, etag: nextEtag, checkedAt: nowMs },
          });
          setSyncVersion(delta.version);
          return;
        }

        const nextCategories = delta.toursChanged
          ? delta.categories
          : snapshot.categories;
        const nextDestinations = delta.toursChanged
          ? delta.destinations
          : snapshot.destinations;
        const nextTours = delta.toursChanged ? delta.tours : snapshot.tours;
        const nextOffer = delta.offerChanged ? delta.offer : snapshot.offer;

        const tourDiff = delta.toursChanged
          ? diffTourCatalogues(snapshot.tours, delta.tours)
          : { addedOrUpdated: [], removed: [] };

        await writeCachedCatalogueState({
          meta: {
            version: delta.version,
            toursVersion: delta.versions?.tours ?? delta.version,
            destinationsVersion: delta.versions?.destinations ?? delta.version,
            categoriesVersion: delta.versions?.categories ?? delta.version,
            promotionsVersion: delta.versions?.promotions ?? delta.version,
            offerKey: delta.offerKey || "none",
            etag: nextEtag,
            checkedAt: nowMs,
          },
          snapshot: {
            categories: nextCategories,
            destinations: nextDestinations,
            tours: nextTours,
            offer: nextOffer ?? null,
            updatedAt: nowMs,
          },
        });

        if (delta.toursChanged) {
          setCategories(nextCategories);
          setDestinations(nextDestinations);
          setTours(nextTours);
        }
        if (delta.offerChanged) {
          setOffer(nextOffer ?? null);
        }
        setSyncVersion(delta.version);
        if (tourDiff.addedOrUpdated.length || tourDiff.removed.length || delta.offerChanged) {
          setLastDelta({
            addedOrUpdatedCount: tourDiff.addedOrUpdated.length,
            removedCount: tourDiff.removed.length,
            offerChanged: Boolean(delta.offerChanged),
            syncedAt: nowMs,
          });
        }
      } catch {
        // Silent background failure; SSR data remains intact
      } finally {
        inFlightRef.current = false;
      }
    }

    syncWithBackend(true);

    function handleVisibilityOrFocus() {
      if (document.visibilityState === "visible") {
        syncWithBackend(false);
      }
    }

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, []);

  const value = useMemo(
    () => ({
      offer,
      categories,
      destinations,
      tours,
      syncVersion,
      lastDelta,
    }),
    [offer, categories, destinations, tours, syncVersion, lastDelta],
  );

  return (
    <CatalogueSyncContext.Provider value={value}>
      {children}
    </CatalogueSyncContext.Provider>
  );
}
