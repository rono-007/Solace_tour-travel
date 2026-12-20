"use client";

export default function Error({ reset }) {
  return (
    <main className="error-page wrap">
      <p className="eyebrow">
        <em />
        Something went wrong
      </p>
      <h1>Please try again</h1>
      <p>
        We couldn’t load this page. Your connection or the catalogue service
        may be temporarily unavailable.
      </p>
      <button className="btn" type="button" onClick={() => reset()}>
        Retry
      </button>
    </main>
  );
}
