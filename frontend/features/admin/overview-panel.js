"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import styles from "./admin.module.css";

function StatCard({ label, ok, value, subtext }) {
  return (
    <div className={styles.statBox}>
      <small>{label}</small>
      <strong>{ok ? value : "Unavailable"}</strong>
      <small>{ok ? subtext : "Could not load metric"}</small>
    </div>
  );
}

export default function OverviewPanel({ staff }) {
  const perms = new Set(staff?.permissions || []);
  const canReadAnalytics = perms.has("analytics:read");
  const canReadCms = perms.has("cms:read");
  const canReadTours = perms.has("tours:read");
  const canReadDestinations = perms.has("destinations:read");
  const canReadEnquiries = perms.has("enquiries:read");
  const canReadOutbox = perms.has("enquiries:retry");
  const canReadAudit = perms.has("audit:read");

  const [dashboardState, setDashboardState] = useState({ ok: false, data: null, error: "" });
  const [summaryState, setSummaryState] = useState({ ok: false, data: null, error: "" });
  const [cmsState, setCmsState] = useState({ ok: false, data: [], error: "" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      const wrap = async (enabled, path) => {
        if (!enabled) return { skipped: true, ok: false, data: null, error: "" };
        try {
          const data = await adminApi(path);
          return { skipped: false, ok: true, data, error: "" };
        } catch (err) {
          return {
            skipped: false,
            ok: false,
            data: null,
            error: err?.message || `Failed to load ${path}`,
          };
        }
      };

      const [dash, sum, cms] = await Promise.all([
        wrap(canReadAnalytics, "/analytics/dashboard"),
        wrap(canReadAnalytics, "/analytics/summary"),
        wrap(canReadCms, "/cms/documents"),
      ]);

      if (!active) return;
      setDashboardState(dash);
      setSummaryState(sum);
      setCmsState(
        cms.ok
          ? { ...cms, data: Array.isArray(cms.data) ? cms.data : [] }
          : { ...cms, data: [] },
      );
      setLoading(false);
    }

    load();
    return () => {
      active = false;
    };
  }, [canReadAnalytics, canReadCms]);

  if (loading) return <div className={styles.card}>Loading overview...</div>;

  const dashboard = dashboardState.data || {};
  const summary = summaryState.data || {};
  const cmsDocs = cmsState.data || [];

  const loadErrors = [
    canReadAnalytics && !dashboardState.ok ? dashboardState.error : "",
    canReadAnalytics && !summaryState.ok ? summaryState.error : "",
    canReadCms && !cmsState.ok ? cmsState.error : "",
  ].filter(Boolean);

  const unpublishedCms = cmsDocs.filter((d) => d.hasUnpublishedChanges).length;
  const analyticsEntries = Object.entries(summary.eventsByType || {});

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Welcome back{staff?.name ? `, ${staff.name.split(" ")[0]}` : ""}</h1>
          <p className={styles.panelSub}>
            Overview of published tours, staged drafts, and customer enquiries.
          </p>
        </div>
        {(canReadCms || canReadTours) && (
          <div className={styles.btnRow}>
            {canReadCms && (
              <>
                <Link href="/admin/pages" className={styles.btnSecondary}>
                  Edit Pages
                </Link>
                <Link href="/admin/seo" className={styles.btnSecondary}>
                  SEO Studio
                </Link>
              </>
            )}
            {canReadTours && (
              <Link href="/admin/tours" className={styles.btnPrimary}>
                Manage Tours
              </Link>
            )}
          </div>
        )}
      </div>

      {loadErrors.length > 0 && (
        <div className={styles.alertError}>
          Some overview metrics are temporarily unavailable: {loadErrors.join(" · ")}
        </div>
      )}

      <div className={styles.statGrid}>
        {canReadTours && canReadAnalytics && (
          <StatCard
            label="Published Tours"
            ok={summaryState.ok}
            value={summary.packagesByStatus?.published ?? 0}
            subtext={`${summary.packagesByStatus?.draft ?? 0} drafts`}
          />
        )}

        {canReadDestinations && canReadAnalytics && (
          <StatCard
            label="Published Destinations"
            ok={dashboardState.ok && summaryState.ok}
            value={dashboard.publishedDestinations ?? 0}
            subtext={`${summary.destinationsByStatus?.draft ?? 0} drafts`}
          />
        )}

        {canReadCms && (
          <StatCard
            label="CMS Pages & Templates"
            ok={cmsState.ok}
            value={cmsDocs.length}
            subtext={`${unpublishedCms} pending publish`}
          />
        )}

        {canReadEnquiries && canReadAnalytics && (
          <StatCard
            label="Enquiries"
            ok={dashboardState.ok && summaryState.ok}
            value={dashboard.totalEnquiries ?? 0}
            subtext={`${summary.enquiriesByStatus?.new ?? 0} new`}
          />
        )}

        {canReadOutbox && canReadAnalytics && (
          <StatCard
            label="Email Outbox"
            ok={dashboardState.ok}
            value={dashboard.pendingOutboxJobs ?? 0}
            subtext={`${dashboard.failedOutboxJobs ?? 0} failed`}
          />
        )}

        {canReadAudit && canReadAnalytics && (
          <StatCard
            label="Security Rejections (24h)"
            ok={dashboardState.ok}
            value={dashboard.securityRejectionsLast24h ?? 0}
            subtext="Last 24 hours"
          />
        )}
      </div>

      {canReadAnalytics && (
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Last 30 Days</h2>
          </div>
          {!summaryState.ok ? (
            <p className={styles.panelSub}>Analytics events unavailable.</p>
          ) : analyticsEntries.length === 0 ? (
            <p className={styles.panelSub}>No analytics events recorded in this period.</p>
          ) : (
            <div className={styles.statGrid}>
              {analyticsEntries.map(([eventType, count]) => (
                <div key={eventType} className={styles.miniMetric}>
                  <small>{eventType.replace(/_/g, " ")}</small>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
