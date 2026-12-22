"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

function StatCard({ label, state, value, subtext }) {
  const display =
    state.status === "loading"
      ? "…"
      : state.status === "ok"
        ? value
        : "Unavailable";
  const sub =
    state.status === "loading"
      ? "Loading…"
      : state.status === "ok"
        ? subtext
        : "Could not load metric";

  return (
    <div className={styles.statBox}>
      <small>{label}</small>
      <strong>{display}</strong>
      <small>{sub}</small>
    </div>
  );
}

function cmsDocHref(doc) {
  if (doc.kind === "page") return `/admin/pages?id=${encodeURIComponent(doc.id)}`;
  if (doc.kind === "template") return `/admin/templates?id=${encodeURIComponent(doc.id)}`;
  return "/admin/appearance";
}

function formatEpochShort(epochSeconds) {
  if (typeof epochSeconds !== "number" || epochSeconds <= 0) return "";
  return new Date(epochSeconds * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function OverviewPanel({ staff }) {
  useAdminBreadcrumb("Overview");

  const perms = new Set(staff?.permissions || []);
  const canReadAnalytics = perms.has("analytics:read");
  const canReadCms = perms.has("cms:read");
  const canReadTours = perms.has("tours:read");
  const canReadDestinations = perms.has("destinations:read");
  const canReadEnquiries = perms.has("enquiries:read");
  const canReadOutbox = perms.has("enquiries:retry");
  const canReadAudit = perms.has("audit:read");

  const [dashboardState, setDashboardState] = useState({
    status: canReadAnalytics ? "loading" : "idle",
    data: null,
    error: "",
  });
  const [summaryState, setSummaryState] = useState({
    status: canReadAnalytics ? "loading" : "idle",
    data: null,
    error: "",
  });
  const [cmsState, setCmsState] = useState({
    status: canReadCms ? "loading" : "idle",
    data: [],
    error: "",
  });
  const [toursState, setToursState] = useState({
    status: canReadTours ? "loading" : "idle",
    data: [],
    error: "",
  });
  const [enquiriesState, setEnquiriesState] = useState({
    status: canReadEnquiries ? "loading" : "idle",
    data: [],
    error: "",
  });
  const [failedOutboxState, setFailedOutboxState] = useState({
    status: canReadOutbox ? "loading" : "idle",
    data: [],
    error: "",
  });

  useEffect(() => {
    let active = true;

    async function fetchState(enabled, path, normalize = (v) => v) {
      if (!enabled) return { status: "idle", data: null, error: "" };
      try {
        const res = await adminApi(path);
        return { status: "ok", data: normalize(res), error: "" };
      } catch (err) {
        return {
          status: "error",
          data: normalize(null),
          error: err?.message || `Failed to load ${path}`,
        };
      }
    }

    async function load() {
      const asArray = (v) => (Array.isArray(v) ? v : []);
      const [dash, sum, cms, tours, enqs, failed] = await Promise.all([
        fetchState(canReadAnalytics, "/analytics/dashboard"),
        fetchState(canReadAnalytics, "/analytics/summary"),
        fetchState(canReadCms, "/cms/documents", asArray),
        fetchState(canReadTours, "/tours?limit=50", asArray),
        fetchState(canReadEnquiries, "/enquiries?status=new&limit=12", asArray),
        fetchState(canReadOutbox, "/enquiries/outbox/failed", asArray),
      ]);
      if (!active) return;
      setDashboardState(dash);
      setSummaryState(sum);
      setCmsState(cms);
      setToursState(tours);
      setEnquiriesState(enqs);
      setFailedOutboxState(failed);
    }

    load();
    return () => {
      active = false;
    };
  }, [
    canReadAnalytics,
    canReadCms,
    canReadTours,
    canReadEnquiries,
    canReadOutbox,
  ]);

  const dashboard = dashboardState.data || {};
  const summary = summaryState.data || {};
  const cmsDocs = cmsState.data || [];
  const tourList = toursState.data || [];
  const openEnquiries = enquiriesState.data || [];
  const failedJobs = failedOutboxState.data || [];

  const pendingCmsItems =
    cmsState.status === "ok"
      ? cmsDocs
          .filter((d) => d.hasUnpublishedChanges || d.status === "draft")
          .map((d) => ({
            id: `cms-${d.id}`,
            kind: d.kind === "page" ? "Page" : d.kind === "template" ? "Template" : "Appearance",
            title: d.draftTitle || d.title,
            stateLabel: d.hasUnpublishedChanges ? "Staged draft" : "Draft",
            href: cmsDocHref(d),
            updatedAt: d.updatedAt,
          }))
      : [];

  const pendingTourItems =
    toursState.status === "ok"
      ? tourList
          .filter((t) => t.hasUnpublishedChanges || t.status === "draft")
          .map((t) => ({
            id: `tour-${t.id}`,
            kind: "Tour",
            title: t.draft?.title || t.title,
            stateLabel: t.hasUnpublishedChanges ? "Staged draft" : "Draft",
            href: `/admin/catalogue?tour=${encodeURIComponent(t.id)}`,
            updatedAt: t.updatedAt,
          }))
      : [];

  const pendingWorkItems = [...pendingCmsItems, ...pendingTourItems];
  const unpublishedCmsCount = pendingCmsItems.length;
  const analyticsEntries = Object.entries(summary.eventsByType || {});

  const loadErrors = [
    dashboardState,
    summaryState,
    cmsState,
    toursState,
    enquiriesState,
    failedOutboxState,
  ]
    .filter((s) => s.status === "error" && s.error)
    .map((s) => s.error);

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Welcome back{staff?.name ? `, ${staff.name.split(" ")[0]}` : ""}</h1>
          <p className={styles.panelSub}>
            Prioritized work items, drafts awaiting publication, and operational alerts.
          </p>
        </div>
        <div className={styles.btnRow}>
          {canReadCms && (
            <Link href="/admin/pages" className={styles.btnSecondary}>
              Edit Pages
            </Link>
          )}
          {(canReadTours || canReadDestinations) && (
            <Link href="/admin/catalogue" className={styles.btnPrimary}>
              Tour catalogue
            </Link>
          )}
          {canReadEnquiries && (
            <Link href="/admin/enquiries?status=new" className={styles.btnSecondary}>
              Enquiry Queue
            </Link>
          )}
        </div>
      </div>

      {loadErrors.length > 0 && (
        <div className={styles.alertError}>
          Some workspace feeds failed to load: {loadErrors.join(" · ")}
        </div>
      )}

      {/* Actionable Daily Work Queues (Above Summary Metrics) */}
      <div className={styles.workQueueGrid}>
        {(canReadCms || canReadTours) && (
          <section className={styles.editorCard} aria-label="Pending publication work">
            <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Unpublished Changes</h2>
                <small className={styles.panelSub}>
                  Drafts and staged edits awaiting review or publish
                </small>
              </div>
              {cmsState.status === "ok" && toursState.status !== "loading" && (
                <span className={styles.badgeDraft}>{pendingWorkItems.length}</span>
              )}
            </div>

            {cmsState.status === "loading" || toursState.status === "loading" ? (
              <p className={styles.panelSub}>Loading pending drafts…</p>
            ) : (canReadCms && cmsState.status === "error") &&
              (!canReadTours || toursState.status === "error") ? (
              <p className={styles.panelSub}>Unpublished work list unavailable.</p>
            ) : pendingWorkItems.length === 0 ? (
              <p className={styles.panelSub}>
                No unpublished drafts. All visible pages and tours match live content.
              </p>
            ) : (
              <div className={styles.listStack}>
                {pendingWorkItems.slice(0, 8).map((item) => (
                  <Link key={item.id} href={item.href} className={styles.queueRow}>
                    <div>
                      <strong>{item.title}</strong>
                      <div className={styles.panelSub} style={{ marginTop: 1 }}>
                        {item.kind}
                        {item.updatedAt ? ` · Updated ${formatEpochShort(item.updatedAt)}` : ""}
                      </div>
                    </div>
                    <span className={styles.badgeDraft}>{item.stateLabel}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {canReadEnquiries && (
          <section className={styles.editorCard} aria-label="Assigned enquiries awaiting attention">
            <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Enquiries Awaiting Attention</h2>
                <small className={styles.panelSub}>
                  {perms.has("enquiries:read_all")
                    ? "New customer enquiries across the team"
                    : "New enquiries assigned to your account"}
                </small>
              </div>
              <Link href="/admin/enquiries?status=new" className={styles.btnGhost}>
                Open queue →
              </Link>
            </div>

            {enquiriesState.status === "loading" ? (
              <p className={styles.panelSub}>Loading enquiries…</p>
            ) : enquiriesState.status === "error" ? (
              <p className={styles.panelSub}>Enquiry queue unavailable.</p>
            ) : openEnquiries.length === 0 ? (
              <p className={styles.panelSub}>No new enquiries awaiting attention.</p>
            ) : (
              <div className={styles.listStack}>
                {openEnquiries.slice(0, 6).map((item) => (
                  <Link
                    key={item.id}
                    href={`/admin/enquiries?id=${encodeURIComponent(item.id)}`}
                    className={styles.queueRow}
                  >
                    <div>
                      <strong>{item.contactName || item.contactEmail || "Traveller enquiry"}</strong>
                      <div className={styles.panelSub} style={{ marginTop: 1 }}>
                        {item.service} · {item.packageSlug || item.destinationSlug || "General"}
                      </div>
                    </div>
                    <span className={styles.badgeDraft}>{item.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {canReadOutbox && (
          <section className={styles.editorCard} aria-label="Failed email deliveries">
            <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Failed Email Deliveries</h2>
                <small className={styles.panelSub}>
                  Outbox jobs requiring inspection or manual retry
                </small>
              </div>
              <Link href="/admin/enquiries" className={styles.btnGhost}>
                Outbox →
              </Link>
            </div>

            {failedOutboxState.status === "loading" ? (
              <p className={styles.panelSub}>Checking email outbox…</p>
            ) : failedOutboxState.status === "error" ? (
              <p className={styles.panelSub}>Failed delivery log unavailable.</p>
            ) : failedJobs.length === 0 ? (
              <p className={styles.panelSub}>No failed email deliveries.</p>
            ) : (
              <div className={styles.listStack}>
                {failedJobs.slice(0, 6).map((job) => (
                  <Link
                    key={job.id}
                    href={`/admin/enquiries?id=${encodeURIComponent(job.enquiryId)}`}
                    className={styles.queueRow}
                  >
                    <div>
                      <strong>{job.subject || `Enquiry ${job.enquiryId}`}</strong>
                      <div className={styles.panelSub} style={{ marginTop: 1 }}>
                        {job.lastErrorCode || "DELIVERY_FAILED"} · {job.attemptCount} attempts
                      </div>
                    </div>
                    <span className={styles.badgeWarn}>Failed</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Summary Metrics (Below Actionable Work Lists) */}
      <div className={styles.secondaryCard}>
        <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Summary Metrics</h3>
        </div>
        <div className={styles.statGrid}>
          {canReadTours && canReadAnalytics && (
            <StatCard
              label="Published Tours"
              state={summaryState}
              value={summary.packagesByStatus?.published ?? 0}
              subtext={`${summary.packagesByStatus?.draft ?? 0} drafts`}
            />
          )}

          {canReadDestinations && canReadAnalytics && (
            <StatCard
              label="Published Destinations"
              state={
                dashboardState.status === "ok" && summaryState.status === "ok"
                  ? dashboardState
                  : dashboardState.status === "loading" || summaryState.status === "loading"
                    ? { status: "loading" }
                    : { status: "error" }
              }
              value={dashboard.publishedDestinations ?? 0}
              subtext={`${summary.destinationsByStatus?.draft ?? 0} drafts`}
            />
          )}

          {canReadCms && (
            <StatCard
              label="CMS Documents"
              state={cmsState}
              value={cmsDocs.length}
              subtext={`${unpublishedCmsCount} pending publish`}
            />
          )}

          {canReadEnquiries && canReadAnalytics && (
            <StatCard
              label="Total Enquiries"
              state={
                dashboardState.status === "ok" && summaryState.status === "ok"
                  ? dashboardState
                  : dashboardState.status === "loading" || summaryState.status === "loading"
                    ? { status: "loading" }
                    : { status: "error" }
              }
              value={dashboard.totalEnquiries ?? 0}
              subtext={`${summary.enquiriesByStatus?.new ?? 0} new`}
            />
          )}

          {canReadOutbox && canReadAnalytics && (
            <StatCard
              label="Email Outbox Pending"
              state={dashboardState}
              value={dashboard.pendingOutboxJobs ?? 0}
              subtext={`${dashboard.failedOutboxJobs ?? 0} failed`}
            />
          )}

          {canReadAudit && canReadAnalytics && (
            <StatCard
              label="Security Rejections (24h)"
              state={dashboardState}
              value={dashboard.securityRejectionsLast24h ?? 0}
              subtext="Last 24 hours"
            />
          )}
        </div>
      </div>

      {canReadAnalytics && (
        <div className={styles.card}>
          <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Last 30 Days Activity</h2>
          </div>
          {summaryState.status === "loading" ? (
            <p className={styles.panelSub}>Loading analytics summary…</p>
          ) : summaryState.status === "error" ? (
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
