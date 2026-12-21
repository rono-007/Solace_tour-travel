export const metadata = {
  title: "Solace Tours and Travels | Find Your Peace",
  description: "Explore tours and plan flight and hotel enquiries with Solace.",
  icons: {
    icon: [{ url: "/assets/icons/logo.webp", type: "image/webp" }],
    shortcut: ["/assets/icons/logo.webp"],
    apple: [{ url: "/assets/icons/logo.webp" }],
  },
  ...(process.env.SITE_URL
    ? { metadataBase: new URL(process.env.SITE_URL) }
    : {}),
};

export const viewport = { themeColor: "#173d32" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body id="top">{children}</body>
    </html>
  );
}
