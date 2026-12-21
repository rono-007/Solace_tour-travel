import { and, eq, isNull } from "drizzle-orm";
import { requireEmailConfig } from "../../config/env";
import { createDb, type AppDatabase } from "../../database/client";
import {
  emailOutbox,
  enquiries,
  enquiryNotes,
  siteSettings,
  users,
} from "../../database/schema";
import type { AppBindings, AuthStaff } from "../../types/env";
import { sha256Hex } from "../../utils/crypto";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../../utils/errors";
import { parseJsonSafe } from "../../utils/slug";
import {
  emailEnquiryInputSchema,
  enquiryInputSchema,
  type EnquiryInput,
} from "../../validators/enquiries";
import { assertEnquiryAccess } from "../auth/policy";
import { parseTravellerRules } from "../tours/mapper";
import { findPublishedPackageForEnquiry } from "../tours/repository";
import type { TravellerRules } from "../tours/types";

const WHATSAPP_REGEX = /^[1-9]\d{6,14}$/;
const RETENTION_SECONDS = 365 * 24 * 60 * 60;

export async function resolveWhatsappNumber(
  db: AppDatabase,
  bindings: AppBindings,
): Promise<string> {
  const fromSetting = await db
    .select({ valueJson: siteSettings.valueJson })
    .from(siteSettings)
    .where(eq(siteSettings.key, "whatsapp_number"))
    .limit(1);

  const settingVal = fromSetting[0]
    ? parseJsonSafe<string>(fromSetting[0].valueJson, "")
    : "";
  const candidate = (settingVal || bindings.WHATSAPP_NUMBER || "").trim();
  if (!WHATSAPP_REGEX.test(candidate)) {
    throw new ServiceUnavailableError(
      "WhatsApp is unavailable until the agency number is configured. Your details are still here.",
    );
  }
  return candidate;
}

export function computeCountedPartySize(
  adults: number,
  children: number,
  infants: number,
  rules: TravellerRules,
): number {
  return (
    adults +
    (rules.countChildrenTowardOccupancy ? children : 0) +
    (rules.countInfantsTowardOccupancy ? infants : 0)
  );
}

export function formatEnquiryLines(
  input: EnquiryInput,
  resolvedPlan?: { title: string; days: number } | null,
): string[] {
  const lines = ["Hello Solace!"];
  if (input.name) lines.push(`Name: ${input.name}`);

  if (input.service === "tour") {
    const subject = resolvedPlan
      ? `${resolvedPlan.title} (${resolvedPlan.days} days)`
      : input.destinationRequest || "a custom tour";
    lines.push(`I’d like to enquire about ${subject}.`);
    if (input.checkIn) lines.push(`Check-in: ${input.checkIn}`);
    if (input.checkOut) lines.push(`Check-out: ${input.checkOut}`);
    if (!input.checkIn && !input.checkOut && input.preferredDate) {
      lines.push(`Preferred departure: ${input.preferredDate}`);
    }
    lines.push(`Adults: ${input.travellers}`);
    if (input.children && input.children > 0) {
      lines.push(`Children: ${input.children}`);
    }
    if (input.infants && input.infants > 0) {
      lines.push(`Infants: ${input.infants}`);
    }
    if (input.hotelCategory) {
      lines.push(`Preferred hotel: ${input.hotelCategory}`);
    }
    if (typeof input.flightNeeded === "boolean") {
      const origin = input.flightOrigin ? ` (from ${input.flightOrigin})` : "";
      lines.push(
        `Flight needed: ${input.flightNeeded ? `Yes${origin}` : "No"}`,
      );
    }
  } else if (input.service === "flight") {
    lines.push(`Flight from ${input.origin} to ${input.destination}`);
    lines.push(`Departure: ${input.departureDate}`);
    lines.push(`Trip type: ${input.tripType}`);
    if (input.tripType === "round-trip" && input.returnDate) {
      lines.push(`Return: ${input.returnDate}`);
    }
    lines.push(`Passengers: ${input.passengers}`);
    if (input.cabin) lines.push(`Cabin: ${input.cabin}`);
  } else {
    lines.push(`Hotel in ${input.destination}`);
    lines.push(`Check-in: ${input.checkIn}`);
    lines.push(`Check-out: ${input.checkOut}`);
    lines.push(`Guests: ${input.guests}`);
    lines.push(`Rooms: ${input.rooms}`);
    if (input.preference) lines.push(`Preference: ${input.preference}`);
  }

  lines.push(`WhatsApp: ${input.contactWhatsapp}`);
  lines.push(`Email: ${input.contactEmail}`);
  if (input.notes) lines.push(`Notes: ${input.notes}`);
  lines.push("Could you share options and availability?");
  return lines;
}

