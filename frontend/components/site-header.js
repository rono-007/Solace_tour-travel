"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Brand from "./brand";
import Icon from "./icon";
import BookingLink from "./booking-link";

export default function SiteHeader({ types, number }) {
  const [open, setOpen] = useState(false);
  const header = useRef(null);
  const button = useRef(null);
  const pathname = usePathname();
  useEffect(() => {
    function dismiss(event) {
      if (event.type === "keydown" && event.key === "Escape") {
        setOpen(false);
        if (header.current.contains(document.activeElement))
          button.current.focus();
      } else if (
        event.type === "click" &&
        !header.current.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener("click", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("click", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  return (
    <header
      ref={header}
      className={pathname === "/" ? undefined : "inner-header"}
    >
      <Brand />
      <nav
        id="navigation"
        aria-label="Main navigation"
        className={open ? "open" : undefined}
      >
        <Link href="/" onClick={() => setOpen(false)}>
          Home
        </Link>
        {types.map((type) => (
          <Link
            key={type.slug}
            href={`/tours/${type.slug}`}
            onClick={() => setOpen(false)}
          >
            {type.label}
          </Link>
        ))}
        <Link href="/flights" onClick={() => setOpen(false)}>
          Flights
        </Link>
        <Link href="/hotels" onClick={() => setOpen(false)}>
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
