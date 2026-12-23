"use client";

import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

export default function EnquiriesPanel({
  staff,
  initialEnquiryId = "",
  initialStatus = "",
}) {
  const perms = new Set(staff?.permissions || []);
  const canWrite = perms.has("enquiries:write");
  const canRetry = perms.has("enquiries:retry");
  const canExport = perms.has("enquiries:export");

  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [outboxEvents, setOutboxEvents] = useState([]);
  const [failedJobs, setFailedJobs] = useState([]);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [noteText, setNoteText] = useState("");
  const [nextStatus, setNextStatus] = useState("in_progress");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadEnquiries() {
    setError("");
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}&limit=50` : "?limit=50";
      const [list, failed] = await Promise.all([
        adminApi(`/enquiries${qs}`),
        canRetry ? adminApi("/enquiries/outbox/failed").catch(() => []) : [],
      ]);
      setItems(Array.isArray(list) ? list : []);
      setFailedJobs(Array.isArray(failed) ? failed : []);
    } catch (e) {
      setError(e.message || "Failed to load enquiries.");
    }
  }

  useAdminBreadcrumb(
    "Enquiries",
    selected ? selected.contactName || selected.contactEmail || selected.id.slice(0, 8) : "",
  );

  useEffect(() => {
    loadEnquiries();
  }, [statusFilter]);

  useEffect(() => {
    if (initialEnquiryId) {
      selectEnquiry(initialEnquiryId);
    }
  }, [initialEnquiryId]);

  async function selectEnquiry(id) {
    setError("");
    try {
      const [detail, events] = await Promise.all([
        adminApi(`/enquiries/${id}`),
        adminApi(`/enquiries/${id}/outbox-events`).catch(() => []),
      ]);
      setSelected(detail);
      setNextStatus(detail.status || "in_progress");
      setOutboxEvents(Array.isArray(events) ? events : []);
    } catch (e) {
      setError(e.message || "Could not load enquiry details.");
    }
  }

  async function handleStatusUpdate() {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi(`/enquiries/${selected.id}`, {
        method: "PATCH",
        body: { version: selected.version, status: nextStatus },
      });
      await loadEnquiries();
      await selectEnquiry(selected.id);
      setNotice("Enquiry status updated.");
    } catch (e) {
      setError(e.message || "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddNote(event) {
    event.preventDefault();
    if (!selected || !noteText.trim()) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/enquiries/${selected.id}/notes`, {
        method: "POST",
        body: { note: noteText.trim() },
      });
      setNoteText("");
      await selectEnquiry(selected.id);
      setNotice("Internal note added.");
    } catch (e) {
      setError(e.message || "Could not add note.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryJob(jobId) {
    setBusy(true);
    setError("");
    try {
      await adminApi(`/enquiries/outbox/${jobId}/retry`, { method: "POST" });
      await loadEnquiries();
      if (selected) await selectEnquiry(selected.id);
      setNotice("Failed email job requeued.");
    } catch (e) {
      setError(e.message || "Retry failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Enquiries</h1>
          <p className={styles.panelSub}>
            Open a request to update its status or add a note.
          </p>
        </div>
        <div className={styles.btnRow}>
          <select
            className={styles.select}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="new">New</option>
            <option value="in_progress">In progress</option>
            <option value="quoted">Quoted</option>
            <option value="closed">Closed</option>
          </select>
          {canExport && (
            <a href="/api/admin/enquiries/export" target="_blank" rel="noreferrer" className={styles.btnSecondary}>
              Export JSON ↗
            </a>
          )}
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}

      {failedJobs.length > 0 && (
        <div className={styles.card}>
          <h3>Failed deliveries ({failedJobs.length})</h3>
          {failedJobs.map((job) => (
            <div key={job.id} className={styles.panelHeader} style={{ padding: "8px 0", borderBottom: "1px solid #e7ebe4" }}>
              <div>
                <strong>Job {job.id}</strong> · Attempts: {job.attemptCount}
                <div style={{ fontSize: 12, color: "#8b1e24" }}>{job.lastError}</div>
              </div>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={busy}
                onClick={() => handleRetryJob(job.id)}
              >
                Retry Job
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.splitLayout}>
        <div className={styles.card}>
          <h3>Enquiries ({items.length})</h3>
          <div className={styles.listStack}>
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={
                  selected?.id === item.id
                    ? `${styles.listItem} ${styles.listItemActive}`
                    : styles.listItem
                }
                onClick={() => selectEnquiry(item.id)}
              >
                <div className={styles.btnRow} style={{ justifyContent: "space-between" }}>
                  <strong>{item.contactName || item.customerName || "Customer"}</strong>
                  <span className={styles.badge}>{item.status?.replaceAll('_', ' ')}</span>
                </div>
                <small>{item.service} · {item.contactEmail || "WhatsApp"} {item.createdAt && `· ${new Date(item.createdAt * 1000).toLocaleDateString()}`}</small>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.card}>
          {!selected ? (
            <p>Select an enquiry to view full details, notes, and delivery history.</p>
          ) : (
            <div className={styles.formGrid}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 style={{ margin: 0 }}>{selected.contactName || selected.customerName || "Enquiry"}</h2>
                  <small>{selected.service} · {selected.customerEmail}</small>
                </div>
                {canWrite && (
                  <div className={styles.btnRow}>
                    <select
                      className={styles.select}
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                    >
                      <option value="new">New</option>
                      <option value="in_progress">In progress</option>
                      <option value="quoted">Quoted</option>
                      <option value="closed">Closed</option>
                    </select>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={busy}
                      onClick={handleStatusUpdate}
                    >
                      Update Status
                    </button>
                  </div>
                )}
              </div>

              <div className={styles.card}>
                <h3>Submitted Details</h3>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 12 }}>
                  {JSON.stringify(selected.payload || selected, null, 2)}
                </pre>
              </div>

              <div className={styles.card}>
                <h3>Staff Notes ({(selected.notes || []).length})</h3>
                {(selected.notes || []).map((n) => (
                  <div key={n.id} style={{ padding: "8px 0", borderBottom: "1px solid #e7ebe4" }}>
                    <p style={{ margin: 0 }}>{n.note}</p>
                    <small>{n.authorEmail} · {new Date(n.createdAt * 1000).toLocaleString()}</small>
                  </div>
                ))}
                {canWrite && (
                  <form onSubmit={handleAddNote} style={{ marginTop: 10 }} className={styles.btnRow}>
                    <input
                      className={styles.input}
                      style={{ flex: 1 }}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add internal follow-up note..."
                    />
                    <button type="submit" className={styles.btnPrimary} disabled={busy}>
                      Add Note
                    </button>
                  </form>
                )}
              </div>

              {outboxEvents.length > 0 && (
                <details className={styles.card}>
                  <summary>Delivery details</summary>
                  {outboxEvents.map((ev) => (
                    <div key={ev.id} style={{ padding: "6px 0", borderBottom: "1px solid #e7ebe4" }}>
                      <strong>{ev.status}</strong> · {ev.detail || ev.errorMessage || ""}
                    </div>
                  ))}
                </details>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
