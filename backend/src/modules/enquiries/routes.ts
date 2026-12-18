import { Hono } from "hono";
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../../database/client";
import {
  emailOutbox,
  enquiries,
  enquiryNotes,
  users,
} from "../../database/schema";
import { authenticateStaff, requirePermission } from "../../middleware/auth";
import { bodyLimitMiddleware } from "../../middleware/body-limit";
import { rateLimitMiddleware } from "../../middleware/rate-limit";
import { verifyTurnstileIfConfigured } from "../../middleware/turnstile";
import type { AppEnv } from "../../types/env";
import { ConflictError, NotFoundError } from "../../utils/errors";
import { paginationQuerySchema } from "../../utils/pagination";
import { ok } from "../../utils/response";
import { parseJsonSafe } from "../../utils/slug";
import { uuidSchema } from "../../validators/common";
import { recordAudit } from "../audit/service";
import {
  createWhatsappDraftService,
  submitEmailEnquiryService,
} from "./service";

const adminListQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(["new", "assigned", "quoted", "confirmed", "closed", "spam"])
    .optional(),
  service: z.enum(["tour", "flight", "hotel"]).optional(),
});

const adminUpdateEnquirySchema = z.object({
  version: z.number().int().min(1),
  status: z
    .enum(["new", "assigned", "quoted", "confirmed", "closed", "spam"])
    .optional(),
  assignedTo: uuidSchema.nullable().optional(),
});

const noteCreateSchema = z.object({
  note: z.string().trim().min(1).max(2000),
});

