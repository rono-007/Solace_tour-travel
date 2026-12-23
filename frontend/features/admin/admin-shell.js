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
import QuickJumpModal from "./quick-jump";
import styles from "./admin.module.css";

function NavIcon({ href }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    style: { flexShrink: 0, opacity: 0.88 },
  };
  switch (href) {
    case "/admin":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "/admin/enquiries":
      return (
        <svg {...props}>
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <polyline points="22,6 12,13 2,6" />
        </svg>
      );
    case "/admin/pages":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );
    case "/admin/catalogue":
      return (
        <svg {...props}>
          <path d="M3 19L9.5 8.5L14 15L17 11L21 19H3Z" />
          <circle cx="17.5" cy="6.5" r="1.5" />
        </svg>
      );
    case "/admin/media":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      );
    case "/admin/promotions":
      return (
        <svg {...props}>
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
          <line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      );
    case "/admin/appearance":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 0 0 18c1.7 0 2.5-1 2.5-2.2 0-.6-.2-1.1-.6-1.5-.4-.4-.6-.9-.6-1.5 0-1.1.9-2 2-2h2.3A4.4 4.4 0 0 0 21 11.4 9 9 0 0 0 12 3z" />
        </svg>
      );
    case "/admin/seo":
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      );
    case "/admin/users":
      return (
        <svg {...props}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "/admin/audit-logs":
      return (
        <svg {...props}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.74 0-1.25.4-1.51 1z" />
        </svg>
      );
  }
}

const OVERVIEW_ITEM = {
  href: "/admin",
  label: "Overview",
  exact: true,
  perm: null,
};

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { href: "/admin/enquiries", label: "Enquiries", perm: "enquiries:read" },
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
    label: "Website",
    items: [
      { href: "/admin/appearance", label: "Site design", perm: "cms:read", matchPrefixes: ["/admin/appearance", "/admin/templates"] },
      { href: "/admin/seo", label: "SEO", perm: "cms:read" },
    ],
  },
  {
    label: "Administration",
    items: [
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
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);

  const perms = new Set(staff?.permissions || []);
  const authorizedNavItems = ALL_NAV_ITEMS.filter((item) => {
    if (Array.isArray(item.perms)) {
      return item.perms.some((perm) => perms.has(perm));
    }
    return !item.perm || perms.has(item.perm);
  });
  const rawRole = staff?.canonicalRole || staff?.role || "staff";
  const roleLabel =
    rawRole === "super_admin" ? "Owner" : rawRole.replace(/_/g, " ");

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

  useEffect(() => {
    const onShortcut = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickJumpOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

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
                <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                  <NavIcon href={OVERVIEW_ITEM.href} />
                  <span>{OVERVIEW_ITEM.label}</span>
                </span>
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
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                            <NavIcon href={item.href} />
                            <span>{item.label}</span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          <div className={styles.sidebarFoot}>
            <div className={styles.staffCard}>
              <div className={styles.staffAvatar} aria-hidden="true">
                {(staff?.name || "S")
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase() || "")
                  .join("") || "S"}
              </div>
              <div className={styles.staffDetails}>
                <div className={styles.staffAccountRow}>
                  <strong>{staff?.name || "Staff"}</strong>
                  <span className={styles.sidebarRolePill}>{roleLabel}</span>
                </div>
                <div className={styles.staffEmail}>{staff?.email}</div>
              </div>
            </div>
            <button
              type="button"
              className={styles.sidebarSignOut}
              disabled={loggingOut}
              onClick={handleLogout}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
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
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => setQuickJumpOpen(true)}
                title="Quick jump (Ctrl+K)"
              >
                <span>Quick jump</span>
                <kbd
                  style={{
                    fontSize: 11,
                    padding: "1px 6px",
                    borderRadius: 6,
                    background: "var(--pine-soft)",
                    color: "var(--pine)",
                    border: "1px solid var(--line)",
                    fontFamily: "inherit",
                  }}
                >
                  Ctrl K
                </kbd>
              </button>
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
      <QuickJumpModal
        open={quickJumpOpen}
        onClose={() => setQuickJumpOpen(false)}
        navItems={authorizedNavItems}
        staff={staff}
      />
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
