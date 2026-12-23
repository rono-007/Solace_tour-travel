import { and, count, desc, gte, sql, eq, isNull, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../../database/client";
import {
  emailOutbox,
  emailOutboxEvents,
  enquiries,
  enquiryNotes,
  users,
} from "../../database/schema";

export async function enquiryOverview(db: AppDatabase, assignedTo?: string) {
  const scope = and(isNull(enquiries.deletedAt), assignedTo ? eq(enquiries.assignedTo, assignedTo) : undefined);
  // Use Indian calendar days even when the Worker runs in UTC.
  const offset = 19800;
  const today = Math.floor((Date.now() / 1000 + offset) / 86400);
  const start = today - 29;
  const day = sql<number>`cast((${enquiries.createdAt} + 19800) / 86400 as integer)`;
  const [statuses, daily] = await Promise.all([
    db.select({ status: enquiries.status, total: count() }).from(enquiries)
      .where(scope).groupBy(enquiries.status),
    db.select({ day, total: count() }).from(enquiries)
      .where(and(scope, gte(enquiries.createdAt, start * 86400 - offset))).groupBy(day),
  ]);
  const totals = new Map(daily.map(row => [row.day, row.total]));
  return {
    statuses,
    days: Array.from({ length: 30 }, (_, index) => ({
      date: new Date((start + index) * 86400000).toISOString().slice(0, 10),
      total: totals.get(start + index) ?? 0,
    })),
  };
}

export async function listEnquiriesScoped(
  db: AppDatabase,
  filters: {
    status?: string;
    service?: string;
    assignedOnlyUserId?: string;
    limit: number;
    offset: number;
  },
) {
  const conditions: SQL[] = [isNull(enquiries.deletedAt)];
  if (filters.status) conditions.push(eq(enquiries.status, filters.status));
  if (filters.service) conditions.push(eq(enquiries.service, filters.service));
  if (filters.assignedOnlyUserId) {
    conditions.push(eq(enquiries.assignedTo, filters.assignedOnlyUserId));
  }

  return db
    .select({
      enquiry: enquiries,
      outboxState: emailOutbox.state,
      outboxError: emailOutbox.lastErrorCode,
    })
    .from(enquiries)
    .leftJoin(emailOutbox, eq(emailOutbox.enquiryId, enquiries.id))
    .where(and(...conditions))
    .orderBy(desc(enquiries.createdAt))
    .limit(filters.limit)
    .offset(filters.offset);
}

export async function findEnquiryDetailById(db: AppDatabase, id: string) {
  const rows = await db
    .select()
    .from(enquiries)
    .where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt)))
    .limit(1);
  const enquiry = rows[0];
  if (!enquiry) return null;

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

  return { enquiry, notes, outbox: outbox[0] ?? null };
}

export async function listFailedOutboxJobs(db: AppDatabase) {
  return db
    .select({
      id: emailOutbox.id,
      enquiryId: emailOutbox.enquiryId,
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
}

export async function listOutboxEventsByEnquiryId(
  db: AppDatabase,
  enquiryId: string,
) {
  return db
    .select({
      id: emailOutboxEvents.id,
      eventType: emailOutboxEvents.eventType,
      attemptNumber: emailOutboxEvents.attemptNumber,
      errorCode: emailOutboxEvents.errorCode,
      providerMessageId: emailOutboxEvents.providerMessageId,
      actorId: emailOutboxEvents.actorId,
      requestId: emailOutboxEvents.requestId,
      createdAt: emailOutboxEvents.createdAt,
    })
    .from(emailOutboxEvents)
    .where(eq(emailOutboxEvents.enquiryId, enquiryId))
    .orderBy(desc(emailOutboxEvents.createdAt));
}