async function resolveTourPackageIfReferenced(
  db: AppDatabase,
  input: EnquiryInput,
) {
  if (
    input.service !== "tour" ||
    !input.plan ||
    !input.type ||
    !input.destination
  ) {
    return null;
  }
  const pkg = await findPublishedPackageForEnquiry(
    db,
    input.type,
    input.destination,
    input.plan,
  );
  if (!pkg) {
    throw new NotFoundError("This itinerary is unavailable.");
  }

  const rules = parseTravellerRules(pkg.travellerRulesJson);
  const childrenCount = input.children ?? 0;
  const infantsCount = input.infants ?? 0;

  if (input.travellers < rules.adultsMin) {
    throw new ValidationError(
      `At least ${rules.adultsMin} adult(s) required for this itinerary.`,
      {
        travellers: [`At least ${rules.adultsMin} adult(s) required.`],
      },
    );
  }
  if (!rules.childrenAllowed && childrenCount > 0) {
    throw new ValidationError("Children are not permitted on this package.", {
      children: ["Children are not permitted on this itinerary."],
    });
  }
  if (!rules.infantsAllowed && infantsCount > 0) {
    throw new ValidationError("Infants are not permitted on this package.", {
      infants: ["Infants are not permitted on this itinerary."],
    });
  }

  const countedParty = computeCountedPartySize(
    input.travellers,
    childrenCount,
    infantsCount,
    rules,
  );

  // Per-enquiry minTravellers..maxTravellers check is independent of group minDepartureTravellers
  if (countedParty < pkg.minTravellers || countedParty > pkg.maxTravellers) {
    throw new ValidationError(
      `This package accepts ${pkg.minTravellers}–${pkg.maxTravellers} counted travellers per enquiry.`,
      {
        travellers: [
          `Counted party size (${countedParty}) must be between ${pkg.minTravellers} and ${pkg.maxTravellers}.`,
        ],
      },
    );
  }

  return pkg;
}

export async function createWhatsappDraftService(
  bindings: AppBindings,
  rawBody: unknown,
) {
  const input = enquiryInputSchema.parse(rawBody);
  const db = createDb(bindings.DB);

  const [pkg, businessNumber] = await Promise.all([
    resolveTourPackageIfReferenced(db, input),
    resolveWhatsappNumber(db, bindings),
  ]);

  const message = formatEnquiryLines(input, pkg).join("\n");
  const url = `https://wa.me/${businessNumber}?text=${encodeURIComponent(message)}`;

  return { businessNumber, message, url };
}

export async function submitEmailEnquiryService(
  bindings: AppBindings,
  rawBody: unknown,
  idempotencyKeyHeader: string | undefined,
  requestId = "public",
) {
  const key = idempotencyKeyHeader?.trim();
  if (!key || key.length < 16 || key.length > 128) {
    throw new BadRequestError("A valid Idempotency-Key header is required.");
  }

  const input = emailEnquiryInputSchema.parse(rawBody);
  const emailConfig = requireEmailConfig(bindings);
  if (!emailConfig) {
    throw new ServiceUnavailableError(
      "Email enquiries are not connected yet. Your details are still here. Please use WhatsApp when available.",
    );
  }

  const db = createDb(bindings.DB);
  const pkg = await resolveTourPackageIfReferenced(db, input);

  const { turnstileToken: _ignored, ...canonicalInput } = input;
  const canonicalJson = JSON.stringify(canonicalInput);
  const requestHash = await sha256Hex(canonicalJson);

  const existing = await db
    .select({
      id: enquiries.id,
      requestHash: enquiries.requestHash,
    })
    .from(enquiries)
    .where(eq(enquiries.idempotencyKey, key))
    .limit(1);

  if (existing[0]) {
    if (existing[0].requestHash !== requestHash) {
      throw new ConflictError(
        "Idempotency-Key was already used for a different enquiry payload.",
      );
    }
    return { enquiryId: existing[0].id, status: "queued" as const };
  }

  const enquiryId = crypto.randomUUID();
  const outboxId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const retentionExpiresAt = now + RETENTION_SECONDS;
  const contactEmail = input.contactEmail!.trim().toLowerCase();
  const contactName = input.name || "";

  const subject =
    input.service === "tour"
      ? `New Tour Enquiry: ${pkg ? pkg.title : input.destinationRequest || "Custom Tour"}`
      : input.service === "flight"
        ? `New Flight Enquiry: ${input.origin} → ${input.destination}`
        : `New Hotel Enquiry: ${input.destination}`;

  const bodyText = [
    ...formatEnquiryLines(input, pkg),
    "",
    `Contact Email: ${contactEmail}`,
    `Enquiry Reference: ${enquiryId}`,
  ].join("\n");

  const insertEnquiryStmt = bindings.DB.prepare(
    `INSERT INTO enquiries (
      id, service, channel, idempotency_key, request_hash, contact_name,
      contact_email, package_id, package_slug, category_slug, destination_slug,
      payload_json, status, retention_expires_at, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, 1, ?, ?)`,
  ).bind(
    enquiryId,
    input.service,
    "email",
    key,
    requestHash,
    contactName,
    contactEmail,
    pkg ? pkg.id : null,
    input.service === "tour" ? (input.plan ?? null) : null,
    input.service === "tour" ? (input.type ?? null) : null,
    input.service === "tour"
      ? (input.destination ?? null)
      : input.service === "hotel" || input.service === "flight"
        ? input.destination
        : null,
    canonicalJson,
    retentionExpiresAt,
    now,
    now,
  );

  const insertOutboxStmt = bindings.DB.prepare(
    `INSERT INTO email_outbox (
      id, enquiry_id, recipient, reply_to, subject, body_text, state,
      attempt_count, max_attempts, next_attempt_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, 5, ?, ?, ?)`,
  ).bind(
    outboxId,
    enquiryId,
    emailConfig.to.join(", "),
    contactEmail,
    subject,
    bodyText,
    now,
    now,
    now,
  );

  const insertOutboxEventStmt = bindings.DB.prepare(
    `INSERT INTO email_outbox_events (
      id, outbox_id, enquiry_id, event_type, attempt_number, request_id, created_at
    ) VALUES (?, ?, ?, 'queued', 0, ?, ?)`,
  ).bind(eventId, outboxId, enquiryId, requestId, now);

  try {
    await bindings.DB.batch([
      insertEnquiryStmt,
      insertOutboxStmt,
      insertOutboxEventStmt,
    ]);
  } catch (err) {
    const raceRow = await db
      .select({ id: enquiries.id, requestHash: enquiries.requestHash })
      .from(enquiries)
      .where(eq(enquiries.idempotencyKey, key))
      .limit(1);
    if (raceRow[0]) {
      if (raceRow[0].requestHash !== requestHash) {
        throw new ConflictError(
          "Idempotency-Key was already used for a different enquiry payload.",
        );
      }
      return { enquiryId: raceRow[0].id, status: "queued" as const };
    }
    throw err;
  }

  return { enquiryId, status: "queued" as const };
}

