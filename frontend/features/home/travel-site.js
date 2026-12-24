"use client";

import Image from "next/image";
import Link from "next/link";
import Media from "../../components/media";
import Icon from "../../components/icon";
import SolaceEmblem from "../../components/solace-emblem";
import PhilosophyEmblem from "../../components/philosophy-emblem";
import BookingLink from "../../components/booking-link";
import SolaceCalendar from "../../components/solace-calendar";
import SectionRenderer from "../cms/section-renderer";
import { useSyncedCatalogue } from "../catalogue/catalogue-sync-provider";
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

export default function TravelSite({
  agencyNumber,
  places: initialPlaces,
  types: initialTypes,
  cmsPage = null,
  copy = null,
}) {
  const synced = useSyncedCatalogue();
  const places = Array.isArray(synced?.destinations)
    ? synced.destinations
    : initialPlaces;
  const types = Array.isArray(synced?.categories)
    ? synced.categories
    : initialTypes;
  const cmsSections = Array.isArray(cmsPage?.content?.sections)
    ? cmsPage.content.sections
    : [];
  const cmsById = Object.fromEntries(cmsSections.map((s) => [s.id, s]));
  const heroSec =
    cmsById["home-hero"] || cmsSections.find((s) => s.type === "hero");
  const destSec =
    cmsById["home-destinations"] ||
    cmsSections.find((s) => s.type === "destinationGrid");
  const journeysSec =
    cmsById["home-journeys"] ||
    cmsSections.find((s) => s.type === "tourGrid" && s.props?.mode === "categories");
  const spotlightSec =
    cmsById["home-spotlight"] ||
    cmsSections.find((s) => s.type === "tourGrid" && s.props?.mode === "spotlight");
  const processSec =
    cmsById["home-process"] || cmsSections.find((s) => s.type === "statistics");
  const philosophySec =
    cmsById["home-philosophy"] ||
    cmsSections.find((s) => s.type === "imageText");
  const testimonialsSec =
    cmsById["home-testimonials"] ||
    cmsSections.find((s) => s.type === "testimonials");
  const faqSec =
    cmsById["home-faq"] || cmsSections.find((s) => s.type === "faq");
  const ctaSec =
    cmsById["home-cta"] || cmsSections.find((s) => s.type === "callToAction");

  const handledIds = new Set(
    [
      heroSec?.id,
      destSec?.id,
      journeysSec?.id,
      spotlightSec?.id,
      processSec?.id,
      philosophySec?.id,
      testimonialsSec?.id,
      faqSec?.id,
      ctaSec?.id,
    ].filter(Boolean),
  );
  const extraSections = cmsSections.filter((s) => !handledIds.has(s.id) && !s.hidden);

  const activeSteps = processSec?.props?.items?.length
    ? processSec.props.items.map((item, idx) => [
        item.metric || `0${idx + 1}`,
        item.tag || "",
        item.title,
        item.description,
        item.emblem || ["brief", "route", "planner"][idx] || "compass",
      ])
    : planningSteps.map((s, idx) => [...s, ["brief", "route", "planner"][idx]]);

  const activePhilosophy = philosophySec?.props?.highlights?.length
    ? philosophySec.props.highlights.map((h) => [
        h.emblem || "compass",
        h.title,
        h.description,
      ])
    : philosophyPoints;

  const activeTestimonials = testimonialsSec?.props?.items?.length
    ? testimonialsSec.props.items.map((t) => ({
        quote: t.quote,
        author: t.author,
        trip: t.trip,
      }))
    : testimonials;

  const activeFaqs = faqSec?.props?.items?.length
    ? faqSec.props.items.map((f) => [f.question, f.answer])
    : faqs;

  const finderCopy = copy?.finder || {};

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
        {!heroSec?.hidden && (
          <section className="hero">
            <div className="heroText">
              <p className="eyebrow">
                <em /> {heroSec?.props?.eyebrow || "Welcome to Solace Tours and Travels"}
              </p>
              <h1>{heroSec?.props?.heading || "Find Your Peace"}</h1>
              <p className="intro">
                {heroSec?.props?.subheading ||
                  "Tell us where you’d like to go. We’ll plan the days around what you love."}
              </p>
              <BookingLink
                number={agencyNumber}
                label={heroSec?.props?.primaryCtaLabel || "Book on WhatsApp"}
              />
            </div>
            <div className="note">
              {(heroSec?.props?.handwrittenNote || "Travel more.\nWorry less.")
                .split("\n")
                .map((line, idx) =>
                  idx === 0 ? (
                    <span key={idx}>{line}</span>
                  ) : (
                    <span key={idx}>
                      <br />
                      <span>{line}</span>
                    </span>
                  ),
                )}
              <svg viewBox="0 0 108 15" aria-hidden="true">
                <path d="M2 12Q36 2 62 7T106 3" />
              </svg>
            </div>
          </section>
        )}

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
                {finderCopy.destinationLabel || "Destination"}
                <strong>
                  {destination || finderCopy.destinationPlaceholder || "Where to?"}
                </strong>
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
                {finderCopy.fromDateLabel || "From"}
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
                {finderCopy.toDateLabel || "To"}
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
            {finderCopy.searchButtonLabel || "Search packages"}
          </button>
        </form>

        {!destSec?.hidden && (
          <section
            className="collection wrap"
            id="packages"
            tabIndex={-1}
            ref={packages}
          >
            <p className="eyebrow">
              <em />
              {destSec?.props?.eyebrow || "Popular destinations"}
            </p>
            <div className="heading" data-reveal>
              <h2>{destSec?.props?.heading || "Explore Our Special Packages"}</h2>
              <button className="all" onClick={() => selectJourney("")}>
                {destSec?.props?.clearFilterLabel || "View all packages"}{" "}
                <b>
                  <Icon name="arrow-up-right" />
                </b>
              </button>
            </div>
          <p role="status">
            {filter !== null &&
              `${filter ? `${filter} · ` : ""}${matches.length} ${matches.length === 1 ? "package" : "packages"}`}
          </p>
          <div className="cards">
            {matches.map(({ name, summary, coverImage, slug, type, durations, planCount }, index) => {
              const pillText =
                planCount > 1
                  ? `${planCount} tours`
                  : durations?.length === 1
                    ? `${durations[0]}D / ${Math.max(0, durations[0] - 1)}N`
                    : planCount === 1
                      ? "1 tour"
                      : "";
              const searchQuery = (() => {
                if (filter === null) return "";
                const params = new URLSearchParams();
                if (fromDate) params.set("date", fromDate);
                if (toDate) params.set("to", toDate);
                params.set("travellers", String(adults));
                params.set("children", String(children));
                params.set("infants", String(infants));
                return `?${params.toString()}`;
              })();
              return (
              <Link
                className="card"
                key={name}
                data-reveal
                style={{ "--reveal-delay": `${index * 45}ms` }}
                href={`/tours/${type}/${slug}${searchQuery}`}
              >
                <span className="photo">
                  <Media
                    image={coverImage}
                    sizes="(max-width: 480px) 88vw, (max-width: 1050px) 44vw, 295px"
                  />
                  {pillText && <span className="card-pill">{pillText}</span>}
                </span>
                <strong>
                  {name}
                  <b aria-hidden="true"><Icon name="arrow-up-right" /></b>
                </strong>
                <span className="package-facts">{planCount} {planCount === 1 ? "itinerary" : "itineraries"}{durations.length > 0 && " · " + durations.join(" or ") + " days"}</span>
                <small>{summary}</small>
              </Link>
              );
            })}
          </div>
        </section>
        )}

        {!journeysSec?.hidden && (
        <section className="journeys">
          <div className="wrap">
            <div className="journeys-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <em />
                  {journeysSec?.props?.eyebrow || "Travel styles"}
                </p>
                <h2>{journeysSec?.props?.heading || "Choose Your Perfect Journey"}</h2>
              </div>
              <p className="journeys-note">
                {journeysSec?.props?.note || "Thoughtful ways to travel well."}
              </p>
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
        )}

        {!spotlightSec?.hidden && (
        <section className="spotlight-section wrap" aria-label="Flights and stays">
          <div className="section-head" data-reveal>
            <p className="eyebrow">
              <em />
              {spotlightSec?.props?.eyebrow || "Tailored reservations"}
            </p>
            <h2>
              {spotlightSec?.props?.heading ||
                "Looking for flights or a handpicked stay?"}
            </h2>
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
        )}

        {!processSec?.hidden && (
        <section className="process-section" aria-label="How Solace plans">
          <div className="wrap">
            <div className="process-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <em />
                  {processSec?.props?.eyebrow || "How it works"}
                </p>
                <h2>
                  {processSec?.props?.heading ||
                    "From first thought to boarding pass"}
                </h2>
              </div>
              <p className="process-note">
                {processSec?.props?.note || "Three calm steps, zero noise."}
              </p>
            </div>
            <ol className="process-rail">
              {activeSteps.map(([step, tag, title, desc, emblem], index) => {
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
                          variant={emblem || ["brief", "route", "planner"][index]}
                          tone="dark"
                        />
                        <span>{tag}</span>
                      </span>
                      <h3>{title}</h3>
                      <p>{desc}</p>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
        )}

        {!philosophySec?.hidden && (
        <section className="philosophy-section wrap" aria-label="Why Solace">
          <div className="philosophy-grid">
            <div className="philosophy-media" data-reveal>
              <div className="philosophy-photo">
                <Media
                  image={{
                    url: philosophySec?.props?.image?.url || "/assets/coastal-walk.webp",
                    alt:
                      philosophySec?.props?.image?.alt ||
                      "Travellers walking a coastal trail",
                    ...(philosophySec?.props?.image || {}),
                  }}
                  sizes="(max-width: 900px) 92vw, 520px"
                />
                <p className="philosophy-note">
                  {philosophySec?.props?.photoCaption || "Unhurried by design."}
                </p>
              </div>
            </div>

            <div className="philosophy-content" data-reveal>
              <p className="eyebrow">
                <em />
                {philosophySec?.props?.eyebrow || "Why Solace"}
              </p>
              <h2>{philosophySec?.props?.heading || "Travel without the noise"}</h2>
              <p className="philosophy-lead">
                {philosophySec?.props?.lead ||
                  "We plan fewer, better days—leaving room for slow mornings, local discoveries, and calm logistics handled quietly behind the scenes."}
              </p>
              <div className="philosophy-list">
                {activePhilosophy.map(([variant, title, desc]) => (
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
        )}

        {!testimonialsSec?.hidden && (
        <section
          className="testimonials-section"
          aria-label="Traveler testimonials"
        >
          <div className="wrap">
            <div className="section-head" data-reveal>
              <p className="eyebrow">
                <em />
                {testimonialsSec?.props?.eyebrow || "Traveler notes"}
              </p>
              <h2>
                {testimonialsSec?.props?.heading || "Words from recent journeys"}
              </h2>
            </div>
          </div>

          <div className="marquee-viewport" tabIndex={0} aria-label="Scroll traveller stories" role="region">
            <div className="marquee-track">
              {[...activeTestimonials, ...activeTestimonials].map((item, index) => (
                <article
                  key={`${item.author}-${index}`}
                  className="testimonial-card"
                  aria-hidden={index >= activeTestimonials.length}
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
        )}

        {!faqSec?.hidden && (
        <section
          className="faq-section wrap"
          aria-label="Frequently asked questions"
        >
          <div className="faq-grid">
            <div className="faq-intro" data-reveal>
              <p className="eyebrow">
                <em />
                {faqSec?.props?.eyebrow || "Common questions"}
              </p>
              <h2>{faqSec?.props?.heading || "Before you enquire"}</h2>
              <p>
                {faqSec?.props?.lead ||
                  "Everything you need to know about how Solace tailors routes, stays, and bookings."}
              </p>
            </div>

            <div className="faq-list" data-reveal>
              {activeFaqs.map(([question, answer]) => (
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
        )}

        {extraSections.length > 0 && (
          <SectionRenderer
            sections={extraSections}
            places={places}
            types={types}
            agencyNumber={agencyNumber}
            copy={copy}
          />
        )}

        {!ctaSec?.hidden && (
        <section className="cta-section wrap" aria-label="Custom trip enquiry">
          <div className="cta-banner" data-reveal>
            <Scene
              photo="sunset"
              sizes="(max-width: 1410px) 88vw, 1240px"
            />
            <h2>{ctaSec?.props?.heading || "Have another destination in mind?"}</h2>
            <p className="cta-copy">
              {ctaSec?.props?.copy ||
                "Tell us where you’re dreaming of going—we’ll shape a custom route from scratch around your dates and travel style."}
            </p>
            <div className="cta-actions">
              <BookingLink
                number={agencyNumber}
                label={ctaSec?.props?.primaryCtaLabel || "Book on WhatsApp"}
              />
              <Link
                href={ctaSec?.props?.secondaryCtaHref || "/hotels"}
                className="cta-secondary"
              >
                {ctaSec?.props?.secondaryCtaLabel || "Enquire about stays"}{" "}
                <Icon name="arrow-up-right" />
              </Link>
            </div>
          </div>
        </section>
        )}
      </main>
    </>
  );
}
