"use client";

import styles from "./admin.module.css";

export const SECTION_TYPE_OPTIONS = [
  { value: "hero", label: "Hero Banner" },
  { value: "richText", label: "Rich Text (Structured)" },
  { value: "imageText", label: "Image + Highlights" },
  { value: "destinationGrid", label: "Destination Grid (Catalogue)" },
  { value: "tourGrid", label: "Tour Categories / Spotlight Grid" },
  { value: "testimonials", label: "Testimonials" },
  { value: "faq", label: "FAQ Accordion" },
  { value: "gallery", label: "Photo Gallery" },
  { value: "statistics", label: "Numbered Steps / Statistics" },
  { value: "enquiryForm", label: "Enquiry Form (Validated)" },
  { value: "callToAction", label: "Call To Action Banner" },
];

export function createDefaultSection(type) {
  const id = `${type}-${Date.now()}`;
  const defaults = {
    hero: {
      eyebrow: "Editorial",
      heading: "New Hero Heading",
      subheading: "",
      handwrittenNote: "",
      primaryCtaLabel: "Explore packages",
      primaryCtaHref: "/#packages",
      secondaryCtaLabel: "",
      secondaryCtaHref: "",
      backLinkLabel: "← Back to home",
      backLinkHref: "/",
      backgroundImage: {
        mediaId: null,
        url: "/assets/alpine-lake.webp",
        alt: "Mountain vista",
        focalX: 0.5,
        focalY: 0.5,
      },
      variant: "editorial",
    },
    richText: {
      eyebrow: "",
      heading: "Story Section",
      align: "left",
      blocks: [
        {
          blockType: "paragraph",
          spans: [{ text: "Add formatted narrative content here.", bold: false, italic: false }],
        },
      ],
    },
    imageText: {
      eyebrow: "Highlights",
      heading: "Designed with Intention",
      lead: "",
      photoCaption: "",
      layout: "image-left",
      image: {
        mediaId: null,
        url: "/assets/coastal-walk.webp",
        alt: "Travellers walking a trail",
        focalX: 0.5,
        focalY: 0.5,
      },
      highlights: [
        { emblem: "compass", title: "Local Insight", description: "Tailored day-by-day pacing." },
      ],
      ctaLabel: "",
      ctaHref: "",
    },
    destinationGrid: {
      eyebrow: "Destinations",
      heading: "Featured Regions",
      note: "",
      emptyState: "No matching destinations right now.",
      destinationSlugs: [],
      showDurationFilter: true,
      clearFilterLabel: "View all packages",
    },
    tourGrid: {
      eyebrow: "Travel styles",
      heading: "Curated Collections",
      note: "",
      viewAllLabel: "Explore collection",
      viewAllHref: "/tours/domestic",
      emptyState: "No itineraries available right now.",
      mode: "categories",
      categorySlugs: [],
      packageSlugs: [],
      cards: [],
    },
    testimonials: {
      eyebrow: "Traveler notes",
      heading: "Words from recent journeys",
      autoScroll: true,
      items: [{ quote: "Calm and seamless planning.", author: "Aarav M.", trip: "Sikkim" }],
    },
    faq: {
      eyebrow: "Questions",
      heading: "Frequently asked questions",
      lead: "",
      items: [{ question: "Can trips be customized?", answer: "Yes, every itinerary adapts to your pace." }],
    },
    gallery: {
      eyebrow: "Gallery",
      heading: "Moments Along the Route",
      columns: 3,
      items: [
        {
          image: { mediaId: null, url: "/assets/alpine-lake.webp", alt: "Lake", focalX: 0.5, focalY: 0.5 },
          caption: "",
        },
      ],
    },
    statistics: {
      eyebrow: "How it works",
      heading: "Three Calm Steps",
      note: "",
      tone: "dark",
      items: [
        { metric: "01", tag: "Brief", emblem: "brief", title: "Share preferences", description: "Dates & pace." },
      ],
    },
    enquiryForm: {
      eyebrow: "Concierge",
      heading: "Plan your journey",
      lead: "Share your preferences for transparent pricing.",
      service: "tour",
      submitLabel: "Continue on WhatsApp",
      helperText: "Submissions are validated and routed safely by code.",
      footnote: "",
    },
    callToAction: {
      eyebrow: "",
      heading: "Have another destination in mind?",
      copy: "We’ll shape a custom route around your dates.",
      primaryCtaLabel: "Plan via WhatsApp",
      primaryCtaHref: "",
      secondaryCtaLabel: "Explore hotels",
      secondaryCtaHref: "/hotels",
    },
  };
  return { id, type, hidden: false, props: defaults[type] || {} };
}

