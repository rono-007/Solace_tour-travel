'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

const places = [
  { name: 'Bali', caption: 'Quiet mornings above the rice terraces.', photo: '/assets/place-0.webp', categories: ['International Tours', 'Honeymoon Packages', 'Group Tours'] },
  { name: 'Sikkim', caption: 'Monastery courtyards and high mountain roads.', photo: '/assets/place-1.webp', categories: ['Domestic Tours', 'Group Tours'] },
  { name: 'Europe', caption: 'An afternoon along the Thames.', photo: '/assets/place-2.webp', categories: ['International Tours', 'Group Tours'] },
  { name: 'Maldives', caption: 'Walk from the palms into the lagoon.', photo: '/assets/place-3.webp', categories: ['International Tours', 'Honeymoon Packages'] },
];

const journeys = [
  ['Domestic Tours', 'Closer to home', 'compass'],
  ['International Tours', 'Across borders', 'globe'],
  ['Honeymoon Packages', 'Time for two', 'heart'],
  ['Group Tours', 'Better together', 'users'],
];

const services = [
  ['shield-check', 'Travel planning'],
  ['sparkles', 'Tour experiences'],
  ['headphones', 'Trip support'],
  ['leaf', 'Curated itineraries'],
];

function Icon({ name }) {
  return <i aria-hidden="true" style={{ '--icon': `url(/assets/icons/${name}.svg)` }} />;
}

function Brand() {
  return (
    <a className="brand" href="#home" aria-label="Solace Tours and Travels home">
      <Icon name="mountain-snow" />
      <span>Solace<small>TOURS &amp; TRAVELS</small></span>
    </a>
  );
}

