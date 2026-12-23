"use client";

import Link from "next/link";
import { useState } from "react";
import Media from "../../components/media";
import Icon from "../../components/icon";
import SolaceEmblem from "../../components/solace-emblem";
import PhilosophyEmblem from "../../components/philosophy-emblem";
import BookingLink from "../../components/booking-link";
import EnquiryForm from "../enquiries/enquiry-form";

function renderFormattedSpans(spans = []) {
  return spans.map((span, idx) => {
    let node = span.text || "";
    if (span.bold) node = <strong key={`b-${idx}`}>{node}</strong>;
    if (span.italic) node = <em key={`i-${idx}`}>{node}</em>;
    if (span.href) {
      const isExternal = /^https?:\/\//i.test(span.href);
      return isExternal ? (
        <a key={idx} href={span.href} target="_blank" rel="noreferrer" className="cms-inline-link">
          {node}
        </a>
      ) : (
        <Link key={idx} href={span.href} className="cms-inline-link">
          {node}
        </Link>
      );
    }
    return <span key={idx}>{node}</span>;
  });
}

function HeroSection({ props, agencyNumber, compactPreview = false }) {
  const isHome = props.variant === "home";
  const heroBgUrl = props.backgroundImage?.url || "/assets/alpine-lake.webp";
  const heroImgAlt = props.backgroundImage?.alt || props.heading || "";

  if (isHome) {
    return (
      <section
        className="hero"
        style={{
          "--hero-bg-url": `url(${JSON.stringify(heroBgUrl).slice(1, -1)})`,
        }}
      >
        <div className="wrap hero-inner">
          <div className="heroText">
            {props.eyebrow && (
              <p className="eyebrow">
                <em />
                {props.eyebrow}
              </p>
            )}
            <h1>{props.heading}</h1>
            {props.subheading && <p className="intro">{props.subheading}</p>}
            {props.primaryCtaLabel && (
              <div className="hero-actions">
                {props.primaryCtaHref ? (
                  <Link className="btn" href={props.primaryCtaHref}>
                    {props.primaryCtaLabel} <Icon name="arrow-up-right" />
                  </Link>
                ) : (
                  <BookingLink number={agencyNumber} />
                )}
              </div>
            )}
          </div>
          {props.handwrittenNote && (
            <p className="note" aria-hidden="true">
              {props.handwrittenNote.split("\n").map((line, i) => (
                <span key={i}>
                  {i > 0 && <br />}
                  {line}
                </span>
              ))}
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className="cms-editorial-hero"
      style={{
        position: "relative",
        overflow: "hidden",
        ...(compactPreview
          ? {
              minHeight: "200px",
              display: "flex",
              alignItems: "flex-end",
              padding: "24px 20px",
              background: "#14362c",
              color: "#faf9f5",
            }
          : {}),
      }}
    >
      {props.backgroundImage?.url && (
        <div
          className="cms-editorial-hero-bg"
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, zIndex: 0 }}
        >
          <Media
            image={{ url: heroBgUrl, alt: heroImgAlt, ...props.backgroundImage }}
            sizes="100vw"
          />
          <div
            className="cms-editorial-hero-scrim"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(120deg, rgba(16, 44, 34, 0.86), rgba(16, 44, 34, 0.56))",
            }}
          />
        </div>
      )}
      <div
        className="wrap cms-editorial-hero-inner"
        style={{ position: "relative", zIndex: 1, width: "100%" }}
      >
        {props.backLinkLabel && (
          <Link className="cms-back-link" href={props.backLinkHref || "/"}>
            {props.backLinkLabel}
          </Link>
        )}
        {props.eyebrow && (
          <p className="eyebrow">
            <em />
            {props.eyebrow}
          </p>
        )}
        <h1>{props.heading}</h1>
        {props.subheading && <p className="cms-hero-sub">{props.subheading}</p>}
        {(props.primaryCtaLabel || props.secondaryCtaLabel) && (
          <div className="cta-actions">
            {props.primaryCtaLabel && (
              <Link className="btn" href={props.primaryCtaHref || "/#packages"}>
                {props.primaryCtaLabel}
              </Link>
            )}
            {props.secondaryCtaLabel && (
              <Link
                className="btn secondary"
                href={props.secondaryCtaHref || "/"}
              >
                {props.secondaryCtaLabel}
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function RichTextSection({ props }) {
  return (
    <section
      className={`cms-richtext wrap ${props.align === "center" ? "cms-align-center" : ""}`}
    >
      {props.eyebrow && (
        <p className="eyebrow">
          <em />
          {props.eyebrow}
        </p>
      )}
      {props.heading && <h2>{props.heading}</h2>}
      <div className="cms-richtext-body">
        {(props.blocks || []).map((block, idx) => {
          if (block.blockType === "heading") {
            const Tag = block.level || "h2";
            return <Tag key={idx}>{block.text}</Tag>;
          }
          if (block.blockType === "bulletList") {
            return (
              <ul key={idx} className="cms-rich-list">
                {(block.items || []).map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            );
          }
          if (block.blockType === "quote") {
            return (
              <blockquote key={idx} className="cms-rich-quote">
                <p>“{block.text}”</p>
                {block.attribution && <cite>— {block.attribution}</cite>}
              </blockquote>
            );
          }
          return <p key={idx}>{renderFormattedSpans(block.spans)}</p>;
        })}
      </div>
    </section>
  );
}

function ImageTextSection({ props }) {
  const isRight = props.layout === "image-right";
  return (
    <section className="philosophy-section wrap">
      <div className={`philosophy-grid ${isRight ? "cms-grid-reverse" : ""}`}>
        {props.image?.url && (
          <div className="philosophy-media">
            <div
              className="philosophy-photo"
              style={{
                position: "relative",
                aspectRatio: "4 / 3",
                overflow: "hidden",
                borderRadius: "12px",
              }}
            >
              <Media
                image={props.image}
                sizes="(max-width: 900px) 92vw, 520px"
              />
              {props.photoCaption && (
                <p className="philosophy-note">{props.photoCaption}</p>
              )}
            </div>
          </div>
        )}
        <div className="philosophy-content">
          {props.eyebrow && (
            <p className="eyebrow">
              <em />
              {props.eyebrow}
            </p>
          )}
          <h2>{props.heading}</h2>
          {props.lead && <p className="philosophy-lead">{props.lead}</p>}
          {Array.isArray(props.highlights) && props.highlights.length > 0 && (
            <div className="philosophy-list">
              {props.highlights.map((item, idx) => (
                <div key={`${item.title}-${idx}`} className="philosophy-item">
                  <PhilosophyEmblem variant={item.emblem || "compass"} />
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              ))}
            </div>
          )}
          {props.ctaLabel && (
            <div style={{ marginTop: "24px" }}>
              <Link className="btn" href={props.ctaHref || "/#packages"}>
                {props.ctaLabel} <Icon name="arrow-up-right" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function DestinationGridSection({ props, places = [] }) {
  const slugSet = props.destinationSlugs?.length
    ? new Set(props.destinationSlugs)
    : null;
  const filtered = slugSet
    ? places.filter((p) => slugSet.has(p.slug))
    : places;

  return (
    <section className="collection wrap">
      {props.eyebrow && (
        <p className="eyebrow">
          <em />
          {props.eyebrow}
        </p>
      )}
      <div className="heading">
        <h2>{props.heading}</h2>
        {props.note && <span className="cms-section-note">{props.note}</span>}
      </div>
      {filtered.length === 0 ? (
        <p>{props.emptyState || "No destinations are currently published."}</p>
      ) : (
        <div className="cards">
          {filtered.map((item) => {
            const pillText =
              item.planCount > 1
                ? `${item.planCount} tours`
                : item.durations?.length === 1
                  ? `${item.durations[0]}D / ${Math.max(0, item.durations[0] - 1)}N`
                  : item.planCount === 1
                    ? "1 tour"
                    : "";
            return (
            <Link
              className="card"
              key={`${item.type}-${item.slug}`}
              href={`/tours/${item.type || "international"}/${item.slug}`}
            >
              <span
                className="photo"
                style={{
                  position: "relative",
                  display: "block",
                  aspectRatio: "4 / 3",
                  overflow: "hidden",
                  borderRadius: "10px",
                }}
              >
                <Media
                  image={item.coverImage}
                  sizes="(max-width: 480px) 88vw, (max-width: 1050px) 44vw, 295px"
                />
                {pillText && <span className="card-pill">{pillText}</span>}
              </span>
              <strong>
                {item.name}
                <b aria-hidden="true">
                  <Icon name="arrow-up-right" />
                </b>
              </strong>
              {item.planCount !== undefined && (
                <span className="package-facts">
                  {item.planCount} {item.planCount === 1 ? "itinerary" : "itineraries"}
                  {item.durations?.length > 0 && ` · ${item.durations.join(" or ")} days`}
                </span>
              )}
              <small>{item.summary}</small>
            </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function TourGridSection({ props, types = [] }) {
  if (props.mode === "spotlight" && Array.isArray(props.cards)) {
    return (
      <section className="spotlight-section wrap">
        <div className="section-head">
          {props.eyebrow && (
            <p className="eyebrow">
              <em />
              {props.eyebrow}
            </p>
          )}
          <h2>{props.heading}</h2>
        </div>
        <div className="spotlight-grid">
          {props.cards.map((card, idx) => (
            <Link
              key={`${card.title}-${idx}`}
              href={card.href || "/#packages"}
              className={`spotlight-card ${card.tone === "dark" ? "spotlight-dark" : "spotlight-light"}`}
              style={{
                position: "relative",
                display: "block",
                overflow: "hidden",
                isolation: "isolate",
                minHeight: "180px",
                padding: "18px",
                borderRadius: "12px",
                background: "#14362c",
                color: "#faf9f5",
              }}
            >
              {card.image?.url && (
                <img
                  className="scene"
                  src={card.image.url}
                  alt={card.image.alt || card.title}
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", zIndex: -2 }}
                />
              )}
              <div className="spotlight-meta">
                <span className="spotlight-badge">
                  <SolaceEmblem variant={card.emblem || "compass"} tone="dark" />
                  <span>{card.badge}</span>
                </span>
                <Icon name="arrow-up-right" />
              </div>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              <span className="spotlight-link">
                {card.ctaLabel} <Icon name="arrow-right" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    );
  }

  const slugFilter = props.categorySlugs?.length ? new Set(props.categorySlugs) : null;
  const visibleTypes = slugFilter ? types.filter((t) => slugFilter.has(t.slug)) : types;

  return (
    <section className="journeys">
      <div className="wrap">
        <div className="journeys-head">
          <div>
            {props.eyebrow && (
              <p className="eyebrow">
                <em />
                {props.eyebrow}
              </p>
            )}
            <h2>{props.heading}</h2>
          </div>
          {props.note && <p className="journeys-note">{props.note}</p>}
        </div>
        <div className="journeyGrid">
          {visibleTypes.map((type) => (
            <Link
              key={type.slug}
              className="journey-card"
              href={`/tours/${type.slug}`}
            >
              <div className="journey-top">
                <span className="journey-icon">
                  <SolaceEmblem variant={type.slug} />
                </span>
              </div>
              <div className="journey-body">
                <strong>{type.label}</strong>
                <small>{type.caption}</small>
              </div>
              <span className="journey-cta">
                {props.viewAllLabel || "Explore collection"} <Icon name="arrow-up-right" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function TestimonialsSection({ props }) {
  const items = props.items || [];
  if (!items.length) return null;
  return (
    <section className="testimonials-section">
      <div className="wrap">
        {props.eyebrow && (
          <p className="eyebrow">
            <em />
            {props.eyebrow}
          </p>
        )}
        <h2>{props.heading}</h2>
      </div>
      <div className="wrap cms-testimonials-grid">
        {items.map((item, idx) => (
          <blockquote key={idx} className="testimonial-card">
            <p className="testimonial-quote">“{item.quote}”</p>
            <footer>
              <strong>{item.author}</strong>
              <span>{item.trip}</span>
            </footer>
          </blockquote>
        ))}
      </div>
    </section>
  );
}

function FaqSection({ props }) {
  const items = props.items || [];
  return (
    <section className="cms-faq wrap">
      {props.eyebrow && (
        <p className="eyebrow">
          <em />
          {props.eyebrow}
        </p>
      )}
      <h2>{props.heading}</h2>
      {props.lead && <p className="cms-faq-lead">{props.lead}</p>}
      <div className="cms-faq-list">
        {items.map((item, idx) => (
          <details key={idx} className="cms-faq-item">
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function GallerySection({ props }) {
  const cols = props.columns || 3;
  return (
    <section className="cms-gallery wrap">
      {props.eyebrow && (
        <p className="eyebrow">
          <em />
          {props.eyebrow}
        </p>
      )}
      <h2>{props.heading}</h2>
      <div className="cms-gallery-grid" style={{ "--cms-cols": cols }}>
        {(props.items || []).map((item, idx) => (
          <figure key={idx} className="cms-gallery-card">
            <div
              className="cms-gallery-media"
              style={{
                position: "relative",
                aspectRatio: "4 / 3",
                overflow: "hidden",
                borderRadius: "10px",
              }}
            >
              <Media
                image={item.image}
                sizes="(max-width: 760px) 92vw, 420px"
              />
            </div>
            {item.caption && <figcaption>{item.caption}</figcaption>}
          </figure>
        ))}
      </div>
    </section>
  );
}

function StatisticsSection({ props }) {
  const [active, setActive] = useState(0);
  const items = props.items || [];
  const isLight = props.tone === "light";

  return (
    <section className={`process-section ${isLight ? "cms-stats-light" : ""}`}>
      <div className="wrap">
        <div className="process-head">
          <div>
            {props.eyebrow && (
              <p className="eyebrow">
                <em />
                {props.eyebrow}
              </p>
            )}
            <h2>{props.heading}</h2>
          </div>
          {props.note && <p className="process-note">{props.note}</p>}
        </div>
        <ol className="process-rail">
          {items.map((item, index) => (
            <li
              key={`${item.metric}-${index}`}
              className={active === index ? "process-stop is-active" : "process-stop"}
            >
              <button
                type="button"
                className="process-stop-btn"
                onClick={() => setActive(index)}
                onMouseEnter={() => setActive(index)}
                aria-current={active === index ? "step" : undefined}
              >
                <span className="process-marker-row">
                  <span className="process-marker">
                    <span>{item.metric}</span>
                  </span>
                </span>
                <span className="process-stop-meta">
                  <SolaceEmblem
                    variant={item.emblem || "compass"}
                    tone={isLight ? "light" : "dark"}
                  />
                  <span>{item.tag}</span>
                </span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function EnquiryFormSection({ props, agencyNumber, copy }) {
  return (
    <section className="cms-enquiry-section wrap">
      <div className="cms-enquiry-card">
        {props.eyebrow && (
          <p className="eyebrow">
            <em />
            {props.eyebrow}
          </p>
        )}
        <h2>{props.heading}</h2>
        {props.lead && <p className="cms-enquiry-lead">{props.lead}</p>}
        <EnquiryForm
          service={props.service || "tour"}
          agencyNumber={agencyNumber}
          submitLabel={props.submitLabel}
          copy={copy?.forms}
        />
        {props.helperText && <p className="cms-enquiry-helper">{props.helperText}</p>}
        {props.footnote && <p className="cms-enquiry-footnote">{props.footnote}</p>}
      </div>
    </section>
  );
}

function CallToActionSection({ props, agencyNumber }) {
  return (
    <section
      className="cta-banner"
      style={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        padding: "28px 22px",
        borderRadius: "12px",
        background: "#14362c",
        color: "#faf9f5",
      }}
    >
      {props.backgroundImage?.url && (
        <div
          className="cta-banner-bg"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: -2,
          }}
        >
          <Media image={props.backgroundImage} sizes="100vw" />
        </div>
      )}
      <div className="wrap">
        {props.eyebrow && (
          <p className="eyebrow">
            <em />
            {props.eyebrow}
          </p>
        )}
        <h2>{props.heading}</h2>
        {props.copy && <p className="cta-copy">{props.copy}</p>}
        <div className="cta-actions">
          {props.primaryCtaHref ? (
            <Link className="btn" href={props.primaryCtaHref}>
              {props.primaryCtaLabel || "Explore packages"}
            </Link>
          ) : (
            <BookingLink
              number={agencyNumber}
              label={props.primaryCtaLabel || "Plan via WhatsApp"}
            />
          )}
          {props.secondaryCtaLabel && (
            <Link
              className="btn cta-secondary"
              href={props.secondaryCtaHref || "/#packages"}
            >
              {props.secondaryCtaLabel} <Icon name="arrow-up-right" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export default function SectionRenderer({
  sections = [],
  places = [],
  types = [],
  agencyNumber = "",
  copy = null,
  compactPreview = false,
}) {
  return (
    <>
      {sections
        .filter((s) => s && !s.hidden)
        .map((section) => {
          const props = section.props || {};
          switch (section.type) {
            case "hero":
              return (
                <HeroSection
                  key={section.id}
                  props={props}
                  agencyNumber={agencyNumber}
                  compactPreview={compactPreview}
                />
              );
            case "richText":
              return <RichTextSection key={section.id} props={props} />;
            case "imageText":
              return <ImageTextSection key={section.id} props={props} />;
            case "destinationGrid":
              return (
                <DestinationGridSection
                  key={section.id}
                  props={props}
                  places={places}
                />
              );
            case "tourGrid":
              return (
                <TourGridSection
                  key={section.id}
                  props={props}
                  types={types}
                />
              );
            case "testimonials":
              return <TestimonialsSection key={section.id} props={props} />;
            case "faq":
              return <FaqSection key={section.id} props={props} />;
            case "gallery":
              return <GallerySection key={section.id} props={props} />;
            case "statistics":
              return <StatisticsSection key={section.id} props={props} />;
            case "enquiryForm":
              return (
                <EnquiryFormSection
                  key={section.id}
                  props={props}
                  agencyNumber={agencyNumber}
                  copy={copy}
                />
              );
            case "callToAction":
              return (
                <CallToActionSection
                  key={section.id}
                  props={props}
                  agencyNumber={agencyNumber}
                />
              );
            default:
              return null;
          }
        })}
    </>
  );
}