export default function SectionEditor({ section, onChangeProps, onPickMedia }) {
  const props = section.props || {};
  const set = (key, val) => onChangeProps({ ...props, [key]: val });

  if (section.type === "hero") {
    return (
      <div className={styles.formGrid}>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Variant
            <select
              className={styles.select}
              value={props.variant || "editorial"}
              onChange={(e) => set("variant", e.target.value)}
            >
              <option value="home">home</option>
              <option value="service">service</option>
              <option value="editorial">editorial</option>
            </select>
          </label>
          <label className={styles.fieldLabel}>
            Eyebrow
            <input
              className={styles.input}
              value={props.eyebrow || ""}
              onChange={(e) => set("eyebrow", e.target.value)}
            />
          </label>
        </div>
        <label className={styles.fieldLabel}>
          Hero Heading
          <input
            className={styles.input}
            value={props.heading || ""}
            onChange={(e) => set("heading", e.target.value)}
          />
        </label>
        <label className={styles.fieldLabel}>
          Subheading
          <textarea
            className={styles.textarea}
            value={props.subheading || ""}
            onChange={(e) => set("subheading", e.target.value)}
          />
        </label>
        <label className={styles.fieldLabel}>
          Handwritten Note
          <textarea
            className={styles.textarea}
            rows={2}
            value={props.handwrittenNote || ""}
            onChange={(e) => set("handwrittenNote", e.target.value)}
          />
        </label>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Primary CTA Label
            <input
              className={styles.input}
              value={props.primaryCtaLabel || ""}
              onChange={(e) => set("primaryCtaLabel", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Primary CTA Link
            <input
              className={styles.input}
              value={props.primaryCtaHref || ""}
              onChange={(e) => set("primaryCtaHref", e.target.value)}
            />
          </label>
        </div>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Secondary CTA Label
            <input
              className={styles.input}
              value={props.secondaryCtaLabel || ""}
              onChange={(e) => set("secondaryCtaLabel", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Secondary CTA Link
            <input
              className={styles.input}
              value={props.secondaryCtaHref || ""}
              onChange={(e) => set("secondaryCtaHref", e.target.value)}
            />
          </label>
        </div>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Back Link Label
            <input
              className={styles.input}
              value={props.backLinkLabel || ""}
              onChange={(e) => set("backLinkLabel", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Back Link Href
            <input
              className={styles.input}
              value={props.backLinkHref || ""}
              onChange={(e) => set("backLinkHref", e.target.value)}
            />
          </label>
        </div>
        <div className={styles.card}>
          <strong>Background Image</strong>
          <div className={styles.btnRow} style={{ marginTop: 8 }}>
            <input
              className={styles.input}
              style={{ flex: 1 }}
              value={props.backgroundImage?.url || ""}
              onChange={(e) =>
                set("backgroundImage", { ...(props.backgroundImage || {}), url: e.target.value })
              }
            />
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() =>
                onPickMedia((media) =>
                  set("backgroundImage", {
                    mediaId: media.id,
                    url: media.url,
                    alt: media.alt || props.heading || "",
                    focalX: media.focalX ?? 0.5,
                    focalY: media.focalY ?? 0.5,
                  }),
                )
              }
            >
              Media Library
            </button>
          </div>
          <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
            Image Alt Text
            <input
              className={styles.input}
              value={props.backgroundImage?.alt || ""}
              onChange={(e) =>
                set("backgroundImage", { ...(props.backgroundImage || {}), alt: e.target.value })
              }
            />
          </label>
        </div>
      </div>
    );
  }

  if (section.type === "richText") {
    const blocks = Array.isArray(props.blocks) ? props.blocks : [];
    const setBlock = (idx, next) => {
      const copy = [...blocks];
      copy[idx] = next;
      set("blocks", copy);
    };
    return (
      <div className={styles.formGrid}>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Eyebrow
            <input
              className={styles.input}
              value={props.eyebrow || ""}
              onChange={(e) => set("eyebrow", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Alignment
            <select
              className={styles.select}
              value={props.align || "left"}
              onChange={(e) => set("align", e.target.value)}
            >
              <option value="left">left</option>
              <option value="center">center</option>
            </select>
          </label>
        </div>
        <label className={styles.fieldLabel}>
          Section Heading
          <input
            className={styles.input}
            value={props.heading || ""}
            onChange={(e) => set("heading", e.target.value)}
          />
        </label>
        <div className={styles.btnRow}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() =>
              set("blocks", [...blocks, { blockType: "paragraph", spans: [{ text: "", bold: false, italic: false }] }])
            }
          >
            + Paragraph
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() =>
              set("blocks", [...blocks, { blockType: "heading", level: "h3", text: "Subheading" }])
            }
          >
            + Heading
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() =>
              set("blocks", [...blocks, { blockType: "bulletList", items: ["List item"] }])
            }
          >
            + Bullet List
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() =>
              set("blocks", [...blocks, { blockType: "quote", text: "Quote text", attribution: "" }])
            }
          >
            + Quote
          </button>
        </div>
        {blocks.map((block, idx) => (
          <div key={idx} className={styles.card}>
            <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
              <strong>{block.blockType}</strong>
              <button
                type="button"
                className={styles.btnDanger}
                onClick={() => set("blocks", blocks.filter((_, i) => i !== idx))}
              >
                Remove
              </button>
            </div>
            {block.blockType === "heading" && (
              <div className={styles.row2}>
                <select
                  className={styles.select}
                  value={block.level || "h2"}
                  onChange={(e) => setBlock(idx, { ...block, level: e.target.value })}
                >
                  <option value="h2">h2</option>
                  <option value="h3">h3</option>
                  <option value="h4">h4</option>
                </select>
                <input
                  className={styles.input}
                  value={block.text || ""}
                  onChange={(e) => setBlock(idx, { ...block, text: e.target.value })}
                />
              </div>
            )}
            {block.blockType === "bulletList" && (
              <textarea
                className={styles.textarea}
                value={(block.items || []).join("\n")}
                onChange={(e) =>
                  setBlock(idx, {
                    ...block,
                    items: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                  })
                }
              />
            )}
            {block.blockType === "quote" && (
              <div className={styles.formGrid}>
                <textarea
                  className={styles.textarea}
                  value={block.text || ""}
                  onChange={(e) => setBlock(idx, { ...block, text: e.target.value })}
                />
                <input
                  className={styles.input}
                  placeholder="Attribution"
                  value={block.attribution || ""}
                  onChange={(e) => setBlock(idx, { ...block, attribution: e.target.value })}
                />
              </div>
            )}
            {block.blockType === "paragraph" && (
              <div className={styles.formGrid}>
                {(block.spans || []).map((sp, sIdx) => (
                  <div key={sIdx} className={styles.card}>
                    <textarea
                      className={styles.textarea}
                      rows={2}
                      value={sp.text || ""}
                      onChange={(e) => {
                        const spans = [...(block.spans || [])];
                        spans[sIdx] = { ...sp, text: e.target.value };
                        setBlock(idx, { ...block, spans });
                      }}
                    />
                    <div className={styles.btnRow} style={{ marginTop: 6 }}>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={Boolean(sp.bold)}
                          onChange={(e) => {
                            const spans = [...(block.spans || [])];
                            spans[sIdx] = { ...sp, bold: e.target.checked };
                            setBlock(idx, { ...block, spans });
                          }}
                        />
                        Bold
                      </label>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={Boolean(sp.italic)}
                          onChange={(e) => {
                            const spans = [...(block.spans || [])];
                            spans[sIdx] = { ...sp, italic: e.target.checked };
                            setBlock(idx, { ...block, spans });
                          }}
                        />
                        Italic
                      </label>
                      <input
                        className={styles.input}
                        style={{ flex: 1 }}
                        placeholder="Optional link href (/tours/... or https://...)"
                        value={sp.href || ""}
                        onChange={(e) => {
                          const spans = [...(block.spans || [])];
                          spans[sIdx] = { ...sp, href: e.target.value || undefined };
                          setBlock(idx, { ...block, spans });
                        }}
                      />
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() =>
                    setBlock(idx, {
                      ...block,
                      spans: [...(block.spans || []), { text: " ", bold: false, italic: false }],
                    })
                  }
                >
                  + Add text span
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (section.type === "faq" || section.type === "testimonials") {
    const items = Array.isArray(props.items) ? props.items : [];
    const isFaq = section.type === "faq";
    return (
      <div className={styles.formGrid}>
        <label className={styles.fieldLabel}>
          Eyebrow
          <input
            className={styles.input}
            value={props.eyebrow || ""}
            onChange={(e) => set("eyebrow", e.target.value)}
          />
        </label>
        <label className={styles.fieldLabel}>
          Heading
          <input
            className={styles.input}
            value={props.heading || ""}
            onChange={(e) => set("heading", e.target.value)}
          />
        </label>
        {isFaq && (
          <label className={styles.fieldLabel}>
            Lead
            <input
              className={styles.input}
              value={props.lead || ""}
              onChange={(e) => set("lead", e.target.value)}
            />
          </label>
        )}
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() =>
            set(
              "items",
              isFaq
                ? [...items, { question: "Question", answer: "Answer" }]
                : [...items, { quote: "Quote", author: "Guest", trip: "Destination" }],
            )
          }
        >
          + Add Item
        </button>
        {items.map((item, idx) => (
          <div key={idx} className={styles.card}>
            <div className={styles.panelHeader} style={{ marginBottom: 6 }}>
              <strong>Item #{idx + 1}</strong>
              <button
                type="button"
                className={styles.btnDanger}
                onClick={() => set("items", items.filter((_, i) => i !== idx))}
              >
                Remove
              </button>
            </div>
            {isFaq ? (
              <div className={styles.formGrid}>
                <input
                  className={styles.input}
                  value={item.question || ""}
                  placeholder="Question"
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, question: e.target.value };
                    set("items", next);
                  }}
                />
                <textarea
                  className={styles.textarea}
                  value={item.answer || ""}
                  placeholder="Answer"
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, answer: e.target.value };
                    set("items", next);
                  }}
                />
              </div>
            ) : (
              <div className={styles.formGrid}>
                <textarea
                  className={styles.textarea}
                  value={item.quote || ""}
                  placeholder="Quote"
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, quote: e.target.value };
                    set("items", next);
                  }}
                />
                <div className={styles.row2}>
                  <input
                    className={styles.input}
                    value={item.author || ""}
                    placeholder="Author"
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...item, author: e.target.value };
                      set("items", next);
                    }}
                  />
                  <input
                    className={styles.input}
                    value={item.trip || ""}
                    placeholder="Trip"
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...item, trip: e.target.value };
                      set("items", next);
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (section.type === "gallery") {
    const items = Array.isArray(props.items) ? props.items : [];
    return (
      <div className={styles.formGrid}>
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Heading
            <input
              className={styles.input}
              value={props.heading || ""}
              onChange={(e) => set("heading", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Columns
            <select
              className={styles.select}
              value={props.columns || 3}
              onChange={(e) => set("columns", Number(e.target.value))}
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </select>
          </label>
        </div>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() =>
            onPickMedia((media) =>
              set("items", [
                ...items,
                {
                  image: {
                    mediaId: media.id,
                    url: media.url,
                    alt: media.alt || "",
                    focalX: media.focalX ?? 0.5,
                    focalY: media.focalY ?? 0.5,
                  },
                  caption: media.alt || "",
                },
              ]),
            )
          }
        >
          + Pick Photo From Library
        </button>
        {items.map((item, idx) => (
          <div key={idx} className={styles.row3}>
            <img
              src={item.image?.url}
              alt={item.image?.alt || ""}
              style={{ width: 80, height: 60, objectFit: "cover", borderRadius: 6 }}
            />
            <input
              className={styles.input}
              value={item.caption || ""}
              placeholder="Caption"
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...item, caption: e.target.value };
                set("items", next);
              }}
            />
            <button
              type="button"
              className={styles.btnDanger}
              onClick={() => set("items", items.filter((_, i) => i !== idx))}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    );
  }

  // Generic structured editor covering imageText, destinationGrid, tourGrid, statistics, enquiryForm, callToAction
  return (
    <div className={styles.formGrid}>
      {"eyebrow" in props || section.type !== "richText" ? (
        <label className={styles.fieldLabel}>
          Eyebrow
          <input
            className={styles.input}
            value={props.eyebrow || ""}
            onChange={(e) => set("eyebrow", e.target.value)}
          />
        </label>
      ) : null}
      <label className={styles.fieldLabel}>
        Heading
        <input
          className={styles.input}
          value={props.heading || ""}
          onChange={(e) => set("heading", e.target.value)}
        />
      </label>

      {"subheading" in props && (
        <label className={styles.fieldLabel}>
          Subheading
          <textarea
            className={styles.textarea}
            value={props.subheading || ""}
            onChange={(e) => set("subheading", e.target.value)}
          />
        </label>
      )}
      {"lead" in props && (
        <label className={styles.fieldLabel}>
          Lead Copy
          <textarea
            className={styles.textarea}
            value={props.lead || ""}
            onChange={(e) => set("lead", e.target.value)}
          />
        </label>
      )}
      {"copy" in props && (
        <label className={styles.fieldLabel}>
          Body Copy
          <textarea
            className={styles.textarea}
            value={props.copy || ""}
            onChange={(e) => set("copy", e.target.value)}
          />
        </label>
      )}
      {"note" in props && (
        <label className={styles.fieldLabel}>
          Side Note
          <input
            className={styles.input}
            value={props.note || ""}
            onChange={(e) => set("note", e.target.value)}
          />
        </label>
      )}
      {section.type === "enquiryForm" && (
        <>
          <div className={styles.row2}>
            <label className={styles.fieldLabel}>
              Form Service Mode (validation enforced in code)
              <select
                className={styles.select}
                value={props.service || "tour"}
                onChange={(e) => set("service", e.target.value)}
              >
                <option value="tour">tour</option>
                <option value="flight">flight</option>
                <option value="hotel">hotel</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Submit Button Label
              <input
                className={styles.input}
                value={props.submitLabel || ""}
                onChange={(e) => set("submitLabel", e.target.value)}
              />
            </label>
          </div>
          <label className={styles.fieldLabel}>
            Helper Text
            <input
              className={styles.input}
              value={props.helperText || ""}
              onChange={(e) => set("helperText", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Footnote
            <input
              className={styles.input}
              value={props.footnote || ""}
              onChange={(e) => set("footnote", e.target.value)}
            />
          </label>
        </>
      )}
      {section.type === "callToAction" && (
        <div className={styles.row2}>
          <label className={styles.fieldLabel}>
            Primary CTA Label
            <input
              className={styles.input}
              value={props.primaryCtaLabel || ""}
              onChange={(e) => set("primaryCtaLabel", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Primary CTA Link (leave empty for WhatsApp)
            <input
              className={styles.input}
              value={props.primaryCtaHref || ""}
              onChange={(e) => set("primaryCtaHref", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Secondary CTA Label
            <input
              className={styles.input}
              value={props.secondaryCtaLabel || ""}
              onChange={(e) => set("secondaryCtaLabel", e.target.value)}
            />
          </label>
          <label className={styles.fieldLabel}>
            Secondary CTA Link
            <input
              className={styles.input}
              value={props.secondaryCtaHref || ""}
              onChange={(e) => set("secondaryCtaHref", e.target.value)}
            />
          </label>
        </div>
      )}
      {(section.type === "imageText" || section.type === "callToAction") && (
        <div className={styles.card}>
          <strong>Image & Photo Caption</strong>
          <div className={styles.btnRow} style={{ marginTop: 8 }}>
            <input
              className={styles.input}
              style={{ flex: 1 }}
              value={props.image?.url || props.backgroundImage?.url || ""}
              onChange={(e) =>
                set(section.type === "imageText" ? "image" : "backgroundImage", {
                  ...((section.type === "imageText" ? props.image : props.backgroundImage) || {}),
                  url: e.target.value,
                })
              }
            />
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() =>
                onPickMedia((media) =>
                  set(section.type === "imageText" ? "image" : "backgroundImage", {
                    mediaId: media.id,
                    url: media.url,
                    alt: media.alt || "",
                    focalX: media.focalX ?? 0.5,
                    focalY: media.focalY ?? 0.5,
                  }),
                )
              }
            >
              Media Library
            </button>
          </div>
          {section.type === "imageText" && (
            <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
              Photo Caption
              <input
                className={styles.input}
                value={props.photoCaption || ""}
                onChange={(e) => set("photoCaption", e.target.value)}
              />
            </label>
          )}
        </div>
      )}
      {section.type === "destinationGrid" && (
        <label className={styles.fieldLabel}>
          Filter Destination Slugs (comma separated, blank = all published)
          <input
            className={styles.input}
            value={(props.destinationSlugs || []).join(", ")}
            onChange={(e) =>
              set(
                "destinationSlugs",
                e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              )
            }
          />
        </label>
      )}
      {Array.isArray(props.highlights) && (
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
            <strong>Highlights ({props.highlights.length})</strong>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() =>
                set("highlights", [
                  ...props.highlights,
                  { emblem: "compass", title: "Highlight", description: "Description" },
                ])
              }
            >
              + Add
            </button>
          </div>
          {props.highlights.map((h, idx) => (
            <div key={idx} className={styles.row3} style={{ marginBottom: 8 }}>
              <input
                className={styles.input}
                value={h.title}
                onChange={(e) => {
                  const next = [...props.highlights];
                  next[idx] = { ...h, title: e.target.value };
                  set("highlights", next);
                }}
              />
              <input
                className={styles.input}
                value={h.description}
                onChange={(e) => {
                  const next = [...props.highlights];
                  next[idx] = { ...h, description: e.target.value };
                  set("highlights", next);
                }}
              />
              <button
                type="button"
                className={styles.btnDanger}
                onClick={() =>
                  set(
                    "highlights",
                    props.highlights.filter((_, i) => i !== idx),
                  )
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      {section.type === "statistics" && Array.isArray(props.items) && (
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 8 }}>
            <strong>Steps / Metrics ({props.items.length})</strong>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() =>
                set("items", [
                  ...props.items,
                  { metric: `0${props.items.length + 1}`, tag: "Step", emblem: "compass", title: "New Step", description: "Details." },
                ])
              }
            >
              + Add Step
            </button>
          </div>
          {props.items.map((item, idx) => (
            <div key={idx} className={styles.formGrid} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid #e7ebe4" }}>
              <div className={styles.row3}>
                <input
                  className={styles.input}
                  value={item.metric}
                  placeholder="01"
                  onChange={(e) => {
                    const next = [...props.items];
                    next[idx] = { ...item, metric: e.target.value };
                    set("items", next);
                  }}
                />
                <input
                  className={styles.input}
                  value={item.tag || ""}
                  placeholder="Tag"
                  onChange={(e) => {
                    const next = [...props.items];
                    next[idx] = { ...item, tag: e.target.value };
                    set("items", next);
                  }}
                />
                <input
                  className={styles.input}
                  value={item.title}
                  placeholder="Title"
                  onChange={(e) => {
                    const next = [...props.items];
                    next[idx] = { ...item, title: e.target.value };
                    set("items", next);
                  }}
                />
              </div>
              <div className={styles.btnRow}>
                <input
                  className={styles.input}
                  style={{ flex: 1 }}
                  value={item.description}
                  onChange={(e) => {
                    const next = [...props.items];
                    next[idx] = { ...item, description: e.target.value };
                    set("items", next);
                  }}
                />
                <button
                  type="button"
                  className={styles.btnDanger}
                  onClick={() =>
                    set(
                      "items",
                      props.items.filter((_, i) => i !== idx),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
