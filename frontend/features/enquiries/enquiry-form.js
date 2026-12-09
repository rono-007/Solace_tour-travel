"use client";
import { useRef, useState } from "react";
import { whatsappLink, validNumber } from "../../lib/whatsapp";

export default function EnquiryForm({
  service,
  context = {},
  title = "",
  initial = {},
  number = "",
}) {
  const [tripType, setTripType] = useState("round-trip");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [emailMode, setEmailMode] = useState(false);
  const attempt = useRef(null);
  const preview = useRef(null);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const start = fields.departureDate || fields.checkIn;
    const end = fields.returnDate || fields.checkOut;
    if (start && end && (service === "hotel" ? end <= start : end < start)) {
      setStatus(
        service === "hotel"
          ? "Check-out must be after check-in."
          : "Return date must be on or after departure.",
      );
      return;
    }
    const payload = { ...fields, service, ...context };
    for (const key of ["travellers", "passengers", "guests", "rooms"]) {
      if (key in payload) payload[key] = Number(payload[key]);
    }
    const serialized = JSON.stringify(payload);
    if (!attempt.current || attempt.current.body !== serialized)
      attempt.current = { body: serialized, key: crypto.randomUUID() };
    setBusy(true);
    setStatus("");
    setDraft(null);
    try {
      const response = await fetch(
        "/api/enquiries/" + (emailMode ? "email" : "whatsapp"),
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
      if (emailMode) {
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
            {!context.plan && (
              <label>
                Destination
                <input name="destinationRequest" required maxLength={120} />
              </label>
            )}
            <label>
              Preferred departure
              <input
                name="preferredDate"
                type="date"
                defaultValue={initial.date || ""}
              />
            </label>
            <label>
              Travellers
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
          </>
        )}
        {service === "flight" && (
          <>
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
              <select name="cabin">
                <option>Economy</option>
                <option>Premium economy</option>
                <option>Business</option>
                <option>First</option>
              </select>
            </label>
          </>
        )}
        {service === "hotel" && (
          <>
            <label>
              Destination
              <input name="destination" required maxLength={120} />
            </label>
            <label>
              Check-in
              <input name="checkIn" type="date" required />
            </label>
            <label>
              Check-out
              <input name="checkOut" type="date" required />
            </label>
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
            <label>
              Property or area preference
              <input name="preference" maxLength={160} />
            </label>
          </>
        )}
        <label>
          Notes <small>(optional)</small>
          <textarea name="notes" maxLength={1000} rows={3} />
        </label>
        {emailMode && (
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
            : emailMode
              ? "Send by email"
              : "Continue on WhatsApp"}
        </button>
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
          {emailMode ? "Use WhatsApp instead" : "Use email instead"}
        </button>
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