export function createPublicEnquiriesRoutes() {
  const router = new Hono<AppEnv>();

  router.use("*", bodyLimitMiddleware(32 * 1024));

  router.post(
    "/whatsapp",
    rateLimitMiddleware({
      bucket: "enquiry-whatsapp",
      maxRequests: 30,
      windowSeconds: 60,
    }),
    async (c) => {
      const body = (await c.req.json()) as Record<string, unknown>;
      const turnstileToken =
        (typeof body.turnstileToken === "string"
          ? body.turnstileToken
          : c.req.header("CF-Turnstile-Response")) || undefined;
      await verifyTurnstileIfConfigured(
        c.env,
        turnstileToken,
        c.req.header("CF-Connecting-IP"),
      );

      const draft = await createWhatsappDraftService(c.env, body);
      return ok(c, draft, 200, undefined, "no-store");
    },
  );

  router.post(
    "/email",
    rateLimitMiddleware({
      bucket: "enquiry-email",
      maxRequests: 10,
      windowSeconds: 60,
    }),
    async (c) => {
      const body = (await c.req.json()) as Record<string, unknown>;
      const turnstileToken =
        (typeof body.turnstileToken === "string"
          ? body.turnstileToken
          : c.req.header("CF-Turnstile-Response")) || undefined;
      await verifyTurnstileIfConfigured(
        c.env,
        turnstileToken,
        c.req.header("CF-Connecting-IP"),
      );

      const result = await submitEmailEnquiryService(
        c.env,
        body,
        c.req.header("Idempotency-Key"),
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
    const query = adminListQuerySchema.parse(c.req.query());
    const db = createDb(c.env.DB);
    const offset = (query.page - 1) * query.limit;

    const conditions: SQL[] = [isNull(enquiries.deletedAt)];
    if (query.status) conditions.push(eq(enquiries.status, query.status));
    if (query.service) conditions.push(eq(enquiries.service, query.service));

    const rows = await db
      .select({
        enquiry: enquiries,
        outboxState: emailOutbox.state,
        outboxError: emailOutbox.lastErrorCode,
      })
      .from(enquiries)
      .leftJoin(emailOutbox, eq(emailOutbox.enquiryId, enquiries.id))
      .where(and(...conditions))
      .orderBy(desc(enquiries.createdAt))
      .limit(query.limit)
      .offset(offset);

    const data = rows.map(({ enquiry, outboxState, outboxError }) => ({
      id: enquiry.id,
      service: enquiry.service,
      channel: enquiry.channel,
      contactName: enquiry.contactName,
      contactEmail: enquiry.contactEmail,
      packageSlug: enquiry.packageSlug,
      categorySlug: enquiry.categorySlug,
      destinationSlug: enquiry.destinationSlug,
      status: enquiry.status,
      assignedTo: enquiry.assignedTo,
      outboxState: outboxState ?? null,
      outboxError: outboxError ?? null,
      version: enquiry.version,
      createdAt: enquiry.createdAt,
      updatedAt: enquiry.updatedAt,
    }));

    return ok(
      c,
      data,
      200,
      { page: query.page, limit: query.limit },
      "no-store",
    );
  });

  router.get("/outbox/failed", requirePermission("enquiries:read"), async (c) => {
    const db = createDb(c.env.DB);
    const jobs = await db
      .select({
        id: emailOutbox.id,
        enquiryId: emailOutbox.enquiryId,
        recipient: emailOutbox.recipient,
        subject: emailOutbox.subject,
        state: emailOutbox.state,
        attemptCount: emailOutbox.attemptCount,
        lastErrorCode: emailOutbox.lastErrorCode,
        updatedAt: emailOutbox.updatedAt,
      })
      .from(emailOutbox)
      .where(eq(emailOutbox.state, "failed"))
      .orderBy(desc(emailOutbox.updatedAt))
      .limit(50);

    return ok(c, jobs, 200, undefined, "no-store");
  });

  router.post(
    "/outbox/:jobId/retry",
    requirePermission("enquiries:write"),
    async (c) => {
      const jobId = uuidSchema.parse(c.req.param("jobId"));
      const db = createDb(c.env.DB);
      const now = Math.floor(Date.now() / 1000);
      const updated = await db
        .update(emailOutbox)
        .set({
          state: "pending",
          attemptCount: 0,
          nextAttemptAt: now,
          leaseUntil: null,
          leaseToken: null,
          lastErrorCode: null,
          updatedAt: now,
        })
        .where(eq(emailOutbox.id, jobId))
        .returning({ id: emailOutbox.id, state: emailOutbox.state });

      if (!updated[0]) throw new NotFoundError("Outbox job not found.");

      await recordAudit(c, db, {
        action: "email_outbox.retry",
        resourceType: "email_outbox",
        resourceId: jobId,
      });

      return ok(c, updated[0], 200, undefined, "no-store");
    },
  );

  router.get("/:id", requirePermission("enquiries:read"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(enquiries)
      .where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt)))
      .limit(1);
    const enquiry = rows[0];
    if (!enquiry) throw new NotFoundError("Enquiry not found.");

    const [notes, outbox] = await Promise.all([
      db
        .select({
          id: enquiryNotes.id,
          note: enquiryNotes.note,
          authorEmail: users.email,
          authorName: users.name,
          createdAt: enquiryNotes.createdAt,
        })
        .from(enquiryNotes)
        .innerJoin(users, eq(enquiryNotes.authorId, users.id))
        .where(
          and(eq(enquiryNotes.enquiryId, id), isNull(enquiryNotes.deletedAt)),
        )
        .orderBy(desc(enquiryNotes.createdAt)),
      db
        .select({
          id: emailOutbox.id,
          state: emailOutbox.state,
          attemptCount: emailOutbox.attemptCount,
          providerMessageId: emailOutbox.providerMessageId,
          lastErrorCode: emailOutbox.lastErrorCode,
          updatedAt: emailOutbox.updatedAt,
        })
        .from(emailOutbox)
        .where(eq(emailOutbox.enquiryId, id))
        .limit(1),
    ]);

    return ok(
      c,
      {
        ...enquiry,
        payload: parseJsonSafe(enquiry.payloadJson, {}),
        notes,
        outbox: outbox[0] ?? null,
      },
      200,
      undefined,
      "no-store",
    );
  });

  router.patch("/:id", requirePermission("enquiries:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const input = adminUpdateEnquirySchema.parse(await c.req.json());
    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(enquiries)
      .where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new NotFoundError("Enquiry not found.");
    if (existing.version !== input.version) {
      throw new ConflictError("Enquiry was modified by another agent.");
    }

    if (input.assignedTo) {
      const assignee = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, input.assignedTo),
            eq(users.isActive, 1),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);
      if (!assignee[0]) {
        throw new NotFoundError("Assigned staff user not found or inactive.");
      }
    }

    const now = Math.floor(Date.now() / 1000);
    const updated = await db
      .update(enquiries)
      .set({
        status: input.status ?? existing.status,
        assignedTo:
          input.assignedTo === undefined
            ? existing.assignedTo
            : input.assignedTo,
        version: existing.version + 1,
        updatedAt: now,
      })
      .where(and(eq(enquiries.id, id), eq(enquiries.version, input.version)))
      .returning({
        id: enquiries.id,
        status: enquiries.status,
        assignedTo: enquiries.assignedTo,
        version: enquiries.version,
      });

    if (!updated[0]) throw new ConflictError("Concurrent enquiry update.");

    await recordAudit(c, db, {
      action: "enquiry.update",
      resourceType: "enquiry",
      resourceId: id,
      changes: {
        status: updated[0].status,
        assignedTo: updated[0].assignedTo,
      },
    });

    return ok(c, updated[0], 200, undefined, "no-store");
  });

  router.post("/:id/notes", requirePermission("enquiries:write"), async (c) => {
    const id = uuidSchema.parse(c.req.param("id"));
    const input = noteCreateSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const staff = c.get("staff")!;

    const exists = await db
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt)))
      .limit(1);
    if (!exists[0]) throw new NotFoundError("Enquiry not found.");

    const noteId = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    await db.insert(enquiryNotes).values({
      id: noteId,
      enquiryId: id,
      authorId: staff.id,
      note: input.note,
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit(c, db, {
      action: "enquiry.note.create",
      resourceType: "enquiry_note",
      resourceId: noteId,
      changes: { enquiryId: id },
    });

    return ok(
      c,
      { id: noteId, enquiryId: id, note: input.note, createdAt: now },
      201,
      undefined,
      "no-store",
    );
  });

  return router;
}
