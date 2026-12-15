"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Brand from "./brand";
import Icon from "./icon";
import BookingLink from "./booking-link";

export default function SiteHeader({ types, number }) {
  const [open, setOpen] = useState(false);
  const [toursOpen, setToursOpen] = useState(false);
  const header = useRef(null);
  const button = useRef(null);
  const toursButton = useRef(null);
  const pathname = usePathname();

  useEffect(() => {
    function dismiss(event) {
      if (event.type === "keydown" && event.key === "Escape") {
        if (toursOpen) {
          setToursOpen(false);
          toursButton.current?.focus();
          return;
        }
        setOpen(false);
        if (header.current?.contains(document.activeElement)) {
          button.current?.focus();
        }
      } else if (
        event.type === "click" &&
        !header.current?.contains(event.target)
      ) {
        setOpen(false);
        setToursOpen(false);
      }
    }
    document.addEventListener("click", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("click", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [toursOpen]);

  useEffect(() => {
    function updateHeader() {
      header.current?.toggleAttribute("data-compact", window.scrollY > 72);
    }
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  function closeAll() {
    setOpen(false);
    setToursOpen(false);
  }

  const isTours = pathname.startsWith("/tours");

  return (
    <header
      ref={header}
      className={pathname === "/" ? undefined : "inner-header"}
    >
      <Brand showText={false} />
      <nav
        id="navigation"
        aria-label="Main navigation"
        className={open ? "open" : undefined}
      >
        <Link
          href="/"
          className={pathname === "/" ? "nav-active" : undefined}
          onClick={closeAll}
        >
          Home
        </Link>

        <div className="nav-dropdown">
          <button
            ref={toursButton}
            type="button"
            className={
              isTours
                ? "nav-dropdown-trigger nav-active"
                : "nav-dropdown-trigger"
            }
            aria-expanded={toursOpen}
            aria-haspopup="true"
            onClick={() => setToursOpen((prev) => !prev)}
          >
            <span>Tours</span>
            <Icon name="chevron-down" />
          </button>
          {toursOpen && (
            <div className="nav-dropdown-menu" role="menu">
              {types.map((type) => (
                <Link
                  key={type.slug}
                  href={`/tours/${type.slug}`}
                  role="menuitem"
                  className={
                    pathname.startsWith(`/tours/${type.slug}`)
                      ? "nav-sub-active"
                      : undefined
                  }
                  onClick={closeAll}
                >
                  <span className="nav-sub-icon">
                    <Icon name={type.icon || "compass"} />
                  </span>
                  <span className="nav-sub-text">
                    <strong>{type.label}</strong>
                    {type.caption && <small>{type.caption}</small>}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <Link
          href="/flights"
          className={pathname === "/flights" ? "nav-active" : undefined}
          onClick={closeAll}
        >
          Flights
        </Link>
        <Link
          href="/hotels"
          className={pathname === "/hotels" ? "nav-active" : undefined}
          onClick={closeAll}
        >
          Hotels
        </Link>
      </nav>
      <BookingLink number={number} className="btn topbook" />
      <button
        ref={button}
        className="menu"
        aria-label="Toggle navigation"
        aria-expanded={open}
        aria-controls="navigation"
        onClick={() => setOpen(!open)}
      >
        <Icon name="menu" />
      </button>
    </header>
  );
}
