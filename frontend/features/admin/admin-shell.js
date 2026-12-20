"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";
import styles from "./admin.module.css";

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", exact: true, perm: null },
  { href: "/admin/tours", label: "Tours", perm: "tours:read" },
  { href: "/admin/destinations", label: "Destinations & Categories", perm: "destinations:read" },
  { href: "/admin/pages", label: "Pages", perm: "cms:read" },
  { href: "/admin/templates", label: "Page Templates", perm: "cms:read" },
  { href: "/admin/appearance", label: "Appearance & Copy", perm: "cms:read" },
  { href: "/admin/media", label: "Media Library", perm: "media:read" },
  { href: "/admin/enquiries", label: "Enquiries", perm: "enquiries:read" },
  { href: "/admin/promotions", label: "Promotions", perm: "promotions:read" },
  { href: "/admin/users", label: "Staff Users", perm: "users:read" },
  { href: "/admin/audit-logs", label: "Audit Logs", perm: "audit:read" },
  { href: "/admin/settings", label: "Settings & Redirects", perm: null },
];

export default function AdminShell({ staff, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const perms = new Set(staff?.permissions || []);
  const visibleNav = NAV_ITEMS.filter((item) => !item.perm || perms.has(item.perm));

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await adminApi("/logout", { method: "POST" });
    } catch {
      /* Ignore logout errors and still route to login */
    } finally {
      setLoggingOut(false);
      router.replace("/admin/login");
      router.refresh();
    }
  }

  return (
    <div className={styles.pageWrap}>
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.brandRow}>
            <img src="/assets/icons/logo.webp" alt="" />
            <div>
              <strong>Solace Studio</strong>
              <small>Content & Operations CMS</small>
            </div>
          </div>

          <nav className={styles.navList} aria-label="Admin navigation">
            {visibleNav.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                  }
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className={styles.sidebarFoot}>
            <div>
              <strong>{staff?.name || "Staff"}</strong>
              <div>{staff?.email}</div>
              <div>Role: {staff?.canonicalRole || staff?.role}</div>
            </div>
            <div className={styles.btnRow}>
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnSecondary}
                style={{ width: "100%" }}
              >
                Open Public Site ↗
              </a>
              <button
                type="button"
                className={styles.btnDanger}
                style={{ width: "100%" }}
                disabled={loggingOut}
                onClick={handleLogout}
              >
                {loggingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </div>
        </aside>

        <div className={styles.mainArea}>
          {staff?.authMethod === "auth-bypass" && (
            <div className={styles.bypassBanner} role="status">
              Development/Staging notice: ADMIN_AUTH_ENABLED is currently set to false on the backend Worker. Enable ADMIN_AUTH_ENABLED=&quot;true&quot; for enforcing staff sign-in.
            </div>
          )}
          <header className={styles.topbar}>
            <div className={styles.topbarTitle}>Solace Tours & Travels — Admin Control</div>
            <div className={styles.topbarRight}>
              <span className={styles.badge}>
                {staff?.canonicalRole || staff?.role}
              </span>
              <a
                href="/api/admin/preview?path=/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnSecondary}
              >
                Draft Preview Mode ↗
              </a>
            </div>
          </header>
          <main className={styles.content}>{children}</main>
        </div>
      </div>
    </div>
  );
}
