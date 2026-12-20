"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "../../../features/admin/admin-api";
import styles from "../../../features/admin/admin.module.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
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
    <div className={styles.pageWrap}>
      <div className={styles.loginWrap}>
        <form className={styles.loginCard} onSubmit={handleSubmit}>
          <div className={styles.loginBrand}>
            <img src="/assets/icons/logo.webp" alt="Solace Tours logo" />
            <div>
              <h1>Solace Staff Sign In</h1>
              <p className={styles.loginSub}>Authorized CMS & Catalogue Studio</p>
            </div>
          </div>

          {error && (
            <div className={styles.alertError} style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}

          <div className={styles.formGrid}>
            <label className={styles.fieldLabel}>
              Staff Email
              <input
                className={styles.input}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@solace.in"
              />
            </label>
            <label className={styles.fieldLabel}>
              Password
              <input
                className={styles.input}
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className={styles.btnPrimary} disabled={busy}>
              {busy ? "Signing in..." : "Sign in to Solace Studio"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
