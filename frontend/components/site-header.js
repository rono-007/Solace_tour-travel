"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Brand from "./brand";
import Icon from "./icon";
import SolaceEmblem from "./solace-emblem";
import BookingLink from "./booking-link";
import { computeLiquidHeaderPaths } from "./liquid-header-path";

const LIQUID_PAD_TOP = 32;

export default function SiteHeader({ types, number, appearance }) {
  const navItems = appearance?.navItems?.length
    ? appearance.navItems
    : [
        { id: "nav-home", label: "Home", href: "/", kind: "link" },
        { id: "nav-tours", label: "Tours", href: "/tours/domestic", kind: "tours-dropdown" },
        { id: "nav-flights", label: "Flights", href: "/flights", kind: "link" },
        { id: "nav-hotels", label: "Hotels", href: "/hotels", kind: "link" },
      ];
  const logoTextUrl = appearance?.logoTextUrl || "/assets/icons/logo-text.webp";
  const brandAlt = `${appearance?.brandName || "Solace Tours"} - ${appearance?.brandTagline || "Find Your Peace"}`;
  const [open, setOpen] = useState(false);
  const [toursOpen, setToursOpen] = useState(false);
  const header = useRef(null);
  const liquidLayer = useRef(null);
  const liquidSvg = useRef(null);
  const liquidFillPath = useRef(null);
  const liquidContourPath = useRef(null);
  const liquidTopPath = useRef(null);
  const button = useRef(null);
  const toursButton = useRef(null);
  const pathname = usePathname();
  const isHome = pathname === "/";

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
    const headerEl = header.current;
    if (!headerEl) return;

    if (!isHome) {
      headerEl.removeAttribute("data-liquid");
      headerEl.style.removeProperty("--merge");

      function updateCompactHeader() {
        headerEl.toggleAttribute("data-compact", window.scrollY > 72);
      }
      updateCompactHeader();
      window.addEventListener("scroll", updateCompactHeader, { passive: true });
      return () =>
        window.removeEventListener("scroll", updateCompactHeader);
    }

    headerEl.removeAttribute("data-compact");

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;
    const onMotionChange = (event) => {
      reduceMotion = event.matches;
    };
    motionQuery.addEventListener?.("change", onMotionChange);

    let width = 0;
    let height = 0;
    let padX = 48;
    let currentP = 0;
    let targetP = 0;
    let velocity = 0;
    let rafId = 0;
    let lastTime = 0;

    function getTargetProgress() {
      const range = window.innerWidth <= 650 ? 170 : 240;
      return Math.max(0, Math.min(1, window.scrollY / range));
    }

    function measure() {
      const rect = headerEl.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      padX = Math.min(
        36,
        Math.max(8, Math.floor((window.innerWidth - width) / 2) - 2),
      );
      const layer = liquidLayer.current;
      const svg = liquidSvg.current;
      if (layer && svg && width > 0 && height > 0) {
        layer.style.left = `-${padX}px`;
        layer.style.right = `-${padX}px`;
        layer.style.top = `-${LIQUID_PAD_TOP}px`;
        svg.setAttribute(
          "viewBox",
          `0 0 ${width + 2 * padX} ${height + LIQUID_PAD_TOP}`,
        );
      }
    }

    function renderFrame() {
      const clampedMerge = Math.max(0, Math.min(1, currentP));
      const bellySag = reduceMotion
        ? 0
        : Math.sin(Math.PI * clampedMerge) * 2.2 +
          Math.max(-2.5, Math.min(4.2, velocity * 1.4));

      const paths = computeLiquidHeaderPaths({
        width,
        height,
        padX,
        padTop: LIQUID_PAD_TOP,
        progress: clampedMerge,
        pullUp: 0,
        sag: bellySag,
      });
      if (!paths) return;

      headerEl.style.setProperty("--merge", clampedMerge.toFixed(4));
      headerEl.toggleAttribute("data-merged", clampedMerge > 0.02);

      if (liquidFillPath.current) {
        liquidFillPath.current.setAttribute("d", paths.fillPath);
        const fillAlpha = 0.98 + 0.02 * clampedMerge;
        liquidFillPath.current.setAttribute(
          "fill",
          `rgba(250, 249, 245, ${fillAlpha.toFixed(3)})`,
        );
      }
      if (liquidContourPath.current) {
        liquidContourPath.current.setAttribute("d", paths.contourPath);
      }
      if (liquidTopPath.current) {
        liquidTopPath.current.setAttribute("d", paths.topStrokePath);
        liquidTopPath.current.style.opacity = paths.topStrokeOpacity.toFixed(3);
      }
    }

    function step(now) {
      const dt = lastTime ? Math.min(0.032, (now - lastTime) / 1000) : 0.016;
      lastTime = now;

      if (reduceMotion) {
        currentP = targetP;
        velocity = 0;
      } else {
        const omega = 10.5;
        const zeta = 0.82;
        const accel =
          omega * omega * (targetP - currentP) - 2 * zeta * omega * velocity;
        velocity += accel * dt;
        currentP += velocity * dt;
      }

      renderFrame();

      const settled =
        Math.abs(targetP - currentP) < 0.0005 && Math.abs(velocity) < 0.001;

      if (settled) {
        currentP = targetP;
        velocity = 0;
        renderFrame();
        rafId = 0;
        lastTime = 0;
        return;
      }
      rafId = window.requestAnimationFrame(step);
    }

    function schedule() {
      targetP = getTargetProgress();
      if (reduceMotion) {
        currentP = targetP;
        velocity = 0;
        renderFrame();
        return;
      }
      if (!rafId) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(step);
      }
    }

    measure();
    targetP = getTargetProgress();
    currentP = targetP;
    renderFrame();
    headerEl.setAttribute("data-liquid", "true");

    const resizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            measure();
            renderFrame();
          })
        : null;
    resizeObserver?.observe(headerEl);

    function onResize() {
      measure();
      schedule();
    }

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      motionQuery.removeEventListener?.("change", onMotionChange);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
      headerEl.removeAttribute("data-liquid");
      headerEl.removeAttribute("data-merged");
      headerEl.style.removeProperty("--merge");
    };
  }, [isHome]);

  function closeAll() {
    setOpen(false);
    setToursOpen(false);
  }

  const isTours = pathname.startsWith("/tours");

  return (
    <header
      ref={header}
      className={isHome ? "home-header" : "inner-header"}
    >
      {isHome && (
        <div ref={liquidLayer} className="header-liquid-layer" aria-hidden="true">
          <svg
            ref={liquidSvg}
            className="header-liquid-svg"
            preserveAspectRatio="none"
          >
            <path ref={liquidFillPath} fill="rgba(250, 249, 245, 0.96)" />
            <path
              ref={liquidContourPath}
              fill="none"
              stroke="rgba(23, 61, 50, 0.16)"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              ref={liquidTopPath}
              fill="none"
              stroke="rgba(23, 61, 50, 0.16)"
              strokeWidth="1"
            />
          </svg>
        </div>
      )}
      <Brand appearance={appearance} />
      <Link
        href="/"
        className="header-mobile-brand"
        aria-label={brandAlt}
        onClick={closeAll}
      >
        <img
          src={logoTextUrl}
          alt={brandAlt}
        />
      </Link>
      <nav
        id="navigation"
        aria-label="Main navigation"
        className={open ? "open" : undefined}
      >
        {navItems.map((item) => {
          if (item.kind === "tours-dropdown") {
            return (
              <div className="nav-dropdown" key={item.id || item.label}>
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
                  <span>{item.label}</span>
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
                          <SolaceEmblem variant={type.slug} />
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
            );
          }

          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.id || item.href || item.label}
              href={item.href || "/"}
              className={isActive ? "nav-active" : undefined}
              onClick={closeAll}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <BookingLink
        number={number}
        className="btn topbook"
        label={appearance?.headerCtaLabel || "Plan via WhatsApp"}
        unavailableLabel={appearance?.headerUnavailableLabel || "WhatsApp unavailable"}
      />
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
