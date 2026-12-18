"use client";

import Image from "next/image";
import Link from "next/link";
import Media from "../../components/media";
import Icon from "../../components/icon";
import SolaceEmblem from "../../components/solace-emblem";
import PhilosophyEmblem from "../../components/philosophy-emblem";
import BookingLink from "../../components/booking-link";
import SolaceCalendar from "../../components/solace-calendar";
import { trackAnalyticsEvent } from "../../lib/analytics.client";
import { useEffect, useRef, useState } from "react";

const journeyPhotos = {
  domestic: "place-1",
  international: "place-2",
  honeymoon: "place-3",
  group: "place-0",
  family: "coastal-walk",
};

function Scene({ photo, sizes }) {
  return <Image className="scene" src={`/assets/${photo}.webp`} fill sizes={sizes} alt="" />;
}

const planningSteps = [
  [
    "01",
    "Initial brief",
    "Share your dates & pace",
    "Tell us where you’d like to go, who’s travelling, and how unhurried or active you want each day to feel.",
  ],
  [
    "02",
    "Tailored draft",
    "Receive a tailored route",
    "Our planners shape a day-by-day itinerary with handpicked stays, transfers, and flight options.",
  ],
  [
    "03",
    "Dedicated care",
    "Travel with dedicated support",
    "Confirm only what fits. From pre-departure checks to on-trip assistance, we stay one message away.",
  ],
];

const philosophyPoints = [
  [
    "pacing",
    "Unhurried pacing",
    "Breathing room built into every day so you actually experience where you are.",
  ],
  [
    "quotes",
    "Transparent quotes",
    "Clear inclusions, exclusions, and timelines shared upfront before you confirm.",
  ],
  [
    "stays",
    "Handpicked stays",
    "Quiet retreats, mountain lodges, and boutique hotels vetted for comfort.",
  ],
  [
    "planner",
    "Direct planner access",
    "Speak with a real travel specialist on WhatsApp—never a ticket queue.",
  ],
];

const testimonials = [
  {
    quote:
      "Sikkim unfolded at the gentlest pace. Every monastery stop and mountain transfer felt effortless from day one.",
    author: "Ananya & Rohan M.",
    trip: "Sikkim · 5 Days",
  },
  {
    quote:
      "We wanted quiet mornings in Ubud without packed bus schedules. Solace understood our pace on the very first call.",
    author: "Meera K.",
    trip: "Bali · 5 Days",
  },
  {
    quote:
      "London to Milan over twelve days could have felt exhausting, yet every train and hotel transition was seamless.",
    author: "Vikram S.",
    trip: "Grand Europe · 12 Days",
  },
  {
    quote:
      "Having one planner handle our Maldives lagoon stay and connecting flights saved us weeks of back-and-forth.",
    author: "Nadia & Kabir T.",
    trip: "Maldives · 4 Days",
  },
  {
    quote:
      "Transparent options, no pushy upsells, and thoughtful local recommendations we would never have found alone.",
    author: "Siddharth P.",
    trip: "Europe Highlights · 7 Days",
  },
];

const faqs = [
  [
    "Can I customize an existing itinerary?",
    "Yes. Every itinerary on Solace is a starting point—we adjust trip duration, hotel category, pace, and excursions around your dates.",
  ],
  [
    "Are flights and visas included in tour packages?",
    "Tour outlines cover suggested daily routes and stay preferences. Flights, travel insurance, and visa assistance can be quoted together when you enquire.",
  ],
  [
    "How do quotes and availability confirmation work?",
    "Once you submit an enquiry on WhatsApp, a planner checks live room and route availability and shares a transparent breakdown before any booking.",
  ],
  [
    "How far in advance should I plan my trip?",
    "For international routes and peak seasons, 6–10 weeks ahead gives the best stay selection, though we also accommodate shorter-notice domestic escapes.",
  ],
  [
    "Can Solace arrange hotels or flights separately?",
    "Yes. You can use our dedicated Flights and Hotels enquiry pages anytime if you only need airfare options or a handpicked stay.",
  ],
];

