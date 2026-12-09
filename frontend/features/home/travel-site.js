"use client";

import Link from "next/link";
import Media from "../../components/media";
import Icon from "../../components/icon";
import BookingLink from "../../components/booking-link";
import { useEffect, useRef, useState } from "react";

const services = [
  ["shield-check", "Travel planning"],
  ["sparkles", "Tour experiences"],
  ["headphones", "Trip support"],
  ["leaf", "Curated itineraries"],
];

export default function TravelSite({ agencyNumber, places, types }) {
  const [stepperOpen, setStepperOpen] = useState(false);
  const [adults, setAdults] = useState(2);
  const [dateText, setDateText] = useState("");
  const [destination, setDestination] = useState("");
  const [filter, setFilter] = useState(null);
  const [date, setDate] = useState("");

  const main = useRef(null);
  const party = useRef(null);
  const partyButton = useRef(null);
  const packages = useRef(null);

  const matches = places.filter(({ name }) => !filter || name === filter);
  const partyText = adults === 1 ? "1 adult" : `${adults} adults`;
  useEffect(() => {
    function handleOutsideClick(event) {
      if (!party.current.contains(event.target)) setStepperOpen(false);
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
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [stepperOpen]);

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
            showPackages(destination);
          }}
        >
          <div className="field">
            <Icon name="map-pin" />
            <label>
              Destination
              <select
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
              >
                <option value="">Where to?</option>
                {places.map(({ name }) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="field">
            <Icon name="calendar-days" />
            <label>
              Travel date
              <span id="dateText">{dateText || "Select date"}</span>
              <input
                type="date"
                aria-label="Travel date"
                onChange={(event) => {
                  setDate(event.currentTarget.value);
                  const date = event.currentTarget.valueAsDate;
                  setDateText(
                    date?.toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      timeZone: "UTC",
                    }) || "",
                  );
                }}
              />
            </label>
          </div>
          <div className="field party" ref={party}>
            <Icon name="users" />
            <button
              type="button"
              id="party"
              ref={partyButton}
              aria-controls="stepper"
              aria-expanded={stepperOpen}
              onClick={() => setStepperOpen(!stepperOpen)}
            >
              Travellers<strong>{partyText}</strong>
            </button>
            <div id="stepper" hidden={!stepperOpen}>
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
                onClick={() => setAdults((count) => Math.min(50, count + 1))}
              >
                +
              </button>
            </div>
          </div>
          <button className="btn search" type="submit">
            <Icon name="search" />
            Search packages
          </button>
        </form>

        <div className="services">
          {services.map(([icon, title], index) => (
            <span
              key={title}
              data-reveal
              style={{ "--reveal-delay": `${index * 45}ms` }}
            >
              <Icon name={icon} />
              {title}
            </span>
          ))}
        </div>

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
              View all packages <b>↗</b>
            </button>
          </div>
          <p role="status">
            {filter !== null &&
              `${filter ? `${filter} · ` : ""}${matches.length} ${matches.length === 1 ? "package" : "packages"}`}
          </p>
          <div className="cards">
            {matches.map(({ name, summary, coverImage, slug, type }, index) => (
              <Link
                className="card"
                key={name}
                data-reveal
                style={{ "--reveal-delay": `${index * 45}ms` }}
                href={`/tours/${type}/${slug}?date=${date}&travellers=${adults}`}
              >
                <span className="photo">
                  <Media
                    image={coverImage}
                    sizes="(max-width: 480px) 88vw, (max-width: 1050px) 44vw, 295px"
                  />
                </span>
                <strong>
                  {name}
                  <b aria-hidden="true">↗</b>
                </strong>
                <small>{summary}</small>
              </Link>
            ))}
          </div>
        </section>

        <section className="journeys">
          <div className="wrap">
            <h2 data-reveal>Choose Your Perfect Journey</h2>
            <div className="journeyGrid">
              {types.map(
                ({ label: title, slug, caption, icon = "compass" }, index) => (
                  <Link
                    key={title}
                    data-reveal
                    style={{ "--reveal-delay": `${index * 45}ms` }}
                    href={`/tours/${slug}`}
                  >
                    <Icon name={icon} />
                    <span>{title}</span>
                    <small>{caption}</small>
                  </Link>
                ),
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
