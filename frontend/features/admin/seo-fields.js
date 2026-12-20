"use client";

import styles from "./admin.module.css";

export const EMPTY_SEO = {
  h1: "",
  seoTitle: "",
  metaDescription: "",
  canonicalUrl: "",
  ogTitle: "",
  ogDescription: "",
  ogImageMediaId: null,
  ogImageUrl: "",
  noindex: false,
  nofollow: false,
  includeInSitemap: true,
};

export default function SeoFieldsEditor({
  value = {},
  onChange,
  onPickOgImage,
  showStructuredData = false,
}) {
  const seo = { ...EMPTY_SEO, ...(value || {}) };
  const sd = seo.structuredData || {
    schemaType: "WebPage",
    organizationName: "Solace Tours and Travels",
    areaServed: "",
    priceRange: "",
    telephone: "",
    sameAs: [],
  };

  function updateField(field, nextVal) {
    onChange({ ...seo, [field]: nextVal });
  }

  function updateSd(field, nextVal) {
    onChange({
      ...seo,
      structuredData: { ...sd, [field]: nextVal },
    });
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.row2}>
        <label className={styles.fieldLabel}>
          On-page H1 Heading
          <input
            className={styles.input}
            value={seo.h1 || ""}
            maxLength={180}
            onChange={(e) => updateField("h1", e.target.value)}
            placeholder="Displayed headline (can differ from SEO title)"
          />
        </label>
        <label className={styles.fieldLabel}>
          SEO Meta Title
          <input
            className={styles.input}
            value={seo.seoTitle || ""}
            maxLength={160}
            onChange={(e) => updateField("seoTitle", e.target.value)}
            placeholder="Search engine title"
          />
        </label>
      </div>

      <label className={styles.fieldLabel}>
        Meta Description
        <textarea
          className={styles.textarea}
          value={seo.metaDescription || ""}
          maxLength={320}
          onChange={(e) => updateField("metaDescription", e.target.value)}
          placeholder="Concise summary for search snippets (max 320 chars)"
        />
      </label>

      <label className={styles.fieldLabel}>
        Canonical URL (relative /path or full https:// URL)
        <input
          className={styles.input}
          value={seo.canonicalUrl || ""}
          maxLength={400}
          onChange={(e) => updateField("canonicalUrl", e.target.value)}
          placeholder="/tours/honeymoon/sikkim/sikkim-escape"
        />
      </label>

      <div className={styles.row2}>
        <label className={styles.fieldLabel}>
          Open Graph Title
          <input
            className={styles.input}
            value={seo.ogTitle || ""}
            maxLength={160}
            onChange={(e) => updateField("ogTitle", e.target.value)}
          />
        </label>
        <label className={styles.fieldLabel}>
          Open Graph Image URL
          <div className={styles.btnRow}>
            <input
              className={styles.input}
              style={{ flex: 1 }}
              value={seo.ogImageUrl || ""}
              maxLength={400}
              onChange={(e) => updateField("ogImageUrl", e.target.value)}
              placeholder="/assets/... or /api/v1/media/..."
            />
            {onPickOgImage && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={onPickOgImage}
              >
                Pick
              </button>
            )}
          </div>
        </label>
      </div>

      <label className={styles.fieldLabel}>
        Open Graph Description
        <textarea
          className={styles.textarea}
          value={seo.ogDescription || ""}
          maxLength={320}
          onChange={(e) => updateField("ogDescription", e.target.value)}
        />
      </label>

      <div className={styles.row3}>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={Boolean(seo.noindex)}
            onChange={(e) => updateField("noindex", e.target.checked)}
          />
          noindex
        </label>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={Boolean(seo.nofollow)}
            onChange={(e) => updateField("nofollow", e.target.checked)}
          />
          nofollow
        </label>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={seo.includeInSitemap !== false}
            onChange={(e) => updateField("includeInSitemap", e.target.checked)}
          />
          Include in sitemap.xml
        </label>
      </div>

      {showStructuredData && (
        <div className={styles.card}>
          <h3>Structured Data (Validated JSON-LD Schema)</h3>
          <div className={styles.row2}>
            <label className={styles.fieldLabel}>
              Schema.org Type
              <select
                className={styles.select}
                value={sd.schemaType || "WebPage"}
                onChange={(e) => updateSd("schemaType", e.target.value)}
              >
                <option value="WebPage">WebPage</option>
                <option value="TravelAgency">TravelAgency</option>
                <option value="TouristTrip">TouristTrip</option>
                <option value="FAQPage">FAQPage</option>
                <option value="CollectionPage">CollectionPage</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Organization Name
              <input
                className={styles.input}
                value={sd.organizationName || ""}
                onChange={(e) => updateSd("organizationName", e.target.value)}
              />
            </label>
          </div>
          <div className={styles.row3} style={{ marginTop: 10 }}>
            <label className={styles.fieldLabel}>
              Area Served
              <input
                className={styles.input}
                value={sd.areaServed || ""}
                onChange={(e) => updateSd("areaServed", e.target.value)}
                placeholder="India & International"
              />
            </label>
            <label className={styles.fieldLabel}>
              Price Range
              <input
                className={styles.input}
                value={sd.priceRange || ""}
                onChange={(e) => updateSd("priceRange", e.target.value)}
                placeholder="$$"
              />
            </label>
            <label className={styles.fieldLabel}>
              Telephone
              <input
                className={styles.input}
                value={sd.telephone || ""}
                onChange={(e) => updateSd("telephone", e.target.value)}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
