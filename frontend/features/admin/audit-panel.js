"use client";

import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

export default function AuditPanel() {
  const [logs, setLogs] = useState([]);
  const [resourceFilter, setResourceFilter] = useState("");
  const [error, setError] = useState("");

  useAdminBreadcrumb("Audit log", resourceFilter ? `Filter: ${resourceFilter}` : "All Events");

  async function loadLogs() {
    setError("");
    try {
      const qs = resourceFilter
        ? `?resourceType=${encodeURIComponent(resourceFilter)}&limit=50`
        : "?limit=50";
      const data = await adminApi(`/audit-logs${qs}`);
      setLogs(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message || "Failed to load audit logs.");
    }
  }

  useEffect(() => {
    loadLogs();
  }, [resourceFilter]);

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Immutable Audit Logs</h1>
          <p className={styles.panelSub}>
            Redacted operational audit trail of catalogue, CMS, user, and access events.
          </p>
        </div>
        <select
          className={styles.select}
          style={{ width: 220 }}
          value={resourceFilter}
          onChange={(e) => setResourceFilter(e.target.value)}
        >
          <option value="">All resource types</option>
          <option value="cms_document">cms_document</option>
          <option value="cms_redirect">cms_redirect</option>
          <option value="tour_package">tour_package</option>
          <option value="destination">destination</option>
          <option value="media_asset">media_asset</option>
          <option value="user">user</option>
          <option value="site_setting">site_setting</option>
        </select>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}

      <div className={styles.card}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Result</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row) => (
                <tr key={row.id}>
                  <td>{new Date((row.createdAt || 0) * 1000).toLocaleString()}</td>
                  <td>
                    <div>{row.actorEmail || "system"}</div>
                    <small>{row.actorRole || ""}</small>
                  </td>
                  <td><strong>{row.action}</strong></td>
                  <td>
                    {row.resourceType}
                    <div style={{ fontSize: 11, color: "#526657" }}>{row.resourceId}</div>
                  </td>
                  <td>
                    <span className={row.result === "success" ? styles.badgeLive : styles.badgeWarn}>
                      {row.result}
                    </span>
                  </td>
                  <td>
                    <code style={{ fontSize: 11 }}>
                      {JSON.stringify(row.changes || {})}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