export async function updateEnquiryAdminService(
  bindings: AppBindings,
  staff: AuthStaff,
  id: string,
  input: { version: number; status?: string; assignedTo?: string | null },
) {
  const db = createDb(bindings.DB);
  const existingRows = await db
    .select()
    .from(enquiries)
    .where(and(eq(enquiries.id, id), isNull(enquiries.deletedAt)))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) throw new NotFoundError("Enquiry not found.");

  assertEnquiryAccess(staff, existing);

  if (
    input.assignedTo !== undefined &&
    input.assignedTo !== existing.assignedTo &&
    !staff.permissions.includes("enquiries:assign")
  ) {
    throw new ForbiddenError(
      "Reassigning enquiries requires enquiries:assign permission.",
    );
  }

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
  return updated[0];
}

export async function addEnquiryNoteService(
  bindings: AppBindings,
  staff: AuthStaff,
  enquiryId: string,
  noteText: string,
) {
  const db = createDb(bindings.DB);
  const rows = await db
    .select({ id: enquiries.id, assignedTo: enquiries.assignedTo })
    .from(enquiries)
    .where(and(eq(enquiries.id, enquiryId), isNull(enquiries.deletedAt)))
    .limit(1);
  if (!rows[0]) throw new NotFoundError("Enquiry not found.");

  assertEnquiryAccess(staff, rows[0]);

  const noteId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await db.insert(enquiryNotes).values({
    id: noteId,
    enquiryId,
    authorId: staff.id,
    note: noteText,
    createdAt: now,
    updatedAt: now,
  });

  return { id: noteId, enquiryId, note: noteText, createdAt: now };
}

export async function retryFailedOutboxJobService(
  bindings: AppBindings,
  staff: AuthStaff,
  jobId: string,
  requestId: string,
) {
  const db = createDb(bindings.DB);
  const existingRows = await db
    .select({
      id: emailOutbox.id,
      enquiryId: emailOutbox.enquiryId,
      state: emailOutbox.state,
    })
    .from(emailOutbox)
    .where(eq(emailOutbox.id, jobId))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) throw new NotFoundError("Outbox job not found.");

  if (existing.state !== "failed") {
    throw new ConflictError(
      `Only permanently failed outbox jobs may be manually retried (current state: ${existing.state}).`,
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const batchRes = await bindings.DB.batch([
    bindings.DB.prepare(
      `UPDATE email_outbox
       SET state = 'pending', attempt_count = 0, delivery_generation = delivery_generation + 1,
           next_attempt_at = ?, processing_started_at = NULL, lease_until = NULL, lease_token = NULL,
           last_error_code = NULL, updated_at = ?
       WHERE id = ? AND state = 'failed'
       RETURNING id, state`,
    ).bind(now, now, jobId),
    bindings.DB.prepare(
      `INSERT INTO email_outbox_events (
        id, outbox_id, enquiry_id, event_type, attempt_number, actor_id, request_id, created_at
      ) VALUES (?, ?, ?, 'manual_retry', 0, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      jobId,
      existing.enquiryId,
      staff.id,
      requestId,
      now,
    ),
  ]);

  const updated = batchRes[0]?.results?.[0] as
    | { id: string; state: string }
    | undefined;
  if (!updated) {
    throw new ConflictError("Outbox job state changed concurrently.");
  }
  return updated;
}
