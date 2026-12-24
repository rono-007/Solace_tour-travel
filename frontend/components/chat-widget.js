"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSyncedCatalogue } from "../features/catalogue/catalogue-sync-provider";
import { validNumber, whatsappLink } from "../lib/whatsapp";
import styles from "./chat-widget.module.css";

const QUICK_PROMPTS = [
  "Book a tour / Enquire",
  "Show all tours",
  "How do I book?",
  "Are flights & visas included?",
];

const BOOKING_STEPS = [
  {
    key: "name",
    prompt:
      "I'd love to help you plan and book your trip! First, what is your full name? (Type \"cancel\" anytime to stop.)",
    validate: (val) =>
      val.trim().length >= 2 ? null : "Please enter your full name (at least 2 characters).",
  },
  {
    key: "whatsapp",
    prompt: (data) =>
      `Thanks, ${data.name}! What is your WhatsApp number (with country code, e.g. +91 98765 43210)?`,
    validate: (val) =>
      val.replace(/\D/g, "").length >= 7
        ? null
        : "Please enter a valid WhatsApp number (at least 7 digits).",
  },
  {
    key: "email",
    prompt: "Got it. What is your email address?",
    validate: (val) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())
        ? null
        : "Please enter a valid email address (e.g. you@example.com).",
  },
  {
    key: "destination",
    prompt:
      "Which tour or destination are you interested in? (e.g. Kerala, Sikkim, Bali, or \"Not sure yet\")",
    validate: (val) =>
      val.trim().length >= 2 ? null : "Please tell us a destination or type \"Not sure yet\".",
  },
  {
    key: "dates",
    prompt:
      "When are you planning to travel, and for how many days? (e.g. 15 Oct, 6 days — or \"Flexible\")",
    validate: (val) =>
      val.trim().length >= 2 ? null : "Please share your preferred dates or type \"Flexible\".",
  },
  {
    key: "travellers",
    prompt: "How many travellers will be joining? (e.g. 2 adults, 1 child)",
    validate: (val) =>
      val.trim().length >= 1 ? null : "Please enter the number of travellers.",
  },
  {
    key: "notes",
    prompt:
      "Any hotel preference (3-star, 4-star, 5-star, boutique) or special requests? (Or type \"None\")",
    validate: () => null,
  },
];

function matchGenericFaq(query) {
  const q = query.trim().toLowerCase();
  if (/\b(how.*book|booking process|how it works|reserve|quote)\b/.test(q)) {
    return {
      text: "Booking with Solace is simple: pick a route or share your dates and group size. A travel planner checks live room and route availability and sends a transparent breakdown before any confirmation.",
      offerBooking: true,
    };
  }
  if (/\b(flight|flights|visa|visas|insurance|included|include)\b/.test(q)) {
    return {
      text: "Our tour outlines cover suggested daily routes and stay preferences. Flights, travel insurance, and visa assistance can all be quoted together when you send an enquiry.",
      offerBooking: true,
    };
  }
  if (/\b(custom|customize|customise|tailor|flexible|private|family|honeymoon)\b/.test(q)) {
    return {
      text: "Yes! Every Solace itinerary is a starting point—we tailor trip duration, hotel category, pace, and excursions around your dates and travel style.",
      offerBooking: true,
    };
  }
  if (/\b(best time|season|weather|when to visit|guide|guides)\b/.test(q)) {
    return {
      text: "You can check seasonal advice in our Travel Guides, or tell me your preferred month and destination and I can suggest the best-fitting tour!",
      offerBooking: false,
    };
  }
  if (/^(hi|hello|hey|namaste|good morning|good evening)\b/.test(q)) {
    return {
      text: "Hello! Welcome to Solace Tours & Travels. You can ask to see our tours, ask a travel question, or start a tour booking enquiry right here.",
      offerBooking: true,
    };
  }
  return null;
}

function buildBookingWhatsappMessage(data) {
  return [
    "Hello Solace Tours & Travels, I would like to enquire about a tour:",
    `Name: ${data.name}`,
    `WhatsApp: ${data.whatsapp}`,
    `Email: ${data.email}`,
    `Destination / Tour: ${data.destination}`,
    `Travel Dates & Duration: ${data.dates}`,
    `Travellers: ${data.travellers}`,
    `Preferences / Notes: ${data.notes || "None"}`,
  ].join("\n");
}

