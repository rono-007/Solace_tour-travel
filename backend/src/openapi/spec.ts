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
    { CloudflareAccess: [] },
    { BearerAuth: [] },
  ];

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
    summary: "Atomically upload new image version, conditionally update D1, and queue old key cleanup",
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
