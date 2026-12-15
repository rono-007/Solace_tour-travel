import Link from "next/link";

export default function Brand({ showText = true }) {
  return (
    <Link
      className="brand"
      href="/"
      aria-label="Solace Tours and Travels home"
    >
      <img
        className="brand-mark"
        src="/assets/icons/logo.webp"
        alt=""
      />
      {showText && (
        <span className="brand-text-img">
          <img
            src="/assets/icons/logo-text.webp"
            alt="Solace Tours - Find Your Peace"
          />
        </span>
      )}
    </Link>
  );
}
