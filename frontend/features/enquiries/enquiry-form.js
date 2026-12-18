"use client";
import { useEffect, useRef, useState } from "react";
import { whatsappLink, validNumber } from "../../lib/whatsapp";

const EMAIL_ENQUIRY_ENABLED = false;

export default function EnquiryForm({
  service,
  context = {},
  title = "",
  initial = {},
  number = "",
}) {
  const [tripType, setTripType] = useState("round-trip");
  const [cabin, setCabin] = useState(initial.cabin || "Economy");
  const [hotelDestination, setHotelDestination] = useState(
    initial.destination || "",
  );
  const [hotelPreference, setHotelPreference] = useState(
    initial.preference || "",
  );
  const [flightNeeded, setFlightNeeded] = useState(false);

  useEffect(() => {
    if (initial.cabin) setCabin(initial.cabin);
  }, [initial.cabin]);

  useEffect(() => {
    if (initial.destination !== undefined)
      setHotelDestination(initial.destination);
  }, [initial.destination]);

  useEffect(() => {
    if (initial.preference !== undefined)
      setHotelPreference(initial.preference);
  }, [initial.preference]);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [emailMode, setEmailMode] = useState(false);
  const activeEmailMode = EMAIL_ENQUIRY_ENABLED && emailMode;
  const attempt = useRef(null);
  const preview = useRef(null);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const start = fields.departureDate || fields.checkIn;
    const end = fields.returnDate || fields.checkOut;
    if (
      start &&
      end &&
      (service === "hotel" || service === "tour" ? end <= start : end < start)
    ) {
      setStatus(
        service === "hotel" || service === "tour"
          ? "Check-out must be after check-in."
          : "Return date must be on or after departure.",
      );
      return;
    }
    const payload = { ...fields, service, ...context };
    if (service === "tour") {
      payload.flightNeeded = flightNeeded;
    }
    for (const key of [
      "travellers",
      "children",
      "infants",
      "passengers",
      "guests",
      "rooms",
    ]) {
      if (key in payload && payload[key] !== "") {
        payload[key] = Number(payload[key]);
      }
    }
    const serialized = JSON.stringify(payload);
    if (!attempt.current || attempt.current.body !== serialized)
      attempt.current = { body: serialized, key: crypto.randomUUID() };
    setBusy(true);
    setStatus("");
    setDraft(null);
    try {
      const response = await fetch(
        "/api/enquiries/" + (activeEmailMode ? "email" : "whatsapp"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": attempt.current.key,
          },
          body: serialized,
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error?.message ||
            "The enquiry service is unavailable. Your details are still here.",
        );
      if (activeEmailMode) {
        setStatus(
          "Enquiry received. Your email request is queued for the Solace team.",
        );
      } else {
        if (!validNumber(result.data.businessNumber))
          throw new Error(
            "WhatsApp is unavailable until the agency number is configured.",
          );
        setDraft(result.data);
        requestAnimationFrame(() => preview.current?.focus());
      }
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  const plainLink = whatsappLink(number);
  return (
    <section className="enquiry-panel" aria-label="Enquiry form">
      <h2>
        Plan your{" "}
        {service === "tour" ? "trip" : service === "flight" ? "flight" : "stay"}
      </h2>
      {title && <p>{title}</p>}
      <p>
        Share your preferences. Solace will confirm pricing and availability.
      </p>
      <form className="enquiry-form" onSubmit={submit}>
        {service === "tour" && (
          <>
            <label>
              Your name
              <input
                name="name"
                required
                maxLength={120}
                autoComplete="name"
                placeholder="Your full name"
              />
            </label>
            {!context.plan && (
              <label>
                Destination
                <input name="destinationRequest" required maxLength={120} />
              </label>
            )}
            <div className="enquiry-row">
              <label>
                Check-in
                <input
                  name="checkIn"
                  type="date"
                  defaultValue={initial.date || ""}
                />
              </label>
              <label>
                Check-out
                <input
                  name="checkOut"
                  type="date"
                  defaultValue={initial.to || ""}
                />
              </label>
            </div>
            <div className="enquiry-row-3">
              <label>
                Adults
                <input
                  name="travellers"
                  type="number"
                  min="1"
                  max="50"
                  required
                  defaultValue={Math.min(
                    50,
                    Math.max(1, Number(initial.travellers) || 2),
                  )}
                />
              </label>
              <label>
                Children <small>(if any)</small>
                <input
                  name="children"
                  type="number"
                  min="0"
                  max="50"
                  defaultValue={Math.min(
                    50,
                    Math.max(0, Number(initial.children) || 0),
                  )}
                />
              </label>
              <label>
                Infants <small>(if any)</small>
                <input
                  name="infants"
                  type="number"
                  min="0"
                  max="20"
                  defaultValue={Math.min(
                    20,
                    Math.max(0, Number(initial.infants) || 0),
                  )}
                />
              </label>
            </div>
            <label>
              Preferred hotel
              <select name="hotelCategory" defaultValue="">
                <option value="">No preference</option>
                <option value="3 Star">3 Star</option>
                <option value="4 Star">4 Star</option>
                <option value="5 Star">5 Star</option>
              </select>
            </label>
            <div className="enquiry-ticker">
              <label className="enquiry-check">
                <input
                  type="checkbox"
                  name="flightNeeded"
                  checked={flightNeeded}
                  onChange={(event) => setFlightNeeded(event.target.checked)}
                />
                <span>
                  Flight tickets needed
                  <small>Include round-trip or one-way flights</small>
                </span>
              </label>
              {flightNeeded && (
                <label className="enquiry-sub">
                  Departure city or airport <small>(optional)</small>
                  <input
                    name="flightOrigin"
                    maxLength={120}
                    placeholder="e.g. Mumbai, Delhi, London"
                  />
                </label>
              )}
            </div>
          </>
        )}
        {service === "flight" && (
          <>
            <div className="enquiry-row">
              <label>
                From
                <input
                  name="origin"
                  required
                  maxLength={120}
                  placeholder="City or airport"
                />
              </label>
              <label>
                To
                <input
                  name="destination"
                  required
                  maxLength={120}
                  placeholder="City or airport"
                />
              </label>
            </div>
            <label>
              Trip type
              <select
                name="tripType"
                value={tripType}
                onChange={(event) => setTripType(event.target.value)}
              >
                <option value="round-trip">Round trip</option>
                <option value="one-way">One way</option>
              </select>
            </label>
            <div className={tripType === "round-trip" ? "enquiry-row" : undefined}>
              <label>
                Departure
                <input name="departureDate" type="date" required />
              </label>
              {tripType === "round-trip" && (
                <label>
                  Return
                  <input name="returnDate" type="date" required />
                </label>
              )}
            </div>
            <div className="enquiry-row">
              <label>
                Passengers
                <input
                  name="passengers"
                  type="number"
                  min="1"
                  max="50"
                  required
                  defaultValue="1"
                />
              </label>
              <label>
                Cabin preference
                <select
                  name="cabin"
                  value={cabin}
                  onChange={(event) => setCabin(event.target.value)}
                >
                  <option>Economy</option>
                  <option>Premium economy</option>
                  <option>Business</option>
                  <option>First</option>
                </select>
              </label>
            </div>
          </>
        )}
        {service === "hotel" && (
          <>
            <label>
              Destination
              <input
                name="destination"
                required
                maxLength={120}
                value={hotelDestination}
                onChange={(event) => setHotelDestination(event.target.value)}
                placeholder="City, island or region"
              />
            </label>
            <div className="enquiry-row">
              <label>
                Check-in
                <input name="checkIn" type="date" required />
              </label>
              <label>
                Check-out
                <input name="checkOut" type="date" required />
              </label>
            </div>
            <div className="enquiry-row">
              <label>
                Guests
                <input
                  name="guests"
                  type="number"
                  min="1"
                  max="50"
                  required
                  defaultValue="2"
                />
              </label>
              <label>
                Rooms
                <input
                  name="rooms"
                  type="number"
                  min="1"
                  max="50"
                  required
                  defaultValue="1"
                />
              </label>
            </div>
            <label>
              Property or area preference
              <input
                name="preference"
                maxLength={160}
                value={hotelPreference}
                onChange={(event) => setHotelPreference(event.target.value)}
                placeholder="Quiet boutique stay, lagoon villa..."
              />
            </label>
          </>
        )}
        <label>
          Additional notes <small>(optional)</small>
          <textarea
            name="notes"
            maxLength={1000}
            rows={3}
            placeholder="Special requests, meal preferences, or pace..."
          />
        </label>
        {activeEmailMode && (
          <label>
            Contact email
            <input
              name="contactEmail"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
            />
          </label>
        )}
        <button className="btn" disabled={busy} type="submit">
          {busy
            ? "Preparing enquiry…"
            : activeEmailMode
              ? "Send by email"
              : "Continue on WhatsApp"}
        </button>
        {EMAIL_ENQUIRY_ENABLED && (
          <button
            className="text-action"
            type="button"
            disabled={busy}
            onClick={() => {
              setEmailMode(!emailMode);
              setStatus("");
              setDraft(null);
            }}
          >
            {activeEmailMode ? "Use WhatsApp instead" : "Use email instead"}
          </button>
        )}
      </form>
      <p role="status">{status}</p>
      {status && !draft && plainLink && (
        <a className="text-action" href={plainLink}>
          Open WhatsApp
        </a>
      )}
      {draft && (
        <div ref={preview} tabIndex={-1} className="draft">
          <label>
            Your enquiry
            <textarea
              value={draft.message}
              rows={8}
              maxLength={4000}
              onChange={(event) =>
                setDraft({ ...draft, message: event.target.value })
              }
            />
          </label>
          <a
            className="btn"
            href={whatsappLink(draft.businessNumber, draft.message)}
          >
            Continue on WhatsApp ↗
          </a>
          <p>Review your message and press Send in WhatsApp.</p>
        </div>
      )}
    </section>
  );
}
