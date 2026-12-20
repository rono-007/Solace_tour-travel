"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import styles from "./admin.module.css";

export default function OverviewPanel({ staff }) {
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [cmsDocs, setCmsDocs] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const perms = new Set(staff?.permissions || []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const tasks = [
          adminApi("/overview").catch(() => null),
          perms.has("analytics:read") ? adminApi("/analytics/summary").catch(() => null) : null,
          perms.has("cms:read") ? adminApi("/cms/documents").catch(() => []) : [],
        ];
        const [ov, an, docs] = await Promise.all(tasks);
        if (!active) return;
        setOverview(ov);
        setAnalytics(an);
        setCmsDocs(Array.isArray(docs) ? docs : []);
      } catch (e) {
        if (active) setError(e.message || "Failed to load overview metrics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <div className={styles.card}>Loading overview...</div>;

  const tourTotals = overview?.tours || {};
  const enquiryTotals = overview?.enquiries || {};
  const unpublishedCms = cmsDocs.filter((d) => d.hasUnpublishedChanges).length;
  const analyticsEntries = Object.entries(analytics?.byEventType || {});

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Welcome back{staff?.name ? `, ${staff.name.split(" ")[0]}` : ""}</h1>
          <p className={styles.panelSub}>
            Overview of published tours, staged drafts, and customer enquiries.
          </p>
        </div>
        {perms.has("cms:read") && (
          <div className={styles.btnRow}>
            <Link href="/admin/pages" className={styles.btnSecondary}>
              Edit Pages
            </Link>
            <Link href="/admin/seo" className={styles.btnSecondary}>
              SEO Studio
            </Link>
            {perms.has("tours:read") && (
              <Link href="/admin/tours" className={styles.btnPrimary}>
                Manage Tours
              </Link>
            )}
          </div>
        )}
      </div>

      {error && <div className={styles.alertError}>{error}</div>}

      <div className={styles.statGrid}>
        <div className={styles.statBox}>
          <small>Published Tours</small>
          <strong>{tourTotals.published ?? 0}</strong>
          <small>{tourTotals.draft ?? 0} drafts</small>
        </div>
        <div className={styles.statBox}>
          <small>CMS Pages & Templates</small>
          <strong>{cmsDocs.length}</strong>
          <small>{unpublishedCms} pending publish</small>
        </div>
        <div className={styles.statBox}>
          <small>Enquiries</small>
          <strong>{enquiryTotals.total ?? 0}</strong>
          <small>{enquiryTotals.new ?? 0} new</small>
        </div>
        <div className={styles.statBox}>
          <small>Email Outbox</small>
          <strong>{overview?.outbox?.pending ?? 0}</strong>
          <small>{overview?.outbox?.failed ?? 0} failed</small>
        </div>
      </div>

      {analyticsEntries.length > 0 && (
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Last 30 Days</h2>
          </div>
          <div className={styles.statGrid}>
            {analyticsEntries.map(([eventType, count]) => (
              <div key={eventType} className={styles.miniMetric}>
                <small>{eventType.replace(/_/g, " ")}</small>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
