import "./globals.css";
import SiteHeader from "../components/site-header";
import SiteFooter from "../components/site-footer";
import { getTypes } from "../features/tours/catalogue.server";
import { getPublicConfig } from "../lib/config.server";

export const metadata = {
  title: "Solace Tours and Travels | Find Your Peace",
  description: "Explore tours and plan flight and hotel enquiries with Solace.",
  ...(process.env.SITE_URL
    ? { metadataBase: new URL(process.env.SITE_URL) }
    : {}),
};
export const viewport = { themeColor: "#173d32" };

export default async function RootLayout({ children }) {
  let types = [];
  let number = "";
  try {
    const [loadedTypes, config] = await Promise.all([
      getTypes(),
      getPublicConfig(),
    ]);
    types = loadedTypes;
    number = config.whatsappNumber || "";
  } catch {}
  return (
    <html lang="en">
      <body id="top">
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <SiteHeader types={types} number={number} />
        <div id="content" tabIndex={-1}>
          {children}
        </div>
        <SiteFooter
          types={types}
          number={number}
          year={new Date().getUTCFullYear()}
        />
      </body>
    </html>
  );
}
