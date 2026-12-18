import { eq } from "drizzle-orm";
import { createDb, type AppDatabase } from "../../database/client";
import { emailOutbox, enquiries, siteSettings } from "../../database/schema";
import { requireEmailConfig } from "../../config/env";
import type { AppBindings } from "../../types/env";
import { sha256Hex } from "../../utils/crypto";
import {
  BadRequestError,
  ConflictError,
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
import { findPublishedPackageForEnquiry } from "../tours/repository";

const WHATSAPP_REGEX = /^[1-9]\d{6,14}$/;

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

export function formatEnquiryLines(
  input: EnquiryInput,
  resolvedPlan?: { title: string; days: number } | null,
): string[] {
  const lines = ["Hello Solace!"];

  if (input.service === "tour") {
    if (input.name) lines.push(`Name: ${input.name}`);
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
      lines.push(`Flight needed: ${input.flightNeeded ? `Yes${origin}` : "No"}`);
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

  if (input.notes) lines.push(`Notes: ${input.notes}`);
  lines.push("Could you share options and availability?");
  return lines;
}

async function resolveTourPackageIfReferenced(
  db: AppDatabase,
  input: EnquiryInput,
) {
  if (input.service !== "tour" || !input.plan || !input.type || !input.destination) {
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

  const totalParty =
    input.travellers + (input.children ?? 0) + (input.infants ?? 0);
  if (totalParty < pkg.minTravellers || totalParty > pkg.maxTravellers) {
    throw new ValidationError(
      `This package accepts ${pkg.minTravellers}–${pkg.maxTravellers} total travellers.`,
      {
        travellers: [
          `Total party size must be between ${pkg.minTravellers} and ${pkg.maxTravellers}.`,
        ],
      },
    );
  }
  const rules = parseJsonSafe<{
    adultsMin?: number;
    childrenAllowed?: boolean;
    infantsAllowed?: boolean;
  }>(pkg.travellerRulesJson, {});
  if (rules.adultsMin && input.travellers < rules.adultsMin) {
    throw new ValidationError(
      `At least ${rules.adultsMin} adult(s) required for this itinerary.`,
    );
  }
  if (rules.childrenAllowed === false && (input.children ?? 0) > 0) {
    throw new ValidationError("Children are not permitted on this package.");
  }
  if (rules.infantsAllowed === false && (input.infants ?? 0) > 0) {
    throw new ValidationError("Infants are not permitted on this package.");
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

  // No database persistence of personal enquiry data for WhatsApp drafts
  return { businessNumber, message, url };
}

export async function submitEmailEnquiryService(
  bindings: AppBindings,
  rawBody: unknown,
  idempotencyKeyHeader: string | undefined,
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

  // Strip turnstileToken before computing request hash so retries match cleanly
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
  const now = Math.floor(Date.now() / 1000);
  const contactEmail = input.contactEmail!.trim().toLowerCase();
  const contactName =
    input.service === "tour" && input.name ? input.name : "";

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
      payload_json, status, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 1, ?, ?)`,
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

  try {
    await bindings.DB.batch([insertEnquiryStmt, insertOutboxStmt]);
  } catch (err) {
    // Handle race condition where duplicate Idempotency-Key arrived concurrently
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
