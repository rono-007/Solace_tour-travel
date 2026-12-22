"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "../../../features/admin/admin-api";
import styles from "../../../features/admin/admin.module.css";

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await adminApi("/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      router.replace("/admin");
      router.refresh();
    } catch (e) {
      setError(e.message || "Sign-in failed. Check your credentials.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${styles.pageWrap} ${styles.loginRoot}`}>
      <main className={styles.loginSpread}>
        <div className={styles.loginMediaWrap} aria-hidden="true">
          <img
            src="/assets/alpine-lake.webp"
            alt=""
            className={styles.loginMediaImg}
          />
        </div>

        <section className={styles.loginPane} aria-labelledby="staff-signin-heading">
          <form className={styles.loginFormBox} onSubmit={handleSubmit}>
            <div className={styles.loginWordmarkRow}>
              <img
                src="/assets/icons/logo.webp"
                alt="Solace Tours"
                className={styles.loginLogoMark}
              />
              <img
                src="/assets/icons/logo-text.webp"
                alt="Solace Tours & Travels"
                className={styles.loginLogoText}
              />
            </div>

            <h1 id="staff-signin-heading" className={styles.loginHeading}>
              Staff sign in
            </h1>

            {error && (
              <div
                className={styles.loginError}
                role="alert"
                aria-live="assertive"
              >
                {error}
              </div>
            )}

            <div className={styles.loginFields}>
              <label className={styles.loginLabel}>
                <span>Staff email</span>
                <input
                  className={styles.loginInput}
                  type="email"
                  name="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@solace.in"
                />
              </label>

              <label className={styles.loginLabel}>
                <span>Password</span>
                <div className={styles.passwordWrap}>
                  <input
                    className={`${styles.loginInput} ${styles.passwordInput}`}
                    type={showPassword ? "text" : "password"}
                    name="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    <EyeIcon visible={showPassword} />
                  </button>
                </div>
              </label>
            </div>

            <button
              type="submit"
              className={styles.loginSubmit}
              disabled={busy}
            >
              {busy ? "Signing in…" : "Sign in to Solace Studio"}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
