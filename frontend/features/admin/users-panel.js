"use client";

import { useEffect, useState } from "react";
import { adminApi } from "./admin-api";
import { useAdminBreadcrumb } from "./admin-context";
import styles from "./admin.module.css";

const ROLES = [
  "super_admin",
  "admin",
  "content_editor",
  "enquiry_manager",
  "editor",
  "enquiry_agent",
  "viewer",
];

function formatRoleLabel(roleSlug) {
  if (roleSlug === "super_admin") return "Owner";
  return String(roleSlug || "staff").replace(/_/g, " ");
}

export default function UsersPanel({ staff }) {
  const canManage = new Set(staff?.permissions || []).has("users:write");
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    email: "",
    name: "",
    roleSlug: "content_editor",
    isActive: true,
    password: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useAdminBreadcrumb("Staff", editing ? editing.name : "Team & Roles");

  async function loadUsers() {
    setError("");
    try {
      const list = await adminApi("/users");
      setUsers(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(e.message || "Failed to load staff users.");
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!editing) {
        await adminApi("/users", {
          method: "POST",
          body: {
            email: form.email.trim(),
            name: form.name.trim(),
            roleSlug: form.roleSlug,
            isActive: form.isActive,
            ...(form.password ? { password: form.password } : {}),
          },
        });
        setNotice("Staff user provisioned.");
      } else {
        await adminApi(`/users/${editing.id}`, {
          method: "PATCH",
          body: {
            version: editing.version,
            name: form.name.trim(),
            roleSlug: form.roleSlug,
            isActive: form.isActive,
            ...(form.password ? { password: form.password } : {}),
          },
        });
        setNotice("Staff user updated.");
      }
      setEditing(null);
      setForm({ email: "", name: "", roleSlug: "content_editor", isActive: true, password: "" });
      await loadUsers();
    } catch (e) {
      setError(e.message || "Could not save user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSessions(id) {
    setBusy(true);
    setError("");
    try {
      await adminApi(`/users/${id}/revoke-sessions`, { method: "POST" });
      setNotice("All active sessions revoked for user.");
    } catch (e) {
      setError(e.message || "Could not revoke sessions.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(id) {
    if (!window.confirm("Deactivate & delete this staff account?")) return;
    setBusy(true);
    setError("");
    try {
      await adminApi(`/users/${id}`, { method: "DELETE" });
      await loadUsers();
      setNotice("Staff account soft-deleted.");
    } catch (e) {
      setError(e.message || "Delete blocked (check last Super Admin or self-modification rules).");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formGrid}>
      <div className={styles.panelHeader}>
        <div>
          <h1>Staff &amp; roles</h1>
          <p className={styles.panelSub}>
            Manage team accounts, roles, passwords, and active sessions.
          </p>
        </div>
      </div>

      {error && <div className={styles.alertError}>{error}</div>}
      {notice && <div className={styles.alertSuccess}>{notice}</div>}

      <div className={styles.splitLayout}>
        {canManage && (
          <form className={styles.card} onSubmit={handleSubmit}>
            <h2>{editing ? `Edit ${editing.name || editing.email}` : "Add staff member"}</h2>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>
                Email
                <input
                  className={styles.input}
                  type="email"
                  disabled={Boolean(editing)}
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Full name
                <input
                  className={styles.input}
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label className={styles.fieldLabel}>
                Role
                <select
                  className={styles.select}
                  value={form.roleSlug}
                  onChange={(e) => setForm({ ...form, roleSlug: e.target.value })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {formatRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                {editing ? "New password (optional, min 12 chars)" : "Password (optional, min 12 chars)"}
                <input
                  className={styles.input}
                  type="password"
                  minLength={12}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </label>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Account active
              </label>
              <div className={styles.btnRow}>
                <button type="submit" className={styles.btnPrimary} disabled={busy}>
                  {editing ? "Save changes" : "Add staff member"}
                </button>
                {editing && (
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => {
                      setEditing(null);
                      setForm({ email: "", name: "", roleSlug: "content_editor", isActive: true, password: "" });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        <div className={styles.card}>
          <h2>Team directory ({users.length})</h2>
          <div className={styles.catDividerList}>
            {users.map((u) => {
              const initials =
                (u.name || u.email || "S")
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || "")
                  .join("") || "S";
              return (
                <div
                  key={u.id}
                  className={`${styles.catListRow} ${styles.catListRowStatic}`}
                >
                  <div className={styles.catRowLead}>
                    <div
                      className={styles.staffAvatar}
                      style={{
                        background: "var(--pine-soft)",
                        color: "var(--pine)",
                        borderColor: "var(--line)",
                      }}
                      aria-hidden="true"
                    >
                      {initials}
                    </div>
                    <div className={styles.catRowBody}>
                      <div className={styles.catRowTitleLine}>
                        <span className={styles.catRowTitle} style={{ fontSize: 17 }}>
                          {u.name}
                        </span>
                        <span className={styles.badge}>
                          {formatRoleLabel(u.roleSlug || u.role)}
                        </span>
                        <span className={u.isActive ? styles.badgeLive : styles.badgeWarn}>
                          {u.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <span className={styles.catRowMeta}>{u.email}</span>
                    </div>
                  </div>
                  {canManage && (
                    <div className={styles.btnRow}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => {
                          setEditing(u);
                          setForm({
                            email: u.email,
                            name: u.name,
                            roleSlug: u.roleSlug || u.role,
                            isActive: Boolean(u.isActive),
                            password: "",
                          });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => handleRevokeSessions(u.id)}
                      >
                        Sign out devices
                      </button>
                      <button
                        type="button"
                        className={styles.btnDanger}
                        onClick={() => handleDeleteUser(u.id)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
