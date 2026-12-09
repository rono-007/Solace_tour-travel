"use client";
export default function ErrorPage() {
  return (
    <main className="catalogue wrap">
      <h1>Please try again</h1>
      <p>
        We couldn’t load this page. Your connection or the catalogue service may
        be temporarily unavailable.
      </p>
      <button className="btn" onClick={() => window.location.reload()}>
        Retry
      </button>
    </main>
  );
}
