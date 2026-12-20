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

  if (loading) return <div className={styles.card}>Loading overview metrics...</div>;

  const tourTotals = overview?.tours || {};
  const enquiryTotals = overview?.enquiries || {};
  const unpublishedCms = cmsDocs.filter((d) => d.hasUnpublishedChanges).length;

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Overview</h1>
          <p className={styles.panelSub}>
            Catalogue health, staged CMS drafts, enquiry pipeline, and quick links.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}

      <div className={styles.statGrid}>
        <div className={styles.statBox}>
          <small>Published Tours</small>
          <strong>{tourTotals.published ?? 0}</strong>
          <small>Drafts: {tourTotals.draft ?? 0} · Total: {tourTotals.total ?? 0}</small>
        </div>
        <div className={styles.statBox}>
          <small>CMS Documents</small>
          <strong>{cmsDocs.length}</strong>
          <small>Pending staged drafts: {unpublishedCms}</small>
        </div>
        <div className={styles.statBox}>
          <small>Active Enquiries</small>
          <strong>{enquiryTotals.total ?? 0}</strong>
          <small>New: {enquiryTotals.new ?? 0}</small>
        </div>
        <div className={styles.statBox}>
          <small>Outbox Queue</small>
          <strong>{overview?.outbox?.pending ?? 0}</strong>
          <small>Failed: {overview?.outbox?.failed ?? 0}</small>
        </div>
      </div>

      {analytics && (
        <div className={styles.card}>
          <h2>Analytics Summary (Last 30 Days)</h2>
          <div className={styles.statGrid}>
            {Object.entries(analytics.byEventType || {}).map(([eventType, count]) => (
              <div key={eventType} className={styles.statBox}>
                <small>{eventType}</small>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.card}>
        <h2>Quick Actions</h2>
        <div className={styles.btnRow}>
          {perms.has("tours:read") && (
            <Link href="/admin/tours" className={styles.btnPrimary}>
              Manage Tours
            </Link>
          )}
          {perms.has("cms:read") && (
            <>
              <Link href="/admin/pages" className={styles.btnSecondary}>
                Edit Pages & Sections
              </Link>
              <Link href="/admin/templates" className={styles.btnSecondary}>
                Page Templates
              </Link>
              <Link href="/admin/appearance" className={styles.btnSecondary}>
                Header, Footer & Branding
              </Link>
            </>
          )}
          {perms.has("media:read") && (
            <Link href="/admin/media" className={styles.btnSecondary}>
              Media Library
            </Link>
          )}
          {perms.has("enquiries:read") && (
            <Link href="/admin/enquiries" className={styles.btnSecondary}>
              Enquiries
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