export default function TravelSite({ agencyNumber }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [stepperOpen, setStepperOpen] = useState(false);
  const [adults, setAdults] = useState(2);
  const [dateText, setDateText] = useState('');
  const [destination, setDestination] = useState('');
  const [filter, setFilter] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [message, setMessage] = useState('');

  const main = useRef(null);
  const header = useRef(null);
  const menuButton = useRef(null);
  const party = useRef(null);
  const partyButton = useRef(null);
  const packages = useRef(null);
  const preview = useRef(null);
  const selectedCard = useRef(null);

  const matches = places.filter(({ name, categories }) => !filter || name === filter || categories.includes(filter));
  const partyText = adults === 1 ? '1 adult' : `${adults} adults`;
  const whatsapp = (text) => `https://wa.me/${agencyNumber}?text=${encodeURIComponent(text)}`;
  const bookingLink = whatsapp('Hello Solace! I’d like help planning a trip.');

  useEffect(() => {
    function handleOutsideClick(event) {
      if (!party.current.contains(event.target)) setStepperOpen(false);
      if (!header.current.contains(event.target)) setMenuOpen(false);
    }

    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (selectedPackage) preview.current.focus();
  }, [selectedPackage]);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add('revealed');
        observer.unobserve(target);
      }
    }, { threshold: 0.12 });

    for (const element of main.current.querySelectorAll('[data-reveal]:not(.revealed)')) {
      // Leave content already on screen visible when the page hydrates or filters change.
      if (element.getBoundingClientRect().top >= window.innerHeight) observer.observe(element);
    }

    return () => observer.disconnect();
  }, [filter]);

  function showPackages(value) {
    setFilter(value);
    setSelectedPackage(null);
    packages.current.focus({ preventScroll: true });
    packages.current.scrollIntoView();
  }

  function selectJourney(category) {
    setDestination('');
    setMenuOpen(false);
    showPackages(category);
  }

  function openPreview(name, card) {
    selectedCard.current = card;
    setMessage(`Hello Solace! I’m interested in ${name} for ${partyText}${dateText ? ` on ${dateText}` : ''}. Could you help me plan my trip?`);
    setSelectedPackage(name);
  }

  function closePreview() {
    setSelectedPackage(null);
    selectedCard.current?.focus();
  }

  useEffect(() => {
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      if (stepperOpen) {
        setStepperOpen(false);
        partyButton.current.focus();
      } else if (menuOpen) {
        setMenuOpen(false);
        menuButton.current.focus();
      } else if (selectedPackage) {
        closePreview();
      }
    }

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [stepperOpen, menuOpen, selectedPackage]);

  return (
    <>
      <header ref={header}>
        <Brand />
        <nav className={menuOpen ? 'open' : undefined} id="navigation" aria-label="Main navigation">
          <a className="home" href="#home" onClick={() => setMenuOpen(false)}>Home</a>
          {journeys.map(([title]) => (
            <a key={title} href="#packages" onClick={(event) => {
              event.preventDefault();
              selectJourney(title);
            }}>{title}</a>
          ))}
        </nav>
        <a className="btn topbook" href={bookingLink}>Book on WhatsApp <b>↗</b></a>
        <button className="menu" ref={menuButton} aria-label="Toggle navigation" aria-controls="navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <Icon name="menu" />
        </button>
      </header>

      <main id="home" ref={main}>
        <section className="hero">
          <div className="heroText">
            <p className="eyebrow"><em /> Welcome to Solace Tours and Travels</p>
            <h1>Find Your Peace</h1>
            <p className="intro">Tell us where you’d like to go. We’ll plan the days<br className="desktop" /> around what you love.</p>
            <a className="btn" href={bookingLink}><span className="whats">✆</span>Book on WhatsApp <b>→</b></a>
          </div>
          <div className="note">
            Travel more.<br /><span>Worry less.</span>
            <svg viewBox="0 0 108 15" aria-hidden="true"><path d="M2 12Q36 2 62 7T106 3" /></svg>
          </div>
        </section>

        <form className="finder" onSubmit={(event) => {
          event.preventDefault();
          setStepperOpen(false);
          showPackages(destination);
        }}>
          <div className="field">
            <Icon name="map-pin" />
            <label>Destination
              <select value={destination} onChange={(event) => setDestination(event.target.value)}>
                <option value="">Where to?</option>
                {places.map(({ name }) => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>
          <div className="field">
            <Icon name="calendar-days" />
            <label>Travel date
              <span id="dateText">{dateText || 'Select date'}</span>
              <input type="date" aria-label="Travel date" onChange={(event) => {
                const date = event.currentTarget.valueAsDate;
                setDateText(date?.toLocaleDateString(undefined, {
                  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
                }) || '');
              }} />
            </label>
          </div>
          <div className="field party" ref={party}>
            <Icon name="users" />
            <button type="button" id="party" ref={partyButton} aria-controls="stepper" aria-expanded={stepperOpen} onClick={() => setStepperOpen(!stepperOpen)}>
              Travellers<strong>{partyText}</strong>
            </button>
            <div id="stepper" hidden={!stepperOpen}>
              <button type="button" aria-label="Remove one adult" disabled={adults === 1} onClick={() => setAdults((count) => Math.max(1, count - 1))}>−</button>
              <output>{adults}</output>
              <button type="button" aria-label="Add one adult" onClick={() => setAdults((count) => count + 1)}>+</button>
            </div>
          </div>
          <button className="btn search" type="submit"><Icon name="search" />Search packages</button>
        </form>

        <div className="services">
          {services.map(([icon, title], index) => <span key={title} data-reveal style={{ '--reveal-delay': `${index * 45}ms` }}><Icon name={icon} />{title}</span>)}
        </div>

        <section className="collection wrap" id="packages" tabIndex={-1} ref={packages}>
          <p className="eyebrow"><em />Popular destinations</p>
          <div className="heading" data-reveal>
            <h2>Explore Our Special Packages</h2>
            <button className="all" onClick={() => selectJourney('')}>View all packages <b>↗</b></button>
          </div>
          <p role="status">
            {filter !== null && `${filter ? `${filter} · ` : ''}${matches.length} ${matches.length === 1 ? 'package' : 'packages'}`}
          </p>
          <div className="cards">
            {matches.map(({ name, caption, photo }, index) => (
              <button className="card" key={name} data-reveal style={{ '--reveal-delay': `${index * 45}ms` }} onClick={(event) => openPreview(name, event.currentTarget)}>
                <span className="photo">
                  <Image src={photo} alt="" fill sizes="(max-width: 480px) 88vw, (max-width: 1050px) calc(44vw - 10px), (max-width: 1410px) calc(22vw - 15px), 295px" />
                </span>
                <strong>{name}<b aria-hidden="true">↗</b></strong>
                <small>{caption}</small>
              </button>
            ))}
          </div>
          <section id="preview" hidden={!selectedPackage} tabIndex={-1} ref={preview} aria-labelledby="preview-title">
            <button className="close" aria-label="Close preview" onClick={closePreview}>×</button>
            <h3 id="preview-title">{selectedPackage}</h3>
            <label>Your enquiry<textarea rows={3} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
            <a className="btn" href={whatsapp(message)} target="_blank" rel="noopener">Enquire on WhatsApp ↗</a>
          </section>
        </section>

        <section className="journeys">
          <div className="wrap">
            <h2 data-reveal>Choose Your Perfect Journey</h2>
            <div className="journeyGrid">
              {journeys.map(([title, caption, icon], index) => (
                <button key={title} data-reveal style={{ '--reveal-delay': `${index * 45}ms` }} onClick={() => selectJourney(title)}>
                  <Icon name={icon} /><span>{title}</span><small>{caption}</small>
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap"><Brand /><span>Find Your Peace</span><a href="#home">Back to top ↑</a></div>
      </footer>
    </>
  );
}
