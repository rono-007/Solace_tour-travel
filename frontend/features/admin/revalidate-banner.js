"use client";

import { useState } from "react";
import { triggerFrontendRevalidate } from "./admin-api";
import styles from "./admin.module.css";

export default function RevalidatePendingBanner({ pending, onResolved }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  if (!pending) return null;

  async function handleRetry() {
    setRetrying(true);
    setRetryError("");
    const result = await triggerFrontendRevalidate(pending.options);
    setRetrying(false);
    if (result.ok) {
      onResolved?.();
    } else {
      setRetryError(result.error || "Frontend cache refresh still failing.");
    }
  }

  return (
    <div
      className={styles.alertWarn}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <div>
        <strong>{pending.label || "Published · refresh pending"}</strong>
        <div style={{ fontSize: "0.85rem", marginTop: 2 }}>
          {retryError ||
            pending.error ||
            "Saved cleanly, but the frontend cache refresh needs another attempt."}
        </div>
      </div>
      <button
        type="button"
        className={styles.btnSecondary}
        disabled={retrying}
        onClick={handleRetry}
      >
        {retrying ? "Retrying..." : "Retry refresh"}
      </button>
    </div>
  );
}
