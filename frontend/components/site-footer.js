import Icon from "./icon";
import Link from "next/link";
import Brand from "./brand";
import { whatsappLink } from "../lib/whatsapp";

export default function SiteFooter({ types = [], number = "", year = 2026 }) {
  const waHref = whatsappLink(
    number,
    "Hello Solace! I’d like help planning a trip.",
  );

  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Brand />
            <p className="footer-summary">
              Thoughtfully paced journeys, stays, and flights tailored around
              what you love.
            </p>
            <p className="footer-tagline">Find Your Peace</p>
          </div>

          <div className="footer-col">
            <h3>Tour collections</h3>
            <ul>
              {types.length > 0 ? (
                types.map((item) => (
                  <li key={item.slug}>
                    <Link href={`/tours/${item.slug}`}>{item.label}</Link>
                  </li>
                ))
              ) : (
                <li>
                  <Link href="/#packages">Explore packages</Link>
                </li>
              )}
            </ul>
          </div>

          <div className="footer-col">
            <h3>Travel services</h3>
            <ul>
              <li>
                <Link href="/#packages">Curated packages</Link>
              </li>
              <li>
                <Link href="/flights">Flight enquiries</Link>
              </li>
              <li>
                <Link href="/hotels">Hotel stays</Link>
              </li>
            </ul>
          </div>

          <div className="footer-col footer-cta">
            <h3>Plan with Solace</h3>
            <p>
              Confirm dates, stays, and custom routes directly with our travel
              planners.
            </p>
            {waHref ? (
              <a
                className="footer-btn"
                href={waHref}
                target="_blank"
                rel="noopener"
              >
                Chat on WhatsApp <Icon name="arrow-up-right" />
              </a>
            ) : (
              <Link className="footer-btn" href="/#packages">
                Browse itineraries <Icon name="arrow-up-right" />
              </Link>
            )}
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {year} Solace Tours and Travels. All rights reserved.</p>
          <a href="#top" className="footer-top">
            Back to top <Icon name="arrow-up-right" />
          </a>
        </div>
      </div>
    </footer>
  );
}
