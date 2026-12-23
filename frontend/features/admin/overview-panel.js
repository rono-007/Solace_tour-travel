"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

function Metric({ href, label, state, value }) {
  return (
    <Link href={href} className={styles.metric}>
      <span>{label} ↗</span>
      <strong>{state.status === "loading" ? "…" : state.status === "ok" ? value : "Unavailable"}</strong>
    </Link>
  );
}

function EnquiryCharts({ state, assigned }) {
  const [period, setPeriod] = useState(7);
  if (state.status !== "ok") {
    return <p role="status">{state.status === "loading" ? "Loading charts…" : "Enquiry charts unavailable."}</p>;
  }
  const days = state.data.days.slice(-period);
  const highest = Math.max(1, ...days.map(day => day.total));
  const total = days.reduce((sum, day) => sum + day.total, 0);
  const statuses = state.data.statuses;
  const count = statuses.reduce((sum, row) => sum + row.total, 0);
  const dateLabel = date => new Date(date).toLocaleDateString("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short",
  });

  return (
    <div className={styles.charts}>
      <section className={styles.chart}>
        <div className={styles.panelHeader}>
          <h2>{assigned ? "Assigned enquiries" : "Enquiries received"}</h2>
          <div className={styles.period}>
            {[7, 30].map(n => (
              <button key={n} aria-pressed={period === n} onClick={() => setPeriod(n)}>{n} days</button>
            ))}
          </div>
        </div>
        <p>{total} enquiries · {dateLabel(days[0].date)} – {dateLabel(days.at(-1).date)} IST</p>
        <div className={styles.bars}>
          {days.map(({ date, total }) => (
            <div key={date} style={{ height: total / highest * 100 + "%" }}
              title={dateLabel(date) + " · " + total}>
              {period === 7 && <span>{total}</span>}
            </div>
          ))}
        </div>
        <details>
          <summary>Daily counts</summary>
          {days.map(day => <p key={day.date}>{dateLabel(day.date)} · {day.total}</p>)}
        </details>
      </section>
      <section className={styles.chart}>
        <h2>Enquiries by status</h2>
        <p>{count} total · All dates</p>
        {statuses.map(({ status, total }) => (
          <Link className={styles.statusLine} key={status} href={"/admin/enquiries?status=" + encodeURIComponent(status)}>
            <span>{status.replaceAll("_", " ")}</span><strong>{total}</strong>
            <progress value={total} max={count} aria-label={status} />
          </Link>
        ))}
        {!count && <p>No enquiries yet.</p>}
      </section>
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


  const [dashboardState, setDashboardState] = useState({
    status: canReadEnquiries ? "loading" : "idle",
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
        fetchState(canReadEnquiries, "/enquiries/overview"),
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

  const pendingWorkItems = [...pendingCmsItems, ...pendingTourItems]
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const home = cmsDocs.find(doc => doc.kind === "page" && doc.slug === "home");
  const newCount = dashboard.statuses?.find(row => row.status === "new")?.total ?? 0;
  const shortcuts = [
    canReadEnquiries && ["/admin/enquiries", "Open enquiries"],
    home && perms.has("cms:write") && [cmsDocHref(home), "Edit homepage"],
    perms.has("media:write") && perms.has("media:read") && ["/admin/media#upload", "Upload photo"],
    (canReadTours || canReadDestinations) && ["/admin/catalogue", "Open catalogue"],
  ].filter(Boolean);

  return (
    <div className={styles.dashboard}>
      <div className={styles.panelHeader}>
        <h1>Overview</h1>
        <div className={styles.btnRow}>
          {shortcuts.map(([href, label]) => <Link key={href} href={href} className={styles.btnSecondary}>{label}</Link>)}
        </div>
      </div>
      <div className={styles.metrics}>
        {canReadEnquiries && <Metric href="/admin/enquiries?status=new" label="New enquiries" state={dashboardState} value={newCount} />}
        {canReadCms && <Metric href="#drafts" label="Site drafts" state={cmsState} value={pendingCmsItems.length} />}
        {canReadTours && canReadAnalytics && <Metric href="/admin/catalogue" label="Published tours" state={summaryState} value={summary.packagesByStatus?.published ?? 0} />}
      </div>
      {canReadEnquiries && <EnquiryCharts state={dashboardState} assigned={!perms.has("enquiries:read_all")} />}

      {/* Actionable Daily Work Queues (Above Summary Metrics) */}
      <div className={styles.dailyWork}>
        {(canReadCms || canReadTours) && (
          <section id="drafts" className={styles.editorCard} aria-label="Pending publication work">
            <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Recent drafts</h2>
                <small className={styles.panelSub}>
                  Resume editing or review changes
                </small>
              </div>

            </div>

            {cmsState.status === "loading" || toursState.status === "loading" ? (
              <p className={styles.panelSub}>Loading pending drafts…</p>
            ) : (cmsState.status === "error" || toursState.status === "error") ? (
              <p className={styles.panelSub}>Unpublished work list unavailable.</p>
            ) : pendingWorkItems.length === 0 ? (
              <p className={styles.panelSub}>
                No recent drafts.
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
                <h2 style={{ margin: 0 }}>Needs a reply</h2>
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

        {canReadOutbox && (failedJobs.length > 0 || failedOutboxState.status === "error") && (
          <section className={styles.editorCard} aria-label="Failed email deliveries">
            <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Failed Email Deliveries</h2>
                <small className={styles.panelSub}>
                  Review failed messages and retry delivery
                </small>
              </div>
              <Link href="/admin/enquiries" className={styles.btnGhost}>
                Review →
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

    </div>
  );
}
