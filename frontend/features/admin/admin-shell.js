"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";
import styles from "./admin.module.css";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { href: "/admin", label: "Overview", exact: true, perm: null },
      { href: "/admin/pages", label: "Pages", perm: "cms:read" },
      { href: "/admin/tours", label: "Tours", perm: "tours:read" },
      { href: "/admin/destinations", label: "Destinations", perm: "destinations:read" },
    ],
  },
  {
    label: "Growth & Brand",
    items: [
      { href: "/admin/seo", label: "SEO", perm: "cms:read" },
      { href: "/admin/appearance", label: "Header & Footer", perm: "cms:read" },
      { href: "/admin/templates", label: "Templates", perm: "cms:read" },
      { href: "/admin/media", label: "Media", perm: "media:read" },
      { href: "/admin/promotions", label: "Promotions", perm: "promotions:read" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/admin/enquiries", label: "Enquiries", perm: "enquiries:read" },
      { href: "/admin/users", label: "Staff Users", perm: "users:read" },
      { href: "/admin/audit-logs", label: "Audit Logs", perm: "audit:read" },
      { href: "/admin/settings", label: "Settings", perm: null },
    ],
  },
];

export default function AdminShell({ staff, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const perms = new Set(staff?.permissions || []);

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
              <small>CMS & Operations</small>
            </div>
          </div>

          <nav className={styles.navGroups} aria-label="Admin navigation">
            {NAV_GROUPS.map((group) => {
              const items = group.items.filter(
                (item) => !item.perm || perms.has(item.perm),
              );
              if (!items.length) return null;
              return (
                <div key={group.label} className={styles.navGroup}>
                  <div className={styles.navGroupLabel}>{group.label}</div>
                  <div className={styles.navList}>
                    {items.map((item) => {
                      const active = item.exact
                        ? pathname === item.href
                        : pathname === item.href ||
                          pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={
                            active
                              ? `${styles.navLink} ${styles.navLinkActive}`
                              : styles.navLink
                          }
                        >
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          <div className={styles.sidebarFoot}>
            <div className={styles.staffBadge}>
              <strong>{staff?.name || "Staff"}</strong>
              <div>{staff?.email}</div>
            </div>
            <button
              type="button"
              className={styles.sidebarSignOut}
              disabled={loggingOut}
              onClick={handleLogout}
            >
              {loggingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </aside>

        <div className={styles.mainArea}>
          {staff?.authMethod === "auth-bypass" && (
            <div className={styles.bypassBanner} role="status">
              Development notice: ADMIN_AUTH_ENABLED is currently set to false on the backend Worker.
            </div>
          )}
          <header className={styles.topbar}>
            <div className={styles.topbarTitle}>Solace Studio</div>
            <div className={styles.topbarRight}>
              <span className={styles.badge}>
                {staff?.canonicalRole || staff?.role}
              </span>
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnGhost}
              >
                Live Site ↗
              </a>
              <a
                href="/api/admin/preview?path=/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnSecondary}
              >
                Draft Preview
              </a>
            </div>
          </header>
          <main className={styles.content}>{children}</main>
        </div>
      </div>
    </div>
  );
}
