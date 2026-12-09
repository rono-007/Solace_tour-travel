import './globals.css';

export const metadata = {
  title: 'Solace Tours and Travels | Find Your Peace',
};

export const viewport = {
  themeColor: '#173d32',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
