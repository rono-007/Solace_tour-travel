"use client";

import styles from "./live-preview.module.css";

function safeImageUrl(image, fallback = "/assets/alpine-lake.webp") {
  const url = image?.url || "";
  if (
    url.startsWith("/assets/") ||
    url.startsWith("/api/v1/media/") ||
    url.startsWith("/api/admin/media/") ||
    /^https?:\/\//i.test(url)
  ) {
    return url;
  }
  return fallback;
}

function focalPos(image) {
  const x = (image?.focalX ?? 0.5) * 100;
  const y = (image?.focalY ?? 0.5) * 100;
  return `${x}% ${y}%`;
}

function renderSpans(spans = []) {
  return spans.map((span, idx) => {
    let node = span.text || "";
    if (span.bold) node = <strong key={`b-${idx}`}>{node}</strong>;
    if (span.italic) node = <em key={`i-${idx}`}>{node}</em>;
    if (span.href) {
      return (
        <span key={idx} style={{ textDecoration: "underline", color: "#173d32" }}>
          {node}
        </span>
      );
    }
    return <span key={idx}>{node}</span>;
  });
}

function PreviewSection({ section, destinations, categories }) {
  const props = section.props || {};

  switch (section.type) {
    case "hero": {
      const bgUrl = safeImageUrl(props.backgroundImage, "/assets/alpine-lake.webp");
      return (
        <div className={styles.hero}>
          <img
            className={styles.heroBg}
            src={bgUrl}
            alt={props.backgroundImage?.alt || props.heading || "Hero"}
            style={{ objectPosition: focalPos(props.backgroundImage) }}
          />
          <div className={styles.heroScrim} aria-hidden="true" />
          <div className={styles.heroInner}>
            {props.backLinkLabel && (
              <span className={styles.backLink}>{props.backLinkLabel}</span>
            )}
            {props.eyebrow && (
              <p className={`${styles.eyebrow} ${styles.eyebrowLight}`}>
                {props.eyebrow}
              </p>
            )}
            <h1 className={styles.heroTitle}>{props.heading || "Untitled Hero"}</h1>
            {props.subheading && <p className={styles.heroSub}>{props.subheading}</p>}
            {props.handwrittenNote && (
              <p className={styles.heroNote}>{props.handwrittenNote}</p>
            )}
            {(props.primaryCtaLabel || props.secondaryCtaLabel) && (
              <div className={styles.ctaRow}>
                {props.primaryCtaLabel && (
                  <span className={styles.btnPrimary}>{props.primaryCtaLabel}</span>
                )}
                {props.secondaryCtaLabel && (
                  <span className={styles.btnGhostLight}>{props.secondaryCtaLabel}</span>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    case "richText": {
      return (
        <div
          className={styles.block}
          style={{ textAlign: props.align === "center" ? "center" : "left" }}
        >
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          {props.heading && <h2 className={styles.h2}>{props.heading}</h2>}
          <div className={styles.richBody}>
            {(props.blocks || []).map((block, idx) => {
              if (block.blockType === "heading") {
                const Tag = block.level || "h3";
                return <Tag key={idx}>{block.text}</Tag>;
              }
              if (block.blockType === "bulletList") {
                return (
                  <ul key={idx}>
                    {(block.items || []).map((it, j) => (
                      <li key={j}>{it}</li>
                    ))}
                  </ul>
                );
              }
              if (block.blockType === "quote") {
                return (
                  <blockquote key={idx} className={styles.richQuote}>
                    “{block.text}”
                    {block.attribution && <div>— {block.attribution}</div>}
                  </blockquote>
                );
              }
              return <p key={idx}>{renderSpans(block.spans)}</p>;
            })}
          </div>
        </div>
      );
    }

    case "imageText": {
      const hasImage = Boolean(props.image?.url);
      return (
        <div className={styles.block}>
          <div
            className={`${styles.split} ${
              hasImage && props.layout === "image-right" ? styles.splitReverse : ""
            }`}
            style={!hasImage ? { gridTemplateColumns: "1fr" } : undefined}
          >
            {hasImage && (
              <div className={styles.mediaBox}>
                <img
                  src={safeImageUrl(props.image, "/assets/coastal-walk.webp")}
                  alt={props.image?.alt || props.heading || ""}
                  style={{ objectPosition: focalPos(props.image) }}
                />
                {props.photoCaption && (
                  <span className={styles.mediaCaption}>{props.photoCaption}</span>
                )}
              </div>
            )}
            <div style={{ display: "grid", gap: 8 }}>
              {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
              <h2 className={styles.h2}>{props.heading}</h2>
              {props.lead && <p className={styles.lead}>{props.lead}</p>}
              {Array.isArray(props.highlights) && props.highlights.length > 0 && (
                <div className={styles.highlightList}>
                  {props.highlights.map((h, idx) => (
                    <div key={idx} className={styles.highlightItem}>
                      <strong>{h.title}</strong>
                      <p>{h.description}</p>
                    </div>
                  ))}
                </div>
              )}
              {props.ctaLabel && (
                <div style={{ marginTop: 4 }}>
                  <span className={styles.btnPrimaryDark}>{props.ctaLabel}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    case "destinationGrid": {
      const filterSet = props.destinationSlugs?.length
        ? new Set(props.destinationSlugs)
        : null;
      const items = filterSet
        ? destinations.filter((d) => filterSet.has(d.slug))
        : destinations;

      return (
        <div className={styles.block}>
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          <div className={styles.headRow}>
            <h2 className={styles.h2}>{props.heading}</h2>
            {props.clearFilterLabel && (
              <span className={styles.noteText}>{props.clearFilterLabel} ↗</span>
            )}
          </div>
          {items.length === 0 ? (
            <p className={styles.lead}>
              {props.emptyState || "No destinations matched."}
            </p>
          ) : (
            <div className={styles.cardGrid}>
              {items.slice(0, 6).map((item) => (
                <div key={item.id || item.slug} className={styles.card}>
                  <img
                    className={styles.cardImg}
                    src={safeImageUrl(item.coverImage, "/assets/alpine-lake.webp")}
                    alt={item.name}
                  />
                  <div className={styles.cardBody}>
                    <strong>{item.name}</strong>
                    <small>{item.summary}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    case "tourGrid": {
      if (props.mode === "spotlight" && Array.isArray(props.cards)) {
        return (
          <div className={styles.block}>
            {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
            <h2 className={styles.h2}>{props.heading}</h2>
            <div className={styles.spotlightGrid}>
              {props.cards.map((card, idx) => (
                <div key={idx} className={styles.spotlightCard}>
                  {card.image?.url && (
                    <img src={safeImageUrl(card.image)} alt={card.image.alt || card.title} />
                  )}
                  <div className={styles.spotlightScrim} aria-hidden="true" />
                  <div className={styles.spotlightContent}>
                    <span className={styles.spotlightBadge}>{card.badge}</span>
                    <h3>{card.title}</h3>
                    <p>{card.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      const filterSet = props.categorySlugs?.length
        ? new Set(props.categorySlugs)
        : null;
      const items = filterSet
        ? categories.filter((c) => filterSet.has(c.slug))
        : categories;

      return (
        <div className={`${styles.block} ${styles.blockMuted}`}>
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          <div className={styles.headRow}>
            <h2 className={styles.h2}>{props.heading}</h2>
            {props.note && <span className={styles.noteText}>{props.note}</span>}
          </div>
          {items.length === 0 ? (
            <p className={styles.lead}>
              {props.emptyState || "No tour categories available."}
            </p>
          ) : (
            <div className={styles.cardGrid}>
              {items.map((cat) => (
                <div key={cat.id || cat.slug} className={styles.card}>
                  <div className={styles.cardBody}>
                    <strong>{cat.label}</strong>
                    <small>{cat.caption || `/${cat.slug}`}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    case "testimonials": {
      return (
        <div className={styles.block}>
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          <h2 className={styles.h2}>{props.heading}</h2>
          <div className={styles.quoteGrid}>
            {(props.items || []).map((item, idx) => (
              <blockquote key={idx} className={styles.quoteCard}>
                <p>“{item.quote}”</p>
                <footer>
                  <strong>{item.author}</strong> · {item.trip}
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      );
    }

    case "faq": {
      return (
        <div className={`${styles.block} ${styles.blockMuted}`}>
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          <h2 className={styles.h2}>{props.heading}</h2>
          {props.lead && <p className={styles.lead}>{props.lead}</p>}
          <div className={styles.faqList}>
            {(props.items || []).map((item, idx) => (
              <div key={idx} className={styles.faqItem}>
                <strong>{item.question}</strong>
                <p>{item.answer}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "gallery": {
      const cols = Math.min(4, Math.max(2, Number(props.columns || 3)));
      return (
        <div className={styles.block}>
          {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
          <h2 className={styles.h2}>{props.heading}</h2>
          <div
            className={styles.galleryGrid}
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {(props.items || []).map((item, idx) => (
              <figure key={idx} className={styles.galleryItem}>
                <img
                  src={safeImageUrl(item.image)}
                  alt={item.image?.alt || item.caption || ""}
                  style={{ objectPosition: focalPos(item.image) }}
                />
                {item.caption && <figcaption>{item.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      );
    }

    case "statistics": {
      const isDark = props.tone !== "light";
      return (
        <div
          className={`${styles.block} ${
            isDark ? styles.blockDark : styles.blockMuted
          }`}
        >
          {props.eyebrow && (
            <p className={`${styles.eyebrow} ${isDark ? styles.eyebrowLight : ""}`}>
              {props.eyebrow}
            </p>
          )}
          <div className={styles.headRow}>
            <h2 className={styles.h2}>{props.heading}</h2>
            {props.note && <span className={styles.noteText} style={isDark ? { color: "rgba(250,249,245,0.75)" } : undefined}>{props.note}</span>}
          </div>
          <div className={styles.stepGrid}>
            {(props.items || []).map((item, idx) => (
              <div key={idx} className={styles.stepCard}>
                <span className={styles.stepMetric}>{item.metric}</span>
                <strong>{item.title}</strong>
                <p>{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "enquiryForm": {
      return (
        <div className={`${styles.block} ${styles.blockMuted}`}>
          <div className={styles.enquiryStub}>
            {props.eyebrow && <p className={styles.eyebrow}>{props.eyebrow}</p>}
            <h2 className={styles.h2}>{props.heading}</h2>
            {props.lead && <p className={styles.lead}>{props.lead}</p>}
            <div className={styles.stubFields}>
              <div className={styles.stubInput}>Full name</div>
              <div className={styles.stubInput}>
                {props.service === "flight"
                  ? "Origin → Destination"
                  : props.service === "hotel"
                    ? "Destination / city"
                    : "Preferred dates"}
              </div>
            </div>
            <div>
              <span className={styles.btnPrimaryDark}>
                {props.submitLabel || "Continue on WhatsApp"}
              </span>
            </div>
            {props.helperText && <small className={styles.noteText}>{props.helperText}</small>}
          </div>
        </div>
      );
    }

    case "callToAction": {
      return (
        <div className={styles.hero} style={{ minHeight: 190 }}>
          <img
            className={styles.heroBg}
            src={safeImageUrl(props.backgroundImage, "/assets/sunset.webp")}
            alt={props.backgroundImage?.alt || props.heading || ""}
            style={{ objectPosition: focalPos(props.backgroundImage) }}
          />
          <div className={styles.heroScrim} aria-hidden="true" />
          <div className={styles.heroInner}>
            {props.eyebrow && (
              <p className={`${styles.eyebrow} ${styles.eyebrowLight}`}>
                {props.eyebrow}
              </p>
            )}
            <h2 className={styles.heroTitle}>{props.heading}</h2>
            {props.copy && <p className={styles.heroSub}>{props.copy}</p>}
            <div className={styles.ctaRow}>
              {props.primaryCtaLabel && (
                <span className={styles.btnPrimary}>{props.primaryCtaLabel}</span>
              )}
              {props.secondaryCtaLabel && (
                <span className={styles.btnGhostLight}>{props.secondaryCtaLabel}</span>
              )}
            </div>
          </div>
        </div>
      );
    }

    default:
      return (
        <div className={styles.block}>
          <p className={styles.lead}>Section type: {section.type}</p>
        </div>
      );
  }
}

export default function LiveSectionPreview({
  sections = [],
  activeIndex = 0,
  onSelectSection,
  destinations = [],
  categories = [],
}) {
  if (!sections.length) {
    return (
      <div className={styles.block}>
        <p className={styles.lead}>No sections yet. Add a section to preview it live.</p>
      </div>
    );
  }

  return (
    <div className={styles.canvas}>
      {sections.map((section, idx) => {
        const isSelected = idx === activeIndex;
        const isHidden = Boolean(section.hidden);
        return (
          <div
            key={section.id || idx}
            role="button"
            tabIndex={0}
            className={`${styles.sectionWrap} ${
              isSelected ? styles.sectionSelected : ""
            } ${isHidden ? styles.sectionHidden : ""}`}
            onClick={() => onSelectSection?.(idx)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectSection?.(idx);
              }
            }}
            aria-label={`Select section ${idx + 1}: ${section.type}`}
          >
            <span className={styles.sectionTag}>
              {idx + 1}. {section.type}
              {isHidden ? " (hidden)" : ""}
            </span>
            <PreviewSection
              section={section}
              destinations={destinations}
              categories={categories}
            />
          </div>
        );
      })}
    </div>
  );
}
