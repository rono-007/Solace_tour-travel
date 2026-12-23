import type { Context } from "hono";
import { Hono } from "hono";
import { createDb } from "../../database/client";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import { verifyTurnstileIfConfigured } from "../../middleware/turnstile";
import type { AppEnv } from "../../types/env";
import { NotFoundError } from "../../utils/errors";
import { ok } from "../../utils/response";
import { uuidSchema } from "../../validators/common";
import { assertEnquiryAccess } from "../auth/policy";
import {
  extractSafeClientIp,
  recordAudit,
  recordAuditSafe,
} from "../audit/service";
import { formatEnquiryDetailDto, formatEnquirySummaryDto } from "./mapper";
import {
  enquiryOverview,
  findEnquiryDetailById,
  listEnquiriesScoped,
  listFailedOutboxJobs,
  listOutboxEventsByEnquiryId,
} from "./repository";
import {
  adminEnquiryListQuerySchema,
  adminUpdateEnquirySchema,
  noteCreateSchema,
} from "./schemas";
import {
  addEnquiryNoteService,
  createWhatsappDraftService,
  retryFailedOutboxJobService,
  submitEmailEnquiryService,
  updateEnquiryAdminService,
} from "./service";

async function enforceTurnstile(
  c: Context<AppEnv>,
  body: Record<string, unknown>,
) {
  const turnstileToken =
    (typeof body.turnstileToken === "string"
      ? body.turnstileToken
      : c.req.header("CF-Turnstile-Response")) || undefined;

  try {
    await verifyTurnstileIfConfigured(
      c.env,
      turnstileToken,
      extractSafeClientIp(c),
      "enquiry",
    );
  } catch (err) {
    await recordAuditSafe(c, createDb(c.env.DB), {
      action: "turnstile.failed",
      resourceType: "turnstile",
      resourceId: c.req.path,
      result: "denied",
      actorEmail: "anonymous",
      actorRole: "public",
      changes: {
        reason: err instanceof Error ? err.message : "verification_failed",
      },
    });
    throw err;
  }
}

export function createPublicEnquiriesRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", bodyLimitMiddleware(32 * 1024));

  router.post(
    "/whatsapp",
    rateLimitMiddleware({
      bucket: "enquiry-whatsapp",
      bindingName: "RL_PUBLIC_ENQUIRY",
      maxRequests: 20,
      windowSeconds: 60,
    }),
    async (c) => {
      const body = (await c.req.json()) as Record<string, unknown>;
      await enforceTurnstile(c, body);

      const draft = await createWhatsappDraftService(c.env, body);
      return ok(c, draft, 200, undefined, "no-store");
    },
  );

  router.post(
    "/email",
    rateLimitMiddleware({
      bucket: "enquiry-email",
      bindingName: "RL_PUBLIC_ENQUIRY",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      const body = (await c.req.json()) as Record<string, unknown>;
      await enforceTurnstile(c, body);

      const result = await submitEmailEnquiryService(
        c.env,
        body,
        c.req.header("Idempotency-Key"),
        c.get("requestId") || "public",
      );
      return ok(c, result, 202, undefined, "no-store");
    },
  );

  return router;
}