const STATIC_SEARCH_ITEMS = [
  {
    title: "All Tour Packages",
    subtitle: "Browse domestic and international journeys",
    href: "/tours",
  },
  {
    title: "Travel Guides",
    subtitle: "Seasonal planning and destination tips",
    href: "/travel-guides",
  },
  {
    title: "Flight Enquiries",
    subtitle: "Plan domestic & international flights",
    href: "/flights",
  },
  {
    title: "Hotel Stays",
    subtitle: "Handpicked stays & resorts",
    href: "/hotels",
  },
];

function matchCatalogueTours(query, tours = [], destinations = []) {
  const q = query.trim().toLowerCase();
  const isGenericTourQuery =
    /\b(tours?|packages?|itinerar(y|ies)|trips?|holidays?|vacations?|all)\b/.test(q) &&
    !tours.some(
      (t) =>
        q.includes((t.destinationName || "").toLowerCase()) ||
        q.includes((t.destination || "").toLowerCase()),
    );

  if (isGenericTourQuery) {
    if (tours.length > 0) {
      return {
        tours: tours.slice(0, 4),
        replyText: `Here ${tours.length === 1 ? "is our curated tour" : `are ${Math.min(4, tours.length)} curated Solace tours`} — tap any package to view the full itinerary:`,
        showViewAll: tours.length > 4,
      };
    }
    if (destinations.length > 0) {
      const destCards = destinations.slice(0, 4).map((d) => ({
        slug: d.slug,
        title: d.name,
        destinationName: d.type === "domestic" ? "Domestic" : "International",
        days: d.durations?.[0] || null,
        nights: d.durations?.[0] ? Math.max(0, d.durations[0] - 1) : null,
        canonicalPath: `/tours/${d.type}/${d.slug}`,
        coverImage: d.coverImage || null,
      }));
      return {
        tours: destCards,
        replyText: "Here are our featured destinations — tap one to explore packages:",
        showViewAll: true,
      };
    }
  }

  const words = q.split(/\s+/).filter((w) => w.length >= 2 && !["tour", "tours", "package", "packages", "show", "me", "find", "in", "for", "the", "best", "trip"].includes(w));

  if (words.length > 0 && tours.length > 0) {
    const matched = tours.filter((t) => {
      const haystack = [
        t.title,
        t.destinationName,
        t.destination,
        t.classification,
        t.summary,
        ...(Array.isArray(t.types) ? t.types : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return words.some((w) => haystack.includes(w));
    });

    if (matched.length > 0) {
      return {
        tours: matched.slice(0, 4),
        replyText: `I found ${matched.length} matching ${matched.length === 1 ? "tour" : "tours"} for you — tap to open:`,
        showViewAll: matched.length > 4,
      };
    }
  }

  return null;
}

const INITIAL_MESSAGES = [
  {
    id: "welcome",
    role: "assistant",
    text: "Welcome to Solace Tours & Travels! Ask about our tours, travel tips, or tap \"Book a tour / Enquire\" to plan a trip and send it straight to WhatsApp.",
  },
];

export default function ChatWidget({ number = "" }) {
  const synced = useSyncedCatalogue();
  const liveTours = Array.isArray(synced?.tours) ? synced.tours : [];
  const liveDestinations = Array.isArray(synced?.destinations)
    ? synced.destinations
    : [];

  const [view, setView] = useState("closed"); // "closed" | "teaser" | "panel"
  const [activeTab, setActiveTab] = useState("chat");
  const [input, setInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [isTyping, setIsTyping] = useState(false);
  const [bookingState, setBookingState] = useState(null); // { stepIndex: number, data: Record<string, string> }
  const bodyRef = useRef(null);
  const typingTimerRef = useRef(null);

  const isOpen = view !== "closed";

  const allSearchItems = useMemo(() => {
    const tourItems = liveTours.map((t) => ({
      title: t.title,
      subtitle: `${t.destinationName} · ${t.days}D / ${t.nights}N`,
      href: t.canonicalPath,
    }));
    return [...tourItems, ...STATIC_SEARCH_ITEMS];
  }, [liveTours]);

  const todayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date()),
    [],
  );

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allSearchItems.slice(0, 8);
    return allSearchItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q),
    );
  }, [searchQuery, allSearchItems]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (view === "panel" && activeTab === "chat" && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [view, activeTab, messages, isTyping]);

  function queueBotReply(replyMsg) {
    setIsTyping(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setMessages((prev) => [...prev, replyMsg]);
      setIsTyping(false);
    }, 500);
  }

  function startBookingFlow() {
    if (isTyping) return;
    const firstStep = BOOKING_STEPS[0];
    setBookingState({ stepIndex: 0, data: {} });
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", text: "I'd like to book a tour / enquire" },
    ]);
    queueBotReply({
      id: `bot-${Date.now() + 1}`,
      role: "assistant",
      text: firstStep.prompt,
    });
  }

  function sendMessage(rawText) {
    const text = rawText.trim();
    if (!text || isTyping) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    // 1. Handle active guided booking flow
    if (bookingState) {
      if (/^(cancel|stop|exit|quit)$/i.test(text)) {
        setBookingState(null);
        queueBotReply({
          id: `bot-${Date.now() + 1}`,
          role: "assistant",
          text: "No problem! I've cancelled the booking form. Feel free to browse tours or ask any question.",
        });
        return;
      }

      const currentStep = BOOKING_STEPS[bookingState.stepIndex];
      const err = currentStep.validate(text);
      if (err) {
        queueBotReply({
          id: `bot-${Date.now() + 1}`,
          role: "assistant",
          text: err,
        });
        return;
      }

      const updatedData = {
        ...bookingState.data,
        [currentStep.key]: text,
      };
      const nextIdx = bookingState.stepIndex + 1;

      if (nextIdx < BOOKING_STEPS.length) {
        const nextStep = BOOKING_STEPS[nextIdx];
        const nextPrompt =
          typeof nextStep.prompt === "function"
            ? nextStep.prompt(updatedData)
            : nextStep.prompt;
        setBookingState({ stepIndex: nextIdx, data: updatedData });
        queueBotReply({
          id: `bot-${Date.now() + 1}`,
          role: "assistant",
          text: nextPrompt,
        });
      } else {
        setBookingState(null);
        const waText = buildBookingWhatsappMessage(updatedData);
        const waHref = whatsappLink(number, waText);
        queueBotReply({
          id: `bot-${Date.now() + 1}`,
          role: "assistant",
          text: "All set! Here is your tour enquiry summary. Tap below to send it straight to our team on WhatsApp:",
          bookingSummary: {
            data: updatedData,
            waHref,
          },
        });
      }
      return;
    }

    // 2. Check if user wants to start tour booking / enquiry
    if (/\b(book|booking|enquir(e|y)|reserve|plan a trip|start enquiry)\b/i.test(text)) {
      const firstStep = BOOKING_STEPS[0];
      setBookingState({ stepIndex: 0, data: {} });
      queueBotReply({
        id: `bot-${Date.now() + 1}`,
        role: "assistant",
        text: firstStep.prompt,
      });
      return;
    }

    // 3. Check local browser-cached catalogue first (0 D1 reads)
    const matched = matchCatalogueTours(text, liveTours, liveDestinations);
    if (matched) {
      queueBotReply({
        id: `bot-${Date.now() + 1}`,
        role: "assistant",
        text: matched.replyText,
        tours: matched.tours,
        showViewAll: matched.showViewAll,
      });
      return;
    }

    // 4. Generic travel FAQ answers
    const faq = matchGenericFaq(text);
    if (faq) {
      queueBotReply({
        id: `bot-${Date.now() + 1}`,
        role: "assistant",
        text: faq.text,
        offerBooking: faq.offerBooking,
      });
      return;
    }

    // TODO: Connect your AI / chat backend endpoint here for open-ended Q&A.
    queueBotReply({
      id: `bot-${Date.now() + 1}`,
      role: "assistant",
      text: "Try typing \"tours\" to browse packages, a destination name (like Kerala or Sikkim), or \"book\" to start a tour enquiry for WhatsApp.",
      offerBooking: true,
    });
  }

  function handleResetHome() {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    setIsTyping(false);
    setBookingState(null);
    setView("teaser");
    setSearchQuery("");
  }

  function openPanelTab(tab) {
    setActiveTab(tab);
    setView("panel");
  }

  function handleLauncherClick() {
    setView((prev) => (prev === "closed" ? "teaser" : "closed"));
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendMessage(input);
  }

  return (
    <div className={styles.root}>
      {view === "teaser" && (
        <section
          className={styles.teaserCard}
          role="dialog"
          aria-label="Start a conversation or search"
        >
          <div className={styles.teaserTop}>
            <div>
              <p className={styles.teaserHeading}>Questions? chat with us</p>
              <span className={styles.teaserOnline}>
                <span className={styles.teaserDot} aria-hidden="true" />
                we are online
              </span>
            </div>
            <div className={styles.avatarStack} aria-hidden="true">
              <span className={styles.stackItem}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
                </svg>
              </span>
              <span className={styles.stackItem}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
                </svg>
              </span>
              <span className={styles.stackItem}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
              </span>
              <span className={`${styles.stackItem} ${styles.stackBadge}`}>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8 12h.01" />
                  <path d="M12 12h.01" />
                  <path d="M16 12h.01" />
                </svg>
              </span>
            </div>
          </div>

          <div className={styles.teaserActions}>
            <button
              type="button"
              className={styles.teaserPrimaryBtn}
              onClick={() => openPanelTab("chat")}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              Chat with Solace
            </button>
            <button
              type="button"
              className={styles.teaserSecondaryBtn}
              onClick={() => openPanelTab("search")}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              Search
            </button>
          </div>
        </section>
      )}

      {view === "panel" && (
        <section
          className={styles.panel}
          role="dialog"
          aria-label="Solace travel assistant"
        >
          {/* Top bar: Home | Chat & Search tabs | Collapse */}
          <div className={styles.topBar}>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Reset conversation"
              onClick={handleResetHome}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
                <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </button>

            <div className={styles.tabs} role="tablist" aria-label="Assistant mode">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chat"}
                className={
                  activeTab === "chat"
                    ? `${styles.tab} ${styles.tabActive}`
                    : styles.tab
                }
                onClick={() => setActiveTab("chat")}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "search"}
                className={
                  activeTab === "search"
                    ? `${styles.tab} ${styles.tabActive}`
                    : styles.tab
                }
                onClick={() => setActiveTab("search")}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                Search
              </button>
            </div>

            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Minimize chat"
              onClick={() => setView("closed")}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>

          {/* Sub-header */}
          <div className={styles.subHeader}>
            <div className={styles.avatarWrap} aria-hidden="true">
              <div className={styles.avatarCircle}>
                <img src="/assets/icons/logo.webp" alt="" className={styles.logoImg} />
              </div>
              <span className={styles.statusDot} />
            </div>
            <div className={styles.subHeaderText}>
              <p className={styles.subTitle}>Questions? Chat with us.</p>
              <p className={styles.subNote}>Our team can also help</p>
            </div>
          </div>

          {activeTab === "chat" ? (
            <>
              <div ref={bodyRef} className={styles.body}>
                <span className={styles.dateLabel}>{todayLabel}</span>

                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <div key={msg.id} className={styles.msgRowUser}>
                      <div className={styles.bubbleUser}>{msg.text}</div>
                    </div>
                  ) : (
                    <div key={msg.id} className={styles.msgRowBot}>
                      <div className={styles.miniAvatar} aria-hidden="true">
                        <img src="/assets/icons/logo.webp" alt="" className={styles.logoImg} />
                      </div>
                      <div className={styles.botMsgStack}>
                        <div className={styles.bubbleBot}>{msg.text}</div>
                        {Array.isArray(msg.tours) && msg.tours.length > 0 && (
                          <div className={styles.tourResults}>
                            {msg.tours.map((tour) => (
                              <Link
                                key={tour.canonicalPath || tour.slug}
                                href={tour.canonicalPath}
                                className={styles.tourCardLink}
                                onClick={() => setView("closed")}
                              >
                                {tour.coverImage?.url ? (
                                  <img
                                    src={tour.coverImage.url}
                                    alt={tour.coverImage.alt || tour.title}
                                    className={styles.tourThumb}
                                  />
                                ) : (
                                  <span
                                    className={styles.tourThumbFallback}
                                    aria-hidden="true"
                                  >
                                    <svg
                                      width="18"
                                      height="18"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
                                    </svg>
                                  </span>
                                )}
                                <div className={styles.tourCardBody}>
                                  <span className={styles.tourCardTitle}>
                                    {tour.title}
                                  </span>
                                  <span className={styles.tourCardMeta}>
                                    {tour.destinationName}
                                    {tour.days
                                      ? ` · ${tour.days}D / ${tour.nights ?? Math.max(0, tour.days - 1)}N`
                                      : ""}
                                  </span>
                                </div>
                                <span
                                  className={styles.tourCardArrow}
                                  aria-hidden="true"
                                >
                                  →
                                </span>
                              </Link>
                            ))}
                            {msg.showViewAll && (
                              <Link
                                href="/tours"
                                className={styles.viewAllLink}
                                onClick={() => setView("closed")}
                              >
                                View all tours →
                              </Link>
                            )}
                          </div>
                        )}
                        {msg.offerBooking && !bookingState && (
                          <button
                            type="button"
                            className={styles.inlineActionBtn}
                            onClick={startBookingFlow}
                          >
                            Book a tour / Enquire →
                          </button>
                        )}
                        {msg.bookingSummary && (
                          <div className={styles.bookingSummaryCard}>
                            <span className={styles.bookingSummaryTitle}>
                              Tour Booking Enquiry
                            </span>
                            <ul className={styles.bookingSummaryList}>
                              <li>
                                <strong>Name:</strong> {msg.bookingSummary.data.name}
                              </li>
                              <li>
                                <strong>WhatsApp:</strong> {msg.bookingSummary.data.whatsapp}
                              </li>
                              <li>
                                <strong>Email:</strong> {msg.bookingSummary.data.email}
                              </li>
                              <li>
                                <strong>Destination:</strong> {msg.bookingSummary.data.destination}
                              </li>
                              <li>
                                <strong>Dates:</strong> {msg.bookingSummary.data.dates}
                              </li>
                              <li>
                                <strong>Travellers:</strong> {msg.bookingSummary.data.travellers}
                              </li>
                              <li>
                                <strong>Notes:</strong> {msg.bookingSummary.data.notes}
                              </li>
                            </ul>
                            {msg.bookingSummary.waHref ? (
                              <a
                                href={msg.bookingSummary.waHref}
                                target="_blank"
                                rel="noreferrer"
                                className={styles.whatsappActionBtn}
                              >
                                Send to WhatsApp ↗
                              </a>
                            ) : (
                              <p className={styles.bookingUnavailable}>
                                WhatsApp number is not configured yet.{" "}
                                <Link href="/tours" onClick={() => setView("closed")}>
                                  Submit via tour page →
                                </Link>
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                )}

                {isTyping && (
                  <div className={styles.msgRowBot} aria-live="polite" aria-label="Solace is typing">
                    <div className={styles.miniAvatar} aria-hidden="true">
                      <img src="/assets/icons/logo.webp" alt="" className={styles.logoImg} />
                    </div>
                    <div className={styles.typingBubble}>
                      <span className={styles.typingDot} />
                      <span className={styles.typingDot} />
                      <span className={styles.typingDot} />
                    </div>
                  </div>
                )}

                {messages.length <= 1 && !isTyping && (
                  <div
                    className={styles.suggestions}
                    aria-label="Suggested questions"
                  >
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className={styles.suggestionChip}
                        onClick={() => sendMessage(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.composerWrap}>
                <form className={styles.composerCard} onSubmit={handleSubmit}>
                  <input
                    type="text"
                    className={styles.input}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="How can I help you today?"
                    aria-label="How can I help you today?"
                  />
                  <div className={styles.composerBar}>
                    <button
                      type="submit"
                      className={styles.sendBtn}
                      disabled={!input.trim() || isTyping}
                      aria-label="Send message"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m5 12 7-7 7 7" />
                        <path d="M12 19V5" />
                      </svg>
                    </button>
                  </div>
                </form>

                <div className={styles.attribution}>
                  <span>Answers by</span>
                  <span className={styles.attrBadge} aria-hidden="true">
                    <img src="/assets/icons/logo.webp" alt="" className={styles.logoImg} />
                  </span>
                  <strong>Solace Tours</strong>
                </div>
              </div>
            </>
          ) : (
            <div className={styles.body}>
              <div className={styles.searchBox}>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#6b7280"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  className={styles.searchInput}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search destinations, tours, guides..."
                  aria-label="Search destinations, tours, and guides"
                  autoFocus
                />
              </div>

              {filteredLinks.length === 0 ? (
                <div className={styles.emptySearch}>
                  No matches found. Switch to <strong>Chat</strong> to ask our
                  team directly.
                </div>
              ) : (
                <div className={styles.searchList}>
                  {filteredLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={styles.searchItem}
                      onClick={() => setView("closed")}
                    >
                      <div>
                        <div>{item.title}</div>
                        <span className={styles.searchItemMeta}>
                          {item.subtitle}
                        </span>
                      </div>
                      <span aria-hidden="true">→</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <button
        type="button"
        className={
          isOpen ? `${styles.launcher} ${styles.launcherOpen}` : styles.launcher
        }
        aria-expanded={isOpen}
        aria-label={isOpen ? "Close travel assistant" : "Open travel assistant"}
        onClick={handleLauncherClick}
      >
        {isOpen ? (
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        ) : (
          <>
            <span className={styles.launcherEmblem} aria-hidden="true">
              <img
                src="/assets/icons/logo.webp"
                alt=""
                className={styles.logoImg}
              />
              <span className={styles.launcherPulse} />
            </span>
            <span className={styles.launcherText}>
              <span className={styles.launcherTitle}>Chat</span>
            </span>
          </>
        )}
      </button>
    </div>
  );
}
