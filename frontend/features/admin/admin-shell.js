"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import {
  AdminBreadcrumbProvider,
  useCheckRouteNavigation,
  useCurrentBreadcrumb,
} from "./admin-context";
import styles from "./admin.module.css";

const OVERVIEW_ITEM = {
  href: "/admin",
  label: "Overview",
  exact: true,
  perm: null,
};

const NAV_GROUPS = [
  {
    label: "Content",
    items: [
      { href: "/admin/pages", label: "Pages", perm: "cms:read" },
      {
        href: "/admin/catalogue",
        label: "Tour catalogue",
        perms: ["tours:read", "destinations:read"],
        matchPrefixes: ["/admin/catalogue", "/admin/tours", "/admin/destinations"],
      },
      { href: "/admin/media", label: "Media", perm: "media:read" },
      { href: "/admin/promotions", label: "Promotions", perm: "promotions:read" },
    ],
  },
  {
    label: "Site design",
    items: [
      { href: "/admin/appearance", label: "Header & Footer", perm: "cms:read" },
      { href: "/admin/templates", label: "Templates", perm: "cms:read" },
      { href: "/admin/seo", label: "SEO", perm: "cms:read" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/admin/enquiries", label: "Enquiries", perm: "enquiries:read" },
      { href: "/admin/users", label: "Staff", perm: "users:read" },
      { href: "/admin/audit-logs", label: "Audit log", perm: "audit:read" },
      { href: "/admin/settings", label: "Settings", perm: null },
    ],
  },
];

const ALL_NAV_ITEMS = [
  OVERVIEW_ITEM,
  ...NAV_GROUPS.flatMap((group) => group.items),
];

function isNavItemActive(item, pathname) {
  if (item.exact) return pathname === item.href;
  const prefixes =
    Array.isArray(item.matchPrefixes) && item.matchPrefixes.length > 0
      ? item.matchPrefixes
      : [item.href];
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function TopBreadcrumb({ pathname }) {
  const { section, item } = useCurrentBreadcrumb();
  const routeItem = ALL_NAV_ITEMS.find((entry) =>
    isNavItemActive(entry, pathname),
  );

  const primary = section || routeItem?.label || "Overview";
  const showItem = Boolean(item && item !== primary);

  return (
    <nav className={styles.breadcrumb} aria-label="Workspace location">
      <span className={styles.breadcrumbRoot}>{primary}</span>
      {showItem && (
        <>
          <span className={styles.breadcrumbSep} aria-hidden="true">
            ›
          </span>
          <span className={styles.breadcrumbCurrent}>{item}</span>
        </>
      )}
    </nav>
  );
}

function AdminShellInner({ staff, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const checkRouteNavigation = useCheckRouteNavigation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const perms = new Set(staff?.permissions || []);
  const roleLabel = (staff?.canonicalRole || staff?.role || "staff").replace(
    /_/g,
    " ",
  );

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navOpen]);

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
        {navOpen && (
          <button
            type="button"
            className={styles.navBackdrop}
            aria-label="Close navigation menu"
            onClick={() => setNavOpen(false)}
          />
        )}

        <aside
          className={`${styles.sidebar} ${navOpen ? styles.sidebarOpen : ""}`}
          aria-label="Primary sidebar"
        >
          <div className={styles.brandRow}>
            <img src="/assets/icons/logo.webp" alt="Solace mountain emblem" />
            <div>
              <strong>Solace</strong>
              <small>Editorial Studio</small>
            </div>
            <button
              type="button"
              className={styles.mobileNavClose}
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
            >
              ✕
            </button>
          </div>

          <nav className={styles.navGroups} aria-label="Admin navigation">
            <div className={styles.navList}>
              <Link
                href={OVERVIEW_ITEM.href}
                onClick={(e) => {
                  if (!checkRouteNavigation(OVERVIEW_ITEM.href)) {
                    e.preventDefault();
                  }
                }}
                className={
                  pathname === OVERVIEW_ITEM.href
                    ? `${styles.navLink} ${styles.navLinkActive}`
                    : styles.navLink
                }
              >
                <span>{OVERVIEW_ITEM.label}</span>
              </Link>
            </div>

            {NAV_GROUPS.map((group) => {
              const items = group.items.filter((item) => {
                if (Array.isArray(item.perms)) {
                  return item.perms.some((perm) => perms.has(perm));
                }
                return !item.perm || perms.has(item.perm);
              });
              if (!items.length) return null;
              return (
                <div key={group.label} className={styles.navGroup}>
                  <div className={styles.navGroupLabel}>{group.label}</div>
                  <div className={styles.navList}>
                    {items.map((item) => {
                      const active = isNavItemActive(item, pathname);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={(e) => {
                            if (
                              pathname !== item.href &&
                              !checkRouteNavigation(item.href)
                            ) {
                              e.preventDefault();
                            }
                          }}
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
              <div className={styles.staffAccountRow}>
                <strong>{staff?.name || "Staff"}</strong>
                <span className={styles.sidebarRolePill}>{roleLabel}</span>
              </div>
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
            <div className={styles.topbarLeft}>
              <button
                type="button"
                className={styles.mobileMenuBtn}
                onClick={() => setNavOpen(true)}
                aria-expanded={navOpen}
                aria-label="Open navigation menu"
              >
                <span aria-hidden="true">☰</span>
                <span>Menu</span>
              </button>
              <TopBreadcrumb pathname={pathname} />
            </div>
            <div className={styles.topbarRight}>
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnGhost}
              >
                Live site ↗
              </a>
              <a
                href="/api/admin/preview?path=/"
                target="_blank"
                rel="noreferrer"
                className={styles.btnSecondary}
              >
                Site draft preview ↗
              </a>
            </div>
          </header>
          <main className={styles.content}>{children}</main>
        </div>
      </div>
    </div>
  );
}

export default function AdminShell({ staff, children }) {
  return (
    <AdminBreadcrumbProvider>
      <AdminShellInner staff={staff}>{children}</AdminShellInner>
    </AdminBreadcrumbProvider>
  );
}
