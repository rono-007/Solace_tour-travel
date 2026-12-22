import { Hono } from "hono";
import { withEdgeCache } from "../../services/cache/edge-cache";
import type { AppEnv } from "../../types/env";
import { z } from "../../validators/zod";
import {
  getCatalogueBootstrapService,
  getCatalogueManifestService,
} from "./service";

const manifestQuerySchema = z.object({
  since: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  toursSince: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  destSince: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  catsSince: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  offerKey: z.string().trim().max(100).optional(),
});

export function createPublicCatalogueSyncRoutes() {
  const router = new Hono<AppEnv>();

  router.get("/catalogue/bootstrap", async (c) => {
    return withEdgeCache(
      c,
      {
        syncScope: "global",
        cacheControl:
          "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400",
      },
      async () => {
        const { payload, etag } = await getCatalogueBootstrapService(c);
        return new Response(JSON.stringify({ data: payload }), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control":
              "public, max-age=60, s-maxage=3600, stale-while-revalidate=86400",
            ETag: etag,
          },
        });
      },
    );
  });

  router.get("/catalogue/manifest", async (c) => {
    const query = manifestQuerySchema.parse(c.req.query());
    const hasQuery =
      query.since !== undefined ||
      query.toursSince !== undefined ||
      query.offerKey !== undefined;

    return withEdgeCache(
      c,
      {
        syncScope: "global",
        cacheControl: hasQuery
          ? "public, max-age=0, must-revalidate, s-maxage=60"
          : "public, max-age=0, must-revalidate, s-maxage=300",
      },
      async () => {
        const { payload, etag, ttlSeconds } = await getCatalogueManifestService(
          c,
          {
            since: query.since,
            sinceTours: query.toursSince,
            sinceDestinations: query.destSince,
            sinceCategories: query.catsSince,
            sinceOfferKey: query.offerKey,
          },
        );
        return new Response(JSON.stringify({ data: payload }), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=0, must-revalidate, s-maxage=${ttlSeconds}`,
            ETag: etag,
          },
        });
      },
    );
  });

  return router;
}