export function createAdminEnquiriesRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", authenticateStaff);

  router.get("/", requirePermission("enquiries:read"), async (c) => {
    const query = adminEnquiryListQuerySchema.parse(c.req.query());
    const staff = c.get("staff")!;
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;

    const assignedOnlyUserId = staff.permissions.includes("enquiries:read_all")
      ? undefined
      : staff.id;

    const rows = await listEnquiriesScoped(db, {
      status: query.status,
      service: query.service,
      assignedOnlyUserId,
      limit: query.limit,
      offset,
    });

    const data = rows.map(({ enquiry, outboxState, outboxError }) =>
      formatEnquirySummaryDto(enquiry, outboxState, outboxError),
    );

    return ok(
      c,
      data,
      200,
      {
        page: query.page,
        limit: query.limit,
        scope: assignedOnlyUserId ? "assigned" : "all",
      },
      "no-store",
    );
  });

  router.get("/overview", requirePermission("enquiries:read"), async (c) => {
    const staff = c.get("staff")!;
    const assignedTo = staff.permissions.includes("enquiries:read_all") ? undefined : staff.id;
    const data = await enquiryOverview(createDb(c.env.DB), assignedTo);
    return ok(c, data, 200, undefined, "no-store");
  });

  router.get("/export", requirePermission("enquiries:export"), async (c) => {
    const query = adminEnquiryListQuerySchema.parse(c.req.query());
    const staff = c.get("staff")!;
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;
    const assignedOnlyUserId = staff.permissions.includes("enquiries:read_all")
      ? undefined
      : staff.id;

    const rows = await listEnquiriesScoped(db, {
      status: query.status,
      service: query.service,
      assignedOnlyUserId,
      limit: query.limit,
      offset,
    });

    const scope = assignedOnlyUserId ? "assigned" : "all";

    await recordAudit(c, db, {
      action: "enquiry.export",
      resourceType: "enquiry",
      resourceId: "batch",
      changes: { count: rows.length, page: query.page, status: query.status, scope },
    });

    return ok(
      c,
      rows.map(({ enquiry, outboxState, outboxError }) =>
        formatEnquirySummaryDto(enquiry, outboxState, outboxError),
      ),
      200,
      { page: query.page, limit: query.limit, scope },
      "no-store",
    );
  });

  router.get("/outbox/failed", requirePermission("enquiries:retry"), async (c) => {
    const db = createDb(c.env.DB);
    const jobs = await listFailedOutboxJobs(db);
    return ok(c, jobs, 200, undefined, "no-store");
  });

  router.post(
    "/outbox/:jobId/retry",
    requirePermission("enquiries:retry"),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const jobId = uuidSchema.parse(c.req.param("jobId"));
      const db = createDb(c.env.DB);
      const updated = await retryFailedOutboxJobService(
        c.env,
        c.get("staff")!,
        jobId,
        c.get("requestId") || "admin",
      );

      await recordAudit(c, db, {
        action: "email_outbox.retry",
        resourceType: "email_outbox",
        resourceId: jobId,
      });

      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.get("/:id", requirePermission("enquiries:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const staff = c.get("staff")!;
    const db = createDb(c.env.DB);
    const detail = await findEnquiryDetailById(db, id);
    if (!detail) throw new NotFoundError("Enquiry not found.");

    assertEnquiryAccess(staff, detail.enquiry);

    return ok(
      c,
      formatEnquiryDetailDto(detail.enquiry, detail.notes, detail.outbox),
      200,
      undefined,
      "no-store",
    );
  });

  router.get(
    "/:id/outbox-events",
    requirePermission("enquiries:read"),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const staff = c.get("staff")!;
      const db = createDb(c.env.DB);
      const detail = await findEnquiryDetailById(db, id);
      if (!detail) throw new NotFoundError("Enquiry not found.");

      assertEnquiryAccess(staff, detail.enquiry);
      const events = await listOutboxEventsByEnquiryId(db, id);
      return ok(c, events, 200, undefined, "no-store");
    },
  );

  router.patch(
    "/:id",
    requirePermission("enquiries:write"),
    bodyLimitMiddleware(16 * 1024),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = adminUpdateEnquirySchema.parse(await c.req.json());
      const staff = c.get("staff")!;
      const updated = await updateEnquiryAdminService(c.env, staff, id, input);

      await recordAudit(c, createDb(c.env.DB), {
        action: "enquiry.update",
        resourceType: "enquiry",
        resourceId: id,
        changes: {
          status: updated.status,
          assignedTo: updated.assignedTo,
        },
      });

      return ok(c, updated, 200, undefined, "no-store");
    },
  );

  router.post(
    "/:id/notes",
    requirePermission("enquiries:write"),
    bodyLimitMiddleware(16 * 1024),
    rateLimitMiddleware({
      bucket: "admin-write",
      bindingName: "RL_ADMIN_WRITE",
      maxRequests: 60,
      windowSeconds: 60,
    }),
    async (c) => {
      const id = uuidSchema.parse(c.req.param("id"));
      const input = noteCreateSchema.parse(await c.req.json());
      const staff = c.get("staff")!;
      const created = await addEnquiryNoteService(c.env, staff, id, input.note);

      await recordAudit(c, createDb(c.env.DB), {
        action: "enquiry.note.create",
        resourceType: "enquiry_note",
        resourceId: created.id,
        changes: { enquiryId: id },
      });

      return ok(c, created, 201, undefined, "no-store");
    },
  );

  return router;
}
