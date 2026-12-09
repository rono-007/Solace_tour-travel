import { NextResponse } from "next/server";
import { apiRequest } from "../../../../lib/api.server";
import {
  getPlan,
  isLocalCatalogue,
} from "../../../../features/tours/catalogue.server";
import { validNumber, whatsappLink } from "../../../../lib/whatsapp";

const response = (body, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request, { params }) {
  const { channel } = await params;
  if (!["whatsapp", "email"].includes(channel))
    return response({ error: { message: "Unknown enquiry channel." } }, 404);
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && origin !== "https://" + host && origin !== "http://" + host)
    return response({ error: { message: "Invalid request origin." } }, 403);
  const text = await request.text();
  if (text.length > 12000)
    return response(
      { error: { message: "Please shorten your enquiry." } },
      413,
    );
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return response({ error: { message: "Invalid enquiry." } }, 400);
  }
  if (!data || !["tour", "flight", "hotel"].includes(data.service))
    return response({ error: { message: "Choose a valid service." } }, 422);
  try {
    if (
      !isLocalCatalogue ||
      (process.env.API_BASE_URL &&
        (data.service !== "tour" || channel === "email"))
    ) {
      const result = await apiRequest("/enquiries/" + channel, {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": request.headers.get("Idempotency-Key") || "",
        },
        body: JSON.stringify(data),
      });
      return response({ data: result }, channel === "email" ? 202 : 200);
    }
    if (channel === "email")
      return response(
        {
          error: {
            message:
              "Email enquiries are not connected yet. Your details are still here. Please use WhatsApp when available.",
          },
        },
        503,
      );
    const number = process.env.WHATSAPP_NUMBER || "";
    if (!validNumber(number))
      return response(
        {
          error: {
            message:
              "WhatsApp is unavailable until the agency number is configured. Your details are still here.",
          },
        },
        503,
      );
    function short(value, label, required = true) {
      if (
        typeof value !== "string" ||
        value.length > 1000 ||
        (required && !value.trim())
      )
        throw new Error("Please check " + label + ".");
      return value.trim();
    }
    function count(value, label) {
      if (!Number.isInteger(value) || value < 1 || value > 50)
        throw new Error("Enter 1–50 for " + label + ".");
      return value;
    }
    function date(value, label) {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value
      )
        throw new Error("Please check " + label + ".");
      return value;
    }
    const lines = ["Hello Solace!"];
    if (data.service === "tour") {
      const plan = data.plan
        ? await getPlan(data.type, data.destination, data.plan)
        : null;
      lines.push(
        "I’d like to enquire about " +
          (plan
            ? plan.title + " (" + plan.days + " days)"
            : short(data.destinationRequest, "destination")) +
          ".",
      );
      if (data.preferredDate)
        lines.push(
          "Preferred departure: " + date(data.preferredDate, "departure date"),
        );
      lines.push("Travellers: " + count(data.travellers, "travellers"));
    } else if (data.service === "flight") {
      if (!["round-trip", "one-way"].includes(data.tripType))
        throw new Error("Choose a trip type.");
      lines.push(
        "Flight from " +
          short(data.origin, "origin") +
          " to " +
          short(data.destination, "destination"),
      );
      const departure = date(data.departureDate, "departure");
      lines.push("Departure: " + departure, "Trip type: " + data.tripType);
      if (data.tripType === "round-trip") {
        const returning = date(data.returnDate, "return");
        if (returning < departure)
          throw new Error("Return must be on or after departure.");
        lines.push("Return: " + returning);
      }
      lines.push("Passengers: " + count(data.passengers, "passengers"));
      if (data.cabin) lines.push("Cabin: " + short(data.cabin, "cabin"));
    } else {
      const checkIn = date(data.checkIn, "check-in");
      const checkOut = date(data.checkOut, "check-out");
      if (checkOut <= checkIn)
        throw new Error("Check-out must be after check-in.");
      lines.push(
        "Hotel in " + short(data.destination, "destination"),
        "Check-in: " + checkIn,
        "Check-out: " + checkOut,
        "Guests: " + count(data.guests, "guests"),
        "Rooms: " + count(data.rooms, "rooms"),
      );
      if (data.preference)
        lines.push("Preference: " + short(data.preference, "preference"));
    }
    if (data.notes) lines.push("Notes: " + short(data.notes, "notes"));
    lines.push("Could you share options and availability?");
    const message = lines.join("\n");
    return response({
      data: {
        businessNumber: number,
        message,
        url: whatsappLink(number, message),
      },
    });
  } catch (error) {
    if (error.digest?.startsWith("NEXT_HTTP_ERROR_FALLBACK;404"))
      return response(
        { error: { message: "This itinerary is unavailable." } },
        404,
      );
    return response(
      {
        error: {
          message: error.status
            ? "The enquiry service is temporarily unavailable. Please try again."
            : error.message,
        },
      },
      error.status || 422,
    );
  }
}
