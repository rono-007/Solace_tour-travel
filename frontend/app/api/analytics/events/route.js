import { NextResponse } from "next/server";
import { backendFetch, hasBackendConnection } from "../../../../lib/api.server";

const ALLOWED_EVENTS = new Set([
  "page_view",
  "whatsapp_handoff",
  "offer_shown",
  "search_filter",
]);

export async function POST(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && origin !== "https://" + host && origin !== "http://" + host) {
    return NextResponse.json(
      { error: { message: "Invalid request origin." } },
      { status: 403 },
    );
  }

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return NextResponse.json({ data: { recorded: false } }, { status: 202 });
  }
  if (!raw || raw.length > 8192) {
    return NextResponse.json({ data: { recorded: false } }, { status: 202 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ data: { recorded: false } }, { status: 202 });
  }

  if (!body || !ALLOWED_EVENTS.has(body.eventType)) {
    return NextResponse.json({ data: { recorded: false } }, { status: 202 });
  }

  if (!(await hasBackendConnection())) {
    return NextResponse.json({ data: { recorded: false } }, { status: 202 });
  }

  try {
    await backendFetch("/analytics/events", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    /* Non-blocking analytics */
  }

  return NextResponse.json(
    { data: { recorded: true } },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
