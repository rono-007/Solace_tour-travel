import type { enquiries } from "../../database/schema";
import { parseJsonSafe } from "../../utils/slug";

export function formatEnquirySummaryDto(
  enquiry: typeof enquiries.$inferSelect,
  outboxState: string | null,
  outboxError: string | null,
) {
  return {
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
  };
}

export function formatEnquiryDetailDto(
  enquiry: typeof enquiries.$inferSelect,
  notes: Array<{
    id: string;
    note: string;
    authorEmail: string;
    authorName: string;
    createdAt: number;
  }>,
  outbox: {
    id: string;
    state: string;
    attemptCount: number;
    providerMessageId: string | null;
    lastErrorCode: string | null;
    updatedAt: number;
  } | null,
) {
  return {
    id: enquiry.id,
    service: enquiry.service,
    channel: enquiry.channel,
    contactName: enquiry.contactName,
    contactEmail: enquiry.contactEmail,
    packageSlug: enquiry.packageSlug,
    categorySlug: enquiry.categorySlug,
    destinationSlug: enquiry.destinationSlug,
    payload: parseJsonSafe(enquiry.payloadJson, {}),
    status: enquiry.status,
    assignedTo: enquiry.assignedTo,
    retentionExpiresAt: enquiry.retentionExpiresAt,
    version: enquiry.version,
    createdAt: enquiry.createdAt,
    updatedAt: enquiry.updatedAt,
    notes,
    outbox,
  };
}