export default function TravelSite({ agencyNumber, places, types }) {
  const [stepperOpen, setStepperOpen] = useState(false);
  const [destOpen, setDestOpen] = useState(false);
  const [activeCal, setActiveCal] = useState(null);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [infants, setInfants] = useState(0);
  const [destination, setDestination] = useState("");
  const [filter, setFilter] = useState(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [activeStep, setActiveStep] = useState(0);

  const main = useRef(null);
  const destBox = useRef(null);
  const destButton = useRef(null);
  const fromBox = useRef(null);
  const fromButton = useRef(null);
  const toBox = useRef(null);
  const toButton = useRef(null);
  const party = useRef(null);
  const partyButton = useRef(null);
  const packages = useRef(null);

  const matches = places.filter(({ name }) => !filter || name === filter);
  const partyParts = [
    adults === 1 ? "1 adult" : `${adults} adults`,
    ...(children > 0
      ? [children === 1 ? "1 child" : `${children} children`]
      : []),
    ...(infants > 0 ? [infants === 1 ? "1 infant" : `${infants} infants`] : []),
  ];
  const partyText = partyParts.join(", ");

  function formatShortDate(value) {
    if (!value) return "";
    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  useEffect(() => {
    function handleOutsideClick(event) {
      if (!party.current.contains(event.target)) setStepperOpen(false);
      if (!destBox.current.contains(event.target)) setDestOpen(false);
      if (
        !fromBox.current.contains(event.target) &&
        !toBox.current.contains(event.target)
      ) {
        setActiveCal(null);
      }
    }

    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          target.classList.add("revealed");
          observer.unobserve(target);
        }
      },
      { threshold: 0.12 },
    );

    for (const element of main.current.querySelectorAll(
      "[data-reveal]:not(.revealed)",
    )) {
      // Leave content already on screen visible when the page hydrates or filters change.
      if (element.getBoundingClientRect().top >= window.innerHeight)
        observer.observe(element);
    }

    return () => observer.disconnect();
  }, [filter]);

  function showPackages(value) {
    setFilter(value);
    packages.current.focus({ preventScroll: true });
    packages.current.scrollIntoView();
  }

  function selectJourney(category) {
    setDestination("");
    showPackages(category);
  }

  useEffect(() => {
    function handleEscape(event) {
      if (event.key !== "Escape") return;
      if (stepperOpen) {
        setStepperOpen(false);
        partyButton.current.focus();
      } else if (destOpen) {
        setDestOpen(false);
        destButton.current.focus();
      } else if (activeCal === "from") {
        setActiveCal(null);
        fromButton.current.focus();
      } else if (activeCal === "to") {
        setActiveCal(null);
        toButton.current.focus();
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [stepperOpen, destOpen, activeCal]);

  return (
    <>
      <main id="home" ref={main}>
        <section className="hero">
          <div className="heroText">
            <p className="eyebrow">
              <em /> Welcome to Solace Tours and Travels
            </p>
            <h1>Find Your Peace</h1>
            <p className="intro">
              Tell us where you’d like to go. We’ll plan the days
              <br className="desktop" /> around what you love.
            </p>
            <BookingLink number={agencyNumber} />
          </div>
          <div className="note">
            Travel more.
            <br />
            <span>Worry less.</span>
            <svg viewBox="0 0 108 15" aria-hidden="true">
              <path d="M2 12Q36 2 62 7T106 3" />
            </svg>
          </div>
        </section>

        <form
          className="finder"
          onSubmit={(event) => {
            event.preventDefault();
            setStepperOpen(false);
            setDestOpen(false);
            setActiveCal(null);
            trackAnalyticsEvent({
              eventType: "search_filter",
              path: "/",
              destinationSlug:
                places.find((p) => p.name === destination)?.slug || undefined,
              metadata: {
                adults,
                children,
                infants,
                hasDates: Boolean(fromDate || toDate),
              },
            });
            showPackages(destination);
          }}
        >
          <div className="field dest-field" ref={destBox}>
            <Icon name="map-pin" />
            <button
              type="button"
              id="dest-trigger"
              ref={destButton}
              aria-controls="dest-menu"
              aria-expanded={destOpen}
              aria-haspopup="listbox"
              onClick={() => {
                setDestOpen((prev) => !prev);
                setStepperOpen(false);
                setActiveCal(null);
              }}
            >
              <span>
                Destination<strong>{destination || "Where to?"}</strong>
              </span>
              <Icon name="chevron-down" />
            </button>
            <div
              id="dest-menu"
              role="listbox"
              aria-label="Destination"
              hidden={!destOpen}
            >
              <button
                type="button"
                role="option"
                aria-selected={destination === ""}
                className={destination === "" ? "dest-option active" : "dest-option"}
                onClick={() => {
                  setDestination("");
                  setDestOpen(false);
                }}
              >
                <span className="dest-thumb dest-thumb-all">
                  <Icon name="compass" />
                </span>
                <span className="dest-info">
                  <strong>All destinations</strong>
                  <small>Browse every curated route</small>
                </span>
              </button>
              {places.map(({ name, summary, coverImage }) => {
                const selected = destination === name;
                return (
                  <button
                    key={name}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={selected ? "dest-option active" : "dest-option"}
                    onClick={() => {
                      setDestination(name);
                      setDestOpen(false);
                    }}
                  >
                    <span className="dest-thumb">
                      <Media image={coverImage} sizes="42px" />
                    </span>
                    <span className="dest-info">
                      <strong>{name}</strong>
                <small>{summary}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="field" ref={fromBox}>
            <Icon name="calendar-days" />
            <button
              type="button"
              className="date-trigger"
              ref={fromButton}
              aria-expanded={activeCal === "from"}
              aria-controls="cal-from"
              onClick={() => {
                setActiveCal((prev) => (prev === "from" ? null : "from"));
                setDestOpen(false);
                setStepperOpen(false);
              }}
            >
              <span>
                From
                <strong className="date-text">
                  {fromDate ? formatShortDate(fromDate) : "Select date"}
                </strong>
              </span>
              <Icon name="chevron-down" />
            </button>
            {activeCal === "from" && (
              <SolaceCalendar
                id="cal-from"
                value={fromDate}
                rangeStart={fromDate}
                rangeEnd={toDate}
                onSelect={(iso) => {
                  setFromDate(iso);
                  if (toDate && toDate <= iso) setToDate("");
                  setActiveCal(null);
                }}
                onClear={() => {
                  setFromDate("");
                  setActiveCal(null);
                }}
              />
            )}
          </div>
          <div className="field" ref={toBox}>
            <Icon name="calendar-days" />
            <button
              type="button"
              className="date-trigger"
              ref={toButton}
              aria-expanded={activeCal === "to"}
              aria-controls="cal-to"
              onClick={() => {
                setActiveCal((prev) => (prev === "to" ? null : "to"));
                setDestOpen(false);
                setStepperOpen(false);
              }}
            >
              <span>
                To
                <strong className="date-text">
                  {toDate ? formatShortDate(toDate) : "Select date"}
                </strong>
              </span>
              <Icon name="chevron-down" />
            </button>
            {activeCal === "to" && (
              <SolaceCalendar
                id="cal-to"
                value={toDate}
                minDate={fromDate}
                rangeStart={fromDate}
                rangeEnd={toDate}
                onSelect={(iso) => {
                  setToDate(iso);
                  setActiveCal(null);
                }}
                onClear={() => {
                  setToDate("");
                  setActiveCal(null);
                }}
              />
            )}
          </div>
          <div className="field party" ref={party}>
            <Icon name="users" />
            <button
              type="button"
              id="party"
              ref={partyButton}
              aria-controls="stepper"
              aria-expanded={stepperOpen}
              onClick={() => {
                setStepperOpen((prev) => !prev);
                setDestOpen(false);
                setActiveCal(null);
              }}
            >
              <span>
                Travellers<strong>{partyText}</strong>
              </span>
              <Icon name="chevron-down" />
            </button>
            <div id="stepper" hidden={!stepperOpen}>
              <div className="stepper-row">
                <div className="stepper-label">
                  <span>Adults</span>
                  <small>Ages 12+</small>
                </div>
                <div className="stepper-controls">
                  <button
                    type="button"
                    aria-label="Remove one adult"
                    disabled={adults === 1}
                    onClick={() => setAdults((count) => Math.max(1, count - 1))}
                  >
                    −
                  </button>
                  <output>{adults}</output>
                  <button
                    type="button"
                    aria-label="Add one adult"
                    disabled={adults === 50}
                    onClick={() =>
                      setAdults((count) => Math.min(50, count + 1))
                    }
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="stepper-row">
                <div className="stepper-label">
                  <span>Children</span>
                  <small>Ages 2–11</small>
                </div>
                <div className="stepper-controls">
                  <button
                    type="button"
                    aria-label="Remove one child"
                    disabled={children === 0}
                    onClick={() =>
                      setChildren((count) => Math.max(0, count - 1))
                    }
                  >
                    −
                  </button>
                  <output>{children}</output>
                  <button
                    type="button"
                    aria-label="Add one child"
                    disabled={children === 50}
                    onClick={() =>
                      setChildren((count) => Math.min(50, count + 1))
                    }
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="stepper-row">
                <div className="stepper-label">
                  <span>Infants</span>
                  <small>Under 2</small>
                </div>
                <div className="stepper-controls">
                  <button
                    type="button"
                    aria-label="Remove one infant"
                    disabled={infants === 0}
                    onClick={() =>
                      setInfants((count) => Math.max(0, count - 1))
                    }
                  >
                    −
                  </button>
                  <output>{infants}</output>
                  <button
                    type="button"
                    aria-label="Add one infant"
                    disabled={infants === 20}
                    onClick={() =>
                      setInfants((count) => Math.min(20, count + 1))
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
          <button className="btn search" type="submit">
            <Icon name="search" />
            Search packages
          </button>
        </form>

        <section
          className="collection wrap"
          id="packages"
          tabIndex={-1}
          ref={packages}
        >
          <p className="eyebrow">
            <em />
            Popular destinations
          </p>
          <div className="heading" data-reveal>
            <h2>Explore Our Special Packages</h2>
            <button className="all" onClick={() => selectJourney("")}>
              View all packages <b><Icon name="arrow-up-right" /></b>
            </button>
          </div>
          <p role="status">
            {filter !== null &&
              `${filter ? `${filter} · ` : ""}${matches.length} ${matches.length === 1 ? "package" : "packages"}`}
          </p>
          <div className="cards">
            {matches.map(({ name, summary, coverImage, slug, type, durations, planCount }, index) => (
              <Link
                className="card"
                key={name}
                data-reveal
                style={{ "--reveal-delay": `${index * 45}ms` }}
                href={`/tours/${type}/${slug}?date=${fromDate}&to=${toDate}&travellers=${adults}&children=${children}&infants=${infants}`}
              >
                <span className="photo">
                  <Media
                    image={coverImage}
                    sizes="(max-width: 480px) 88vw, (max-width: 1050px) 44vw, 295px"
                  />
                </span>
                <strong>
                  {name}
                  <b aria-hidden="true"><Icon name="arrow-up-right" /></b>
                </strong>
                <span className="package-facts">{planCount} {planCount === 1 ? "itinerary" : "itineraries"}{durations.length > 0 && " · " + durations.join(" or ") + " days"}</span>
                <small>{summary}</small>
              </Link>
            ))}
          </div>
        </section>

        <section className="journeys">
          <div className="wrap">
            <div className="journeys-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <em />
                  Travel styles
                </p>
                <h2>Choose Your Perfect Journey</h2>
              </div>
              <p className="journeys-note">Thoughtful ways to travel well.</p>
            </div>
            <div className="journeyGrid">
              {types.map(
                ({ label: title, slug, caption }, index) => (
                  <Link
                    key={title}
                    className="journey-card"
                    data-reveal
                    style={{ "--reveal-delay": `${index * 45}ms` }}
                    href={`/tours/${slug}`}
                  >
                    <Scene
                      photo={journeyPhotos[slug] || "alpine-lake"}
                      sizes="(max-width: 1050px) 92vw, 600px"
                    />
                    <div className="journey-top">
                      <span className="journey-icon">
                        <SolaceEmblem variant={slug} />
                      </span>
                    </div>
                    <div className="journey-body">
                      <strong>{title}</strong>
                      <small>{caption}</small>
                    </div>
                    <span className="journey-cta">Explore collection <Icon name="arrow-up-right" /></span>
                  </Link>
                ),
              )}
            </div>
          </div>
        </section>

        <section className="spotlight-section wrap" aria-label="Flights and stays">
          <div className="section-head" data-reveal>
            <p className="eyebrow">
              <em />
              Tailored reservations
            </p>
            <h2>Looking for flights or a handpicked stay?</h2>
          </div>
          <div className="spotlight-grid">
            <Link
              href="/flights"
              className="spotlight-card spotlight-light"
              data-reveal
            >
              <Scene photo="flight" sizes="(max-width: 900px) 88vw, 605px" />
              <div className="spotlight-meta">
                <span className="spotlight-badge">
                  <SolaceEmblem variant="flights" tone="dark" />
                  <span>Flights</span>
                </span>
                <Icon name="arrow-up-right" />
              </div>
              <h3>Flexible Flight Routes</h3>
              <p>
                Round-trip, one-way, or multi-city fares timed cleanly to your
                itinerary—without juggling dozens of tabs.
              </p>
              <span className="spotlight-link">Plan a flight <Icon name="arrow-right" /></span>
            </Link>

            <Link
              href="/hotels"
              className="spotlight-card spotlight-dark"
              data-reveal
              style={{ "--reveal-delay": "70ms" }}
            >
              <Scene photo="stay" sizes="(max-width: 900px) 88vw, 605px" />
              <div className="spotlight-meta">
                <span className="spotlight-badge">
                  <SolaceEmblem variant="stays" tone="dark" />
                  <span>Stays</span>
                </span>
                <Icon name="arrow-up-right" />
              </div>
              <h3>Handpicked Stays</h3>
              <p>
                Boutique retreats, mountain lodges, and lagoon villas chosen for
                quiet comfort and thoughtful locations.
              </p>
              <span className="spotlight-link">Explore stays <Icon name="arrow-right" /></span>
            </Link>
          </div>
        </section>

        <section className="process-section" aria-label="How Solace plans">
          <div className="wrap">
            <div className="process-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <em />
                  How it works
                </p>
                <h2>From first thought to boarding pass</h2>
              </div>
              <p className="process-note">Three calm steps, zero noise.</p>
            </div>
            <ol className="process-rail">
              {planningSteps.map(([step, tag, title, copy], index) => {
                const isActive = activeStep === index;
                return (
                  <li
                    key={step}
                    className={
                      isActive ? "process-stop is-active" : "process-stop"
                    }
                    data-reveal
                    style={{ "--reveal-delay": `${index * 65}ms` }}
                  >
                    <button
                      type="button"
                      className="process-stop-btn"
                      onClick={() => setActiveStep(index)}
                      onMouseEnter={() => setActiveStep(index)}
                      aria-current={isActive ? "step" : undefined}
                    >
                      <span className="process-marker-row">
                        <span className="process-marker">
                          <span>{step}</span>
                        </span>
                      </span>
                      <span className="process-stop-meta">
                        <SolaceEmblem
                          variant={["brief", "route", "planner"][index]}
                          tone="dark"
                        />
                        <span>{tag}</span>
                      </span>
                      <h3>{title}</h3>
                      <p>{copy}</p>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="philosophy-section wrap" aria-label="Why Solace">
          <div className="philosophy-grid">
            <div className="philosophy-media" data-reveal>
              <div className="philosophy-photo">
                <Media
                  image={{
                    url: "/assets/coastal-walk.webp",
                    alt: "Travellers walking a coastal trail",
                  }}
                  sizes="(max-width: 900px) 92vw, 520px"
                />
                <p className="philosophy-note">Unhurried by design.</p>
              </div>
            </div>

            <div className="philosophy-content" data-reveal>
              <p className="eyebrow">
                <em />
                Why Solace
              </p>
              <h2>Travel without the noise</h2>
              <p className="philosophy-lead">
                We plan fewer, better days—leaving room for slow mornings, local
                discoveries, and calm logistics handled quietly behind the
                scenes.
              </p>
              <div className="philosophy-list">
                {philosophyPoints.map(([variant, title, desc]) => (
                  <div key={title} className="philosophy-item">
                    <PhilosophyEmblem variant={variant} />
                    <h3>{title}</h3>
                    <p>{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          className="testimonials-section"
          aria-label="Traveler testimonials"
        >
          <div className="wrap">
            <div className="section-head" data-reveal>
              <p className="eyebrow">
                <em />
                Traveler notes
              </p>
              <h2>Words from recent journeys</h2>
            </div>
          </div>

          <div className="marquee-viewport" tabIndex={0} aria-label="Scroll traveller stories" role="region">
            <div className="marquee-track">
              {[...testimonials, ...testimonials].map((item, index) => (
                <article
                  key={`${item.author}-${index}`}
                  className="testimonial-card"
                  aria-hidden={index >= testimonials.length}
                >
                  <blockquote>“{item.quote}”</blockquote>
                  <div className="testimonial-author">
                    <strong>{item.author}</strong>
                    <span>{item.trip}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          className="faq-section wrap"
          aria-label="Frequently asked questions"
        >
          <div className="faq-grid">
            <div className="faq-intro" data-reveal>
              <p className="eyebrow">
                <em />
                Common questions
              </p>
              <h2>Before you enquire</h2>
              <p>
                Everything you need to know about how Solace tailors routes,
                stays, and bookings.
              </p>
            </div>

            <div className="faq-list" data-reveal>
              {faqs.map(([question, answer]) => (
                <details key={question} className="faq-item">
                  <summary>
                    <span>{question}</span>
                    <b aria-hidden="true">+</b>
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-section wrap" aria-label="Custom trip enquiry">
          <div className="cta-banner" data-reveal>
            <Scene photo="sunset" sizes="(max-width: 1410px) 88vw, 1240px" />
            <h2>Have another destination in mind?</h2>
            <p className="cta-copy">
              Tell us where you’re dreaming of going—we’ll shape a custom route
              from scratch around your dates and travel style.
            </p>
            <div className="cta-actions">
              <BookingLink number={agencyNumber} />
              <Link href="/hotels" className="cta-secondary">
                Enquire about stays <Icon name="arrow-up-right" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
