"use client";

import { useState } from "react";
import {
  DEFAULT_SITE_ORIGIN,
  resolveEffectiveMetadata,
} from "../../lib/seo-metadata";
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

function FieldHeader({
  label,
  inherited,
  inheritedNote,
  canClear,
  onClear,
  disabled,
  countText,
}) {
  return (
    <span className={styles.seoFieldHeader}>
      <span>{label}</span>
      <span className={styles.seoFieldMeta}>
        {countText && <span className={styles.seoCharCount}>{countText}</span>}
        {inherited !== undefined && (
          <span className={inherited ? styles.badge : styles.badgeDraft}>
            {inherited ? inheritedNote || "Inherited" : "Override"}
          </span>
        )}
        {canClear && !disabled && (
          <button
            type="button"
            className={styles.linkResetBtn}
            onClick={onClear}
          >
            Restore default
          </button>
        )}
      </span>
    </span>
  );
}

export default function SeoFieldsEditor({
  value = {},
  onChange,
  onPickOgImage,
  showStructuredData = false,
  fallback = null,
  siteUrl = DEFAULT_SITE_ORIGIN,
  recordStatus = "published",
  entityLabel = "Page",
  visibleH1 = "",
  readOnly = false,
}) {
  const [searchOpen, setSearchOpen] = useState(true);
  const [socialOpen, setSocialOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const seo = { ...EMPTY_SEO, ...(value || {}) };
  const sd = seo.structuredData || {
    schemaType: "WebPage",
    organizationName: "Solace Tours and Travels",
    areaServed: "",
    priceRange: "",
    telephone: "",
    sameAs: [],
  };

  const resolved = resolveEffectiveMetadata({
    seo,
    fallback: fallback || {},
    siteUrl,
    status: recordStatus,
  });

  const effectiveVisibleH1 =
    visibleH1 ||
    fallback?.visibleH1 ||
    (entityLabel === "Tour"
      ? "Defined by Tour Title"
      : "Defined by Page Hero Heading");

  function updateField(field, nextVal) {
    if (readOnly) return;
    onChange({ ...seo, [field]: nextVal });
  }

  function updateSd(field, nextVal) {
    if (readOnly) return;
    onChange({
      ...seo,
      structuredData: { ...sd, [field]: nextVal },
    });
  }

  function clearOgImage() {
    if (readOnly) return;
    onChange({ ...seo, ogImageMediaId: null, ogImageUrl: "" });
  }

  return (
    <div className={styles.formGrid}>
      {/* Section 1: Search appearance (Open by default) */}
      <section className={styles.seoSection}>
        <button
          type="button"
          className={styles.seoSectionToggle}
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen((v) => !v)}
        >
          <div>
            <strong>Search appearance</strong>
            <small className={styles.panelSub}>
              Search title, meta description, snippet preview & visible heading context
            </small>
          </div>
          <span className={styles.seoToggleChevron} aria-hidden="true">
            {searchOpen ? "▾" : "▸"}
          </span>
        </button>

        {searchOpen && (
          <div className={styles.seoSectionBody}>
            <div className={styles.h1Callout}>
              <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                <small className={styles.snippetEyebrow} style={{ marginBottom: 0 }}>
                  Visible Page Heading (H1)
                </small>
                <span className={styles.badge}>Shown to visitors</span>
              </div>
              <strong className={styles.h1CalloutValue}>{effectiveVisibleH1}</strong>
              <small className={styles.panelSub}>
                Visitors read the H1 heading on the live {entityLabel.toLowerCase()}. Search Title below controls the browser tab and search result headline independently.
              </small>
            </div>

            <div>
              <div className={styles.snippetHeaderRow}>
                <small className={styles.snippetEyebrow} style={{ marginBottom: 0 }}>
                  Search Result Preview ({resolved.origin})
                </small>
                <span
                  className={
                    resolved.noindex ? styles.badgeWarn : styles.badgeLive
                  }
                >
                  {resolved.noindex ? "Hidden from search" : "Visible in search"}
                </span>
              </div>
              <div className={styles.snippetBox}>
                <div className={styles.snippetUrl}>{resolved.canonicalResolvedUrl}</div>
                <div className={styles.snippetTitle}>{resolved.title}</div>
                <div className={styles.snippetDesc}>{resolved.description}</div>
              </div>
              <small className={styles.panelSub} style={{ display: "block", marginTop: 6 }}>
                Search engines generate snippets dynamically and may rewrite titles or descriptions to match a visitor&apos;s query.
              </small>
            </div>

            <label className={styles.fieldLabel}>
              <FieldHeader
                label="Search Title (SEO Title)"
                inherited={!seo.seoTitle}
                inheritedNote="Inherited"
                canClear={Boolean(seo.seoTitle)}
                onClear={() => updateField("seoTitle", "")}
                disabled={readOnly}
                countText={`${resolved.title.length} chars`}
              />
              <input
                className={styles.input}
                value={seo.seoTitle || ""}
                maxLength={160}
                readOnly={readOnly}
                onChange={(e) => updateField("seoTitle", e.target.value)}
                placeholder={fallback?.title || "Leave blank to inherit default title"}
              />
              {fallback?.title && !seo.seoTitle && (
                <small className={styles.panelSub}>
                  Inheriting default: {fallback.title}
                </small>
              )}
            </label>

            <label className={styles.fieldLabel}>
              <FieldHeader
                label="Meta Description"
                inherited={!seo.metaDescription}
                inheritedNote="Inherited"
                canClear={Boolean(seo.metaDescription)}
                onClear={() => updateField("metaDescription", "")}
                disabled={readOnly}
                countText={`${resolved.description.length} chars`}
              />
              <textarea
                className={styles.textarea}
                rows={3}
                value={seo.metaDescription || ""}
                maxLength={320}
                readOnly={readOnly}
                onChange={(e) => updateField("metaDescription", e.target.value)}
                placeholder={
                  fallback?.description ||
                  "Leave blank to inherit default summary (recommended 120–160 chars)"
                }
              />
              {fallback?.description && !seo.metaDescription && (
                <small className={styles.panelSub}>
                  Inheriting default: {fallback.description}
                </small>
              )}
            </label>
          </div>
        )}
      </section>

      {/* Section 2: Social sharing */}
      <section className={styles.seoSection}>
        <button
          type="button"
          className={styles.seoSectionToggle}
          aria-expanded={socialOpen}
          onClick={() => setSocialOpen((v) => !v)}
        >
          <div>
            <strong>Social sharing</strong>
            <small className={styles.panelSub}>
              Open Graph title, description & sharing image preview
              {seo.ogTitle || seo.ogDescription || seo.ogImageUrl
                ? " · Custom overrides active"
                : " · Inheriting from Search appearance"}
            </small>
          </div>
          <span className={styles.seoToggleChevron} aria-hidden="true">
            {socialOpen ? "▾" : "▸"}
          </span>
        </button>

        {socialOpen && (
          <div className={styles.seoSectionBody}>
            <div className={styles.socialPreviewCard}>
              <div className={styles.socialPreviewMedia}>
                <img
                  src={resolved.ogImagePreviewSrc}
                  alt={resolved.ogTitle || "Social card preview"}
                />
              </div>
              <div className={styles.socialPreviewText}>
                <small className={styles.snippetUrl}>{resolved.origin.replace(/^https?:\/\//, "")}</small>
                <strong>{resolved.ogTitle}</strong>
                <p>{resolved.ogDescription}</p>
                <small className={styles.panelSub} style={{ wordBreak: "break-all" }}>
                  Image URL: {resolved.ogImageResolvedUrl}
                </small>
              </div>
            </div>

            <div className={styles.row2}>
              <label className={styles.fieldLabel}>
                <FieldHeader
                  label="Social Title (Open Graph)"
                  inherited={!seo.ogTitle}
                  inheritedNote={`Uses ${resolved.ogTitleFallbackSource}`}
                  canClear={Boolean(seo.ogTitle)}
                  onClear={() => updateField("ogTitle", "")}
                  disabled={readOnly}
                />
                <input
                  className={styles.input}
                  value={seo.ogTitle || ""}
                  maxLength={160}
                  readOnly={readOnly}
                  onChange={(e) => updateField("ogTitle", e.target.value)}
                  placeholder={resolved.title}
                />
              </label>

              <label className={styles.fieldLabel}>
                <FieldHeader
                  label="Social Image URL"
                  inherited={!seo.ogImageUrl}
                  inheritedNote="Inherited"
                  canClear={Boolean(seo.ogImageUrl || seo.ogImageMediaId)}
                  onClear={clearOgImage}
                  disabled={readOnly}
                />
                <div className={styles.btnRow}>
                  <input
                    className={styles.input}
                    style={{ flex: 1 }}
                    value={seo.ogImageUrl || ""}
                    maxLength={400}
                    readOnly={readOnly}
                    onChange={(e) => updateField("ogImageUrl", e.target.value)}
                    placeholder={fallback?.ogImageUrl || "/assets/alpine-lake.webp"}
                  />
                  {onPickOgImage && !readOnly && (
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
              <FieldHeader
                label="Social Description (Open Graph)"
                inherited={!seo.ogDescription}
                inheritedNote={`Uses ${resolved.ogDescriptionFallbackSource}`}
                canClear={Boolean(seo.ogDescription)}
                onClear={() => updateField("ogDescription", "")}
                disabled={readOnly}
              />
              <textarea
                className={styles.textarea}
                rows={2}
                value={seo.ogDescription || ""}
                maxLength={320}
                readOnly={readOnly}
                onChange={(e) => updateField("ogDescription", e.target.value)}
                placeholder={resolved.description}
              />
            </label>
          </div>
        )}
      </section>

      {/* Section 3: Advanced (Collapsed by default) */}
      <section className={styles.seoSection}>
        <button
          type="button"
          className={styles.seoSectionToggle}
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <div>
            <strong>Advanced</strong>
            <small className={styles.panelSub}>
              Canonical URL, search visibility, sitemap, H1 override &amp; structured data
            </small>
          </div>
          <span className={styles.seoToggleChevron} aria-hidden="true">
            {advancedOpen ? "▾" : "▸"}
          </span>
        </button>

        {advancedOpen && (
          <div className={styles.seoSectionBody}>
            <label className={styles.fieldLabel}>
              <FieldHeader
                label="Canonical URL (relative /path or full https:// URL)"
                inherited={!seo.canonicalUrl}
                inheritedNote="Default route"
                canClear={Boolean(seo.canonicalUrl)}
                onClear={() => updateField("canonicalUrl", "")}
                disabled={readOnly}
              />
              <input
                className={styles.input}
                value={seo.canonicalUrl || ""}
                maxLength={400}
                readOnly={readOnly}
                onChange={(e) => updateField("canonicalUrl", e.target.value)}
                placeholder={fallback?.canonical || "/tours/honeymoon/sikkim/sikkim-escape"}
              />
              <small className={styles.panelSub}>
                Resolved canonical tag: <code>{resolved.canonicalResolvedUrl}</code>
                {resolved.canonicalIsAbsolute ? " (absolute override)" : ""}
              </small>
            </label>

            <div className={styles.secondaryCard}>
              <div className={styles.row2}>
                <label className={styles.fieldLabel}>
                  Search visibility
                  <select
                    className={styles.select}
                    disabled={readOnly}
                    value={seo.noindex ? "noindex" : "index"}
                    onChange={(e) => updateField("noindex", e.target.value === "noindex")}
                  >
                    <option value="index">Visible in search (Allow indexing)</option>
                    <option value="noindex">Hide from search (noindex)</option>
                  </select>
                </label>

                <label className={styles.fieldLabel}>
                  Link following
                  <select
                    className={styles.select}
                    disabled={readOnly}
                    value={seo.nofollow ? "nofollow" : "follow"}
                    onChange={(e) => updateField("nofollow", e.target.value === "nofollow")}
                  >
                    <option value="follow">Follow outbound links (follow)</option>
                    <option value="nofollow">Do not follow links (nofollow)</option>
                  </select>
                </label>
              </div>

              <div className={styles.btnRow} style={{ justifyContent: "space-between", marginTop: 10 }}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    disabled={readOnly || Boolean(seo.noindex)}
                    checked={!seo.noindex && seo.includeInSitemap !== false}
                    onChange={(e) => updateField("includeInSitemap", e.target.checked)}
                  />
                  Include in sitemap.xml
                </label>
                <span className={resolved.inSitemap ? styles.badgeLive : styles.badgeWarn}>
                  {resolved.inSitemap ? "In sitemap.xml" : "Excluded from sitemap"}
                </span>
              </div>
              <small className={styles.panelSub} style={{ display: "block", marginTop: 6 }}>
                {resolved.sitemapNote}
              </small>
            </div>

            <label className={styles.fieldLabel}>
              <FieldHeader
                label="Structured H1 Override (JSON-LD &amp; legacy H1 field)"
                inherited={!seo.h1}
                inheritedNote="Optional"
                canClear={Boolean(seo.h1)}
                onClear={() => updateField("h1", "")}
                disabled={readOnly}
              />
              <input
                className={styles.input}
                value={seo.h1 || ""}
                maxLength={180}
                readOnly={readOnly}
                onChange={(e) => updateField("h1", e.target.value)}
                placeholder="Optional structured-data heading override"
              />
              <small className={styles.panelSub}>
                Preserved for compatibility with JSON-LD metadata; visible H1 copy stays controlled by your {entityLabel.toLowerCase()} heading.
              </small>
            </label>

            {showStructuredData && (
              <div className={styles.secondaryCard}>
                <h3 style={{ marginTop: 0 }}>Structured Data (Validated JSON-LD Schema)</h3>
                <div className={styles.row2}>
                  <label className={styles.fieldLabel}>
                    Schema.org Type
                    <select
                      className={styles.select}
                      disabled={readOnly}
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
                      readOnly={readOnly}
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
                      readOnly={readOnly}
                      value={sd.areaServed || ""}
                      onChange={(e) => updateSd("areaServed", e.target.value)}
                      placeholder="India &amp; International"
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Price Range
                    <input
                      className={styles.input}
                      readOnly={readOnly}
                      value={sd.priceRange || ""}
                      onChange={(e) => updateSd("priceRange", e.target.value)}
                      placeholder="$$"
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Telephone
                    <input
                      className={styles.input}
                      readOnly={readOnly}
                      value={sd.telephone || ""}
                      onChange={(e) => updateSd("telephone", e.target.value)}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
