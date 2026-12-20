import Link from "next/link";
import Brand from "./brand";
import BookingLink from "./booking-link";
import Icon from "./icon";

export default function SiteFooter({ types = [], number = "", year, appearance }) {
  const columns = appearance?.footerColumns?.length
    ? appearance.footerColumns
    : [
        {
          heading: "Travel services",
          links: [
            { label: "Curated packages", href: "/#packages" },
            { label: "Flight enquiries", href: "/flights" },
            { label: "Hotel stays", href: "/hotels" },
          ],
        },
      ];
  const summary =
    appearance?.footerSummary ||
    "Thoughtfully paced journeys, stays, and flights tailored around what you love.";
  const tagline = appearance?.brandTagline || "Find Your Peace";
  const ctaHeading = appearance?.footerCtaHeading || "Plan with Solace";
  const ctaBody =
    appearance?.footerCtaBody ||
    "Confirm dates, stays, and custom routes directly with our travel planners.";
  const ctaPrimaryLabel = appearance?.footerCtaPrimaryLabel || "Chat on WhatsApp";
  const ctaFallbackLabel = appearance?.footerCtaFallbackLabel || "Browse itineraries";
  const copyrightText =
    appearance?.copyrightText || "Solace Tours and Travels. All rights reserved.";
  const backToTopLabel = appearance?.backToTopLabel || "Back to top";
  const socialLinks = Array.isArray(appearance?.socialLinks)
    ? appearance.socialLinks
    : [];
  const contact = appearance?.contact || {};

  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <Brand appearance={appearance} />
          <p className="footer-summary">{summary}</p>
          <p className="footer-tagline">{tagline}</p>
          {(contact.phoneDisplay || contact.supportEmail || contact.address) && (
            <div className="footer-contact">
              {contact.phoneDisplay && <span>{contact.phoneDisplay}</span>}
              {contact.supportEmail && (
                <a href={`mailto:${contact.supportEmail}`}>{contact.supportEmail}</a>
              )}
              {contact.address && <span>{contact.address}</span>}
            </div>
          )}
          {socialLinks.length > 0 && (
            <div className="footer-socials">
              {socialLinks.map((soc) => (
                <a
                  key={`${soc.label}-${soc.url}`}
                  href={soc.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {soc.label}
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="footer-col">
          <h3>Journeys</h3>
          <ul>
            <li><Link href="/tours">All tour packages</Link></li>
            <li><Link href="/travel-guides">Travel guides</Link></li>
            {types.map((t) => (
              <li key={t.slug}>
                <Link href={`/tours/${t.slug}`}>{t.label}</Link>
              </li>
            ))}
          </ul>
        </div>

        {columns.map((col) => (
          <div className="footer-col" key={col.heading}>
            <h3>{col.heading}</h3>
            <ul>
              {(col.links || []).map((link) => (
                <li key={`${link.href}-${link.label}`}>
                  <Link href={link.href || "/"}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="footer-cta">
          <h3>{ctaHeading}</h3>
          <p>{ctaBody}</p>
          {number ? (
            <BookingLink
              number={number}
              className="footer-btn"
              label={ctaPrimaryLabel}
              unavailableLabel={appearance?.headerUnavailableLabel || "WhatsApp unavailable"}
            />
          ) : (
            <Link className="footer-btn" href="/#packages">
              {ctaFallbackLabel} <Icon name="arrow-up-right" />
            </Link>
          )}
        </div>
      </div>

      <div className="wrap footer-bottom">
        <p>
          © {year} {copyrightText}
        </p>
        <a className="footer-top" href="#top">
          {backToTopLabel} <Icon name="arrow-up-right" />
        </a>
      </div>
    </footer>
  );
}
