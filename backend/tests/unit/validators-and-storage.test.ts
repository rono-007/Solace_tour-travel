import { describe, expect, it } from "vitest";
import {
  buildMediaObjectKey,
  MediaValidationError,
  validateImageUpload,
} from "../../src/services/storage/validation";
import { tourPackageWriteSchema } from "../../src/validators/catalogue";
import {
  emailEnquiryInputSchema,
  enquiryInputSchema,
} from "../../src/validators/enquiries";
import { makeSyntheticPng } from "../helpers/d1-sqlite";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";

function makeMinimalWebpVp8l(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(72);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  buf.set([0x56, 0x50, 0x38, 0x4c], 12); // VP8L
  buf[20] = 0x2f; // VP8L signature byte
  const w = width - 1;
  const h = height - 1;
  buf[21] = w & 0xff;
  buf[22] = ((w >> 8) & 0x3f) | ((h & 0x03) << 6);
  buf[23] = (h >> 2) & 0xff;
  buf[24] = (h >> 10) & 0x0f;
  return buf;
}

describe("tourPackageWriteSchema", () => {
  const validPayload = {
    slug: "ladakh-ridge-6-days",
    title: "Ladakh Ridge Escape",
    destinationId: VALID_UUID_1,
    classification: "domestic" as const,
    format: "private" as const,
    categoryIds: [VALID_UUID_2],
    summary: "High passes and monastery valleys.",
    description: "Explore Leh, Nubra Valley, and Pangong at an unhurried pace.",
    days: 3,
    nights: 2,
    minTravellers: 2,
    maxTravellers: 12,
    minDepartureTravellers: 2,
    itinerary: [
      { day: 1, title: "Arrive in Leh", description: "Rest and acclimatize." },
      { day: 2, title: "Monastery trail", description: "Visit Thiksey and Hemis." },
      { day: 3, title: "Departure", description: "Morning transfer to airport." },
    ],
    inclusions: ["Private SUV", "Boutique stays"],
    exclusions: ["Flights"],
    themeKey: "alpine" as const,
    status: "published" as const,
  };

  it("accepts a valid package with consecutive itinerary days", () => {
    const parsed = tourPackageWriteSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
  });

  it("rejects non-consecutive itinerary days and nights exceeding days", () => {
    const bad = tourPackageWriteSchema.safeParse({
      ...validPayload,
      nights: 4,
      itinerary: [
        { day: 1, title: "Day 1", description: "Arrive" },
        { day: 3, title: "Day 3", description: "Skipped day 2" },
      ],
    });
    expect(bad.success).toBe(false);
  });

  it("rejects invalid traveller bounds", () => {
    const bad = tourPackageWriteSchema.safeParse({
      ...validPayload,
      minTravellers: 6,
      maxTravellers: 4,
      minDepartureTravellers: 5,
    });
    expect(bad.success).toBe(false);
  });

  it("requires full matching itinerary when publishing", () => {
    const incompletePublish = tourPackageWriteSchema.safeParse({
      ...validPayload,
      days: 4,
      nights: 3,
    });
    expect(incompletePublish.success).toBe(false);
  });
});

describe("enquiryInputSchema & emailEnquiryInputSchema", () => {
  it("validates custom tour enquiries with dates and flight ticker flags", () => {
    const res = enquiryInputSchema.safeParse({
      service: "tour",
      name: "Aditi Verma",
      destinationRequest: "Bhutan Valley",
      checkIn: "2027-03-10",
      checkOut: "2027-03-16",
      travellers: 2,
      children: 1,
      infants: 0,
      hotelCategory: "4 Star",
      flightNeeded: true,
      flightOrigin: "Delhi",
      contactWhatsapp: "+91 98765 43210",
      contactEmail: "aditi@example.com",
    });
    expect(res.success).toBe(true);
  });

  it("rejects enquiries missing mandatory contactWhatsapp or contactEmail", () => {
    const missingWhatsapp = enquiryInputSchema.safeParse({
      service: "tour",
      destinationRequest: "Bhutan Valley",
      travellers: 2,
      contactEmail: "aditi@example.com",
    });
    expect(missingWhatsapp.success).toBe(false);

    const missingEmail = enquiryInputSchema.safeParse({
      service: "tour",
      destinationRequest: "Bhutan Valley",
      travellers: 2,
      contactWhatsapp: "+91 98765 43210",
    });
    expect(missingEmail.success).toBe(false);
  });

  it("rejects check-out on or before check-in", () => {
    const res = enquiryInputSchema.safeParse({
      service: "tour",
      destinationRequest: "Goa",
      checkIn: "2027-03-10",
      checkOut: "2027-03-10",
      travellers: 2,
    });
    expect(res.success).toBe(false);
  });

  it("requires returnDate for round-trip flights", () => {
    const res = enquiryInputSchema.safeParse({
      service: "flight",
      origin: "BOM",
      destination: "LHR",
      tripType: "round-trip",
      departureDate: "2027-04-01",
      passengers: 1,
    });
    expect(res.success).toBe(false);
  });

  it("requires contactEmail for email enquiries", () => {
    const res = emailEnquiryInputSchema.safeParse({
      service: "hotel",
      destination: "Udaipur",
      checkIn: "2027-05-01",
      checkOut: "2027-05-04",
      guests: 2,
      rooms: 1,
      contactEmail: "not-an-email",
    });
    expect(res.success).toBe(false);
  });
});

describe("image validation and key generation", () => {
  it("validates genuine PNG magic bytes and extracts dimensions", () => {
    const png = makeSyntheticPng(24, 18);
    const validated = validateImageUpload(png, "image/png");
    expect(validated.mimeType).toBe("image/png");
    expect(validated.extension).toBe("png");
    expect(validated.width).toBe(24);
    expect(validated.height).toBe(18);
  });

  it("validates VP8L WebP bytes and dimensions", () => {
    const webp = makeMinimalWebpVp8l(640, 480);
    const validated = validateImageUpload(webp, "image/webp");
    expect(validated.mimeType).toBe("image/webp");
    expect(validated.width).toBe(640);
    expect(validated.height).toBe(480);
  });

  it("rejects mismatched declared Content-Type", () => {
    const png = makeSyntheticPng(10, 10);
    expect(() => validateImageUpload(png, "image/jpeg")).toThrow(
      MediaValidationError,
    );
  });

  it("blocks disguised SVG payloads", () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script>' +
        " ".repeat(40) +
        "</svg>",
    );
    expect(() => validateImageUpload(svg, "image/png")).toThrow(
      MediaValidationError,
    );
  });

  it("builds isolated versioned object keys with environment prefixes", () => {
    expect(buildMediaObjectKey("tours", "m-1", "webp", "cover", "v-1", "dev")).toBe(
      "dev/tours/m-1/v-1-cover.webp",
    );
    expect(
      buildMediaObjectKey("tours", "m-1", "webp", "gallery", "v-9", "prod"),
    ).toBe("prod/tours/m-1/gallery/v-9.webp");
    expect(
      buildMediaObjectKey("destinations", "m-2", "png", "cover", "v-2"),
    ).toBe("destinations/m-2/v-2-cover.png");
    expect(
      buildMediaObjectKey("promotions", "m-3", "avif", "banner", "v-3", "staging"),
    ).toBe("staging/promotions/m-3/v-3-banner.avif");
  });
});
