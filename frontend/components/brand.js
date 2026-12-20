import Link from "next/link";

export default function Brand({ showText = true, appearance }) {
  const logoSrc = appearance?.logoUrl || "/assets/icons/logo.webp";
  const logoTextSrc = appearance?.logoTextUrl || "/assets/icons/logo-text.webp";
  const brandName = appearance?.brandName || "Solace Tours and Travels";
  const brandTagline = appearance?.brandTagline || "Find Your Peace";

  return (
    <Link
      className="brand"
      href="/"
      aria-label={`${brandName} home`}
    >
      <img
        className="brand-mark"
        src={logoSrc}
        alt=""
      />
      {showText && (
        <span className="brand-text-img">
          <img
            src={logoTextSrc}
            alt={`${brandName} - ${brandTagline}`}
          />
        </span>
      )}
    </Link>
  );
}
