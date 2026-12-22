import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from "@asteasolutions/zod-to-openapi";
import { z } from "../validators/zod";
import {
  tourPackageUpdateSchema,
  tourPackageWriteSchema,
} from "../validators/catalogue";
import {
  emailEnquiryInputSchema,
  enquiryInputSchema,
} from "../validators/enquiries";

export function buildOpenApiDocument(primaryServerUrl?: string) {
  const registry = new OpenAPIRegistry();

  registry.registerComponent("securitySchemes", "SessionCookie", {
    type: "apiKey",
    in: "cookie",
    name: "solace_session",
    description: "Opaque HttpOnly session cookie issued by POST /api/v1/admin/login.",
  });

  registry.registerComponent("securitySchemes", "CloudflareAccess", {
    type: "apiKey",
    in: "header",
    name: "CF-Access-Jwt-Assertion",
    description: "Cloudflare Access signed JWT assertion for staff users.",
  });

  registry.registerComponent("securitySchemes", "BearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description: "Development-only HMAC-SHA256 staff bearer token.",
  });

  const errorEnvelopeSchema = registry.register(
    "ErrorEnvelope",
    z.object({
      error: z.object({
        code: z.string(),
        message: z.string(),
        fields: z.record(z.string(), z.array(z.string())).optional(),
      }),
      requestId: z.string(),
    }),
  );

  const tourWriteSchema = registry.register(
    "TourPackageWrite",
    tourPackageWriteSchema,
  );
  const tourUpdateSchema = registry.register(
    "TourPackageUpdate",
    tourPackageUpdateSchema,
  );
  const whatsappEnquirySchema = registry.register(
    "EnquiryInput",
    enquiryInputSchema,
  );
  const emailEnquirySchema = registry.register(
    "EmailEnquiryInput",
    emailEnquiryInputSchema,
  );

  // Public Endpoints
  registry.registerPath({
    method: "get",
    path: "/api/v1/health",
    tags: ["Health"],
    summary: "Health & D1 readiness check",
    responses: {
      200: { description: "Service and database healthy" },
      503: { description: "Database unavailable" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/public-config",
    tags: ["Public"],
    summary: "Public non-sensitive agency configuration",
    responses: { 200: { description: "Public configuration payload" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/catalogue/bootstrap",
    tags: ["Catalogue Sync"],
    summary: "Aggregated published catalogue, destinations, active deal, and sync version snapshot",
    responses: {
      200: { description: "Full public catalogue snapshot" },
      304: { description: "Not Modified when ETag matches" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/catalogue/manifest",
    tags: ["Catalogue Sync"],
    summary: "Lightweight sync version manifest and delta check for browser caches",
    responses: {
      200: { description: "Sync state and missing/updated items since client version" },
      304: { description: "Not Modified when ETag matches" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/cms/site",
    tags: ["CMS Public"],
    summary: "Get published global appearance, UI copy, templates, and page index",
    responses: { 200: { description: "Published CMS bundle" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/cms/pages/{slug}",
    tags: ["CMS Public"],
    summary: "Get a published CMS page by slug",
    request: { params: z.object({ slug: z.string() }) },
    responses: { 200: { description: "Published page document" }, 404: { description: "Page not found" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/cms/resolve",
    tags: ["CMS Public"],
    summary: "Resolve a public path to a redirect rule or published CMS page",
    request: { query: z.object({ path: z.string() }) },
    responses: { 200: { description: "Resolved redirect or page" }, 404: { description: "Not found" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/tour-types",
    tags: ["Catalogue"],
    summary: "List published tour categories",
    responses: { 200: { description: "Tour category list" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/tour-types/{type}/destinations",
    tags: ["Catalogue"],
    summary: "List published destinations for a tour category",
    request: {
      params: z.object({ type: z.string() }),
    },
    responses: {
      200: { description: "Destinations with plan counts" },
      404: { description: "Category not found" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/tour-types/{type}/destinations/{destination}/plans",
    tags: ["Catalogue"],
    summary: "List published plans for a category and destination",
    request: {
      params: z.object({ type: z.string(), destination: z.string() }),
      query: z.object({ days: z.number().int().optional() }),
    },
    responses: {
      200: { description: "Published plan summaries and destination info" },
      404: { description: "Category or destination not found" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/tour-types/{type}/destinations/{destination}/plans/{plan}",
    tags: ["Catalogue"],
    summary: "Get full published plan itinerary and details (public slug-only DTO)",
    request: {
      params: z.object({
        type: z.string(),
        destination: z.string(),
        plan: z.string(),
      }),
    },
    responses: {
      200: { description: "Full plan itinerary without internal IDs" },
      404: { description: "Plan not found or unpublished" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/packages",
    tags: ["Catalogue"],
    summary: "Search, filter, and paginate published packages",
    request: {
      query: z.object({
        q: z.string().optional(),
        type: z.string().optional(),
        destination: z.string().optional(),
        classification: z.enum(["domestic", "international"]).optional(),
        format: z.enum(["private", "shared"]).optional(),
        minDays: z.number().int().optional(),
        maxDays: z.number().int().optional(),
        featured: z.boolean().optional(),
        page: z.number().int().optional(),
        limit: z.number().int().optional(),
      }),
    },
    responses: { 200: { description: "Paginated tour packages" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/special-packages",
    tags: ["Promotions"],
    summary: "Get active homepage special package promotion",
    request: { query: z.object({ placement: z.string().optional() }) },
    responses: { 200: { description: "Active offer or null" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/media/{id}",
    tags: ["Media"],
    summary: "Serve a published media asset from Neon Object Storage",
    request: {
      params: z.object({ id: z.string().uuid() }),
      query: z.object({ v: z.number().int().min(1).optional() }),
    },
    responses: {
      200: { description: "Image binary stream with immutable cache headers for matching version" },
      404: { description: "Unpublished or missing media asset" },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/enquiries/whatsapp",
    tags: ["Enquiries"],
    summary: "Validate enquiry and format WhatsApp draft link (no DB write)",
    request: {
      body: {
        content: { "application/json": { schema: whatsappEnquirySchema } },
      },
    },
    responses: {
      200: { description: "WhatsApp draft payload" },
      422: {
        description: "Validation error",
        content: { "application/json": { schema: errorEnvelopeSchema } },
      },
      503: { description: "WhatsApp number unconfigured" },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/enquiries/email",
    tags: ["Enquiries"],
    summary: "Persist email enquiry and atomic email outbox job with idempotency",
    request: {
      headers: z.object({ "Idempotency-Key": z.string().min(16).max(128) }),
      body: {
        content: { "application/json": { schema: emailEnquirySchema } },
      },
    },
    responses: {
      202: { description: "Enquiry queued for delivery" },
      409: { description: "Idempotency-Key payload conflict" },
      422: { description: "Validation error" },
      429: { description: "Rate limited" },
    },
  });

  // Protected Admin Endpoints
  const adminSecurity: Array<Record<string, string[]>> = [
    { SessionCookie: [] },
    { CloudflareAccess: [] },
    { BearerAuth: [] },
  ];

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/login",
    tags: ["Admin Auth"],
    summary: "Sign in with staff email and password to receive an HttpOnly session cookie",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              email: z.string().email(),
              password: z.string().min(1),
            }),
          },
        },
      },
    },
    responses: {
      200: { description: "Authenticated; solace_session cookie set" },
      401: { description: "Invalid credentials" },
      429: { description: "Rate limited" },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/change-password",
    tags: ["Admin Auth"],
    security: adminSecurity,
    summary: "Change password and rotate active staff sessions",
    responses: {
      200: { description: "Password updated and session rotated" },
      401: { description: "Invalid password or unauthenticated" },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/me",
    tags: ["Admin Auth"],
    security: adminSecurity,
    summary: "Get authenticated staff profile & permissions",
    responses: { 200: { description: "Staff identity" }, 401: { description: "Unauthorized" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/logout",
    tags: ["Admin Auth"],
    security: adminSecurity,
    summary: "Revoke current staff session tokens server-side and return Zero Trust Access logout URL",
    responses: { 200: { description: "Session revoked" }, 401: { description: "Unauthorized" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/analytics/dashboard",
    tags: ["Admin Analytics"],
    security: adminSecurity,
    summary: "Get staff dashboard metrics",
    responses: { 200: { description: "Dashboard counters" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/analytics/security",
    tags: ["Admin Analytics"],
    security: adminSecurity,
    summary: "Monitor security rejections (401, 403, 429, Turnstile) over recent hours",
    request: { query: z.object({ hours: z.number().int().min(1).max(168).optional() }) },
    responses: { 200: { description: "Aggregated security event counts" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/users/{id}/revoke-sessions",
    tags: ["Admin Users"],
    security: adminSecurity,
    summary: "Immediately revoke active sessions for a staff account",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Sessions revoked" }, 403: { description: "Forbidden" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/tours",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Create a new tour package",
    request: {
      body: { content: { "application/json": { schema: tourWriteSchema } } },
    },
    responses: { 201: { description: "Created package" }, 409: { description: "Slug conflict" } },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/admin/tours/{id}",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Update tour package with optimistic version lock",
    request: {
      params: z.object({ id: z.string().uuid() }),
      body: { content: { "application/json": { schema: tourUpdateSchema } } },
    },
    responses: { 200: { description: "Updated package" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/tours/{id}/publish",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Validate completeness and publish tour package",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Published" }, 422: { description: "Incomplete itinerary or inclusions" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/tours/{id}/restore",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Restore a soft-deleted tour package as draft",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Restored package" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/destinations/{id}/restore",
    tags: ["Admin Destinations"],
    security: adminSecurity,
    summary: "Restore a soft-deleted destination as draft",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Restored destination" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/promotions/{id}/restore",
    tags: ["Admin Promotions"],
    security: adminSecurity,
    summary: "Restore a soft-deleted promotion (disabled by default)",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Restored promotion" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/media",
    tags: ["Admin Media"],
    security: adminSecurity,
    summary: "Upload validated image to Neon Object Storage and register in D1",
    responses: { 201: { description: "Uploaded media metadata" }, 422: { description: "Invalid image" } },
  });

  registry.registerPath({
    method: "put",
    path: "/api/v1/admin/media/{id}",
    tags: ["Admin Media"],
    security: adminSecurity,
    summary: "Atomically upload new image version (with optimistic version check in multipart/JSON), conditionally update D1, and queue old key cleanup",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Replaced media metadata" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/admin/media/{id}",
    tags: ["Admin Media"],
    security: adminSecurity,
    summary: "Delete unreferenced image from Neon Object Storage and D1",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Deleted" }, 409: { description: "Asset still referenced" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/enquiries",
    tags: ["Admin Enquiries"],
    security: adminSecurity,
    summary: "List enquiries scoped by assignment/permission",
    responses: { 200: { description: "Enquiries list" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/enquiries/export",
    tags: ["Admin Enquiries"],
    security: adminSecurity,
    summary: "Export enquiries (audited, restricted by enquiries:export permission)",
    responses: { 200: { description: "Exported enquiries" }, 403: { description: "Forbidden" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/enquiries/{id}/outbox-events",
    tags: ["Admin Enquiries"],
    security: adminSecurity,
    summary: "View immutable email delivery attempt audit history for an enquiry",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Outbox events" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/enquiries/outbox/{jobId}/retry",
    tags: ["Admin Enquiries"],
    security: adminSecurity,
    summary: "Requeue a failed email outbox job (restricted to failed state)",
    request: { params: z.object({ jobId: z.string().uuid() }) },
    responses: { 200: { description: "Job requeued" }, 409: { description: "Job not eligible" } },
  });

  registry.registerPath({
    method: "put",
    path: "/api/v1/admin/settings/{key}",
    tags: ["Admin Settings"],
    security: adminSecurity,
    summary: "Upsert allowlisted site configuration key with optimistic lock",
    request: { params: z.object({ key: z.string() }) },
    responses: { 200: { description: "Setting updated" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/audit-logs",
    tags: ["Admin Audit"],
    security: adminSecurity,
    summary: "Query immutable staff audit trail",
    responses: { 200: { description: "Audit records" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/tours/{id}/preview",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Preview staged draft or live tour package in public format without exposing internal IDs",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Preview tour payload" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/tours/{id}/revisions",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "List immutable revision history for a tour package",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Tour revision history" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/tours/{id}/revisions/restore",
    tags: ["Admin Tours"],
    security: adminSecurity,
    summary: "Restore a historical tour revision as a new revision (staging as draft if live)",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Revision restored" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/media/{id}/references",
    tags: ["Admin Media"],
    security: adminSecurity,
    summary: "Inspect active package, destination, promotion, and CMS references for a media asset",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Media reference details" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/media/{id}/raw",
    tags: ["Admin Media"],
    security: adminSecurity,
    summary: "Serve authenticated admin preview of any image including drafts",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Image bytes" }, 404: { description: "Asset not found" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/documents",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "List CMS documents (pages, templates, global appearance, shared UI copy)",
    responses: { 200: { description: "CMS document list" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/reserved-slugs",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "List system-reserved CMS page slugs (including travel-guides and built-in routes)",
    responses: { 200: { description: "Reserved slug allowlist metadata" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/cms/pages",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Create a new CMS page with an initial draft revision",
    responses: { 201: { description: "CMS page created" }, 409: { description: "Slug conflict" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/documents/{id}",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Get CMS document with current draft and published revision payloads",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "CMS document detail" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/documents/{id}/preview",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Get authenticated draft preview payload for a CMS document",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "CMS draft preview" } },
  });

  registry.registerPath({
    method: "put",
    path: "/api/v1/admin/cms/documents/{id}",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Save a new immutable draft revision with optimistic concurrency check",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Draft saved" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/cms/documents/{id}/publish",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Atomically publish the active or specified immutable CMS revision",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Document published" }, 409: { description: "Version conflict" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/cms/documents/{id}/archive",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Archive a CMS page document",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Document archived" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/documents/{id}/revisions",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "List immutable revision history for a CMS document",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "CMS revision history" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/cms/documents/{id}/restore",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Restore an older CMS revision as a new draft revision",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Revision restored to draft" } },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/admin/cms/redirects",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "List CMS URL redirects",
    responses: { 200: { description: "Redirect rules" } },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/admin/cms/redirects",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Create or update a validated loop-free URL redirect",
    responses: { 201: { description: "Redirect created" }, 400: { description: "Loop or invalid path" } },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/admin/cms/redirects/{id}",
    tags: ["Admin CMS"],
    security: adminSecurity,
    summary: "Delete a CMS redirect rule",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 200: { description: "Redirect deleted" } },
  });

  const servers = [
    ...(primaryServerUrl
      ? [{ url: primaryServerUrl, description: "Current host" }]
      : []),
    {
      url: "https://solace-api.internal-dev-solace.workers.dev",
      description: "Cloudflare Workers",
    },
    { url: "http://localhost:8787", description: "Local Wrangler dev" },
  ].filter(
    (entry, index, arr) =>
      arr.findIndex((item) => item.url === entry.url) === index,
  );

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Solace Tours & Travels API",
      version: "1.0.0",
      description:
        "Cloudflare Workers + Hono + D1 + Neon Object Storage API for Solace Tours & Travels.",
    },
    servers,
  });
}
