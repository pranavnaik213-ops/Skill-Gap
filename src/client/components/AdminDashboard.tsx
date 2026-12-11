import { useCallback, useEffect, useState } from 'react';
import type {
  AdminOverview,
  AnalyticsSummary,
  AuthUser,
  LearningResourceRecord,
  UserRole,
  UserStatus,
} from '../../shared/types.ts';
import { apiFetch } from '../utils/api.ts';

interface AdminDashboardProps {
  token: string;
  currentUser: AuthUser;
  verifiedResources: LearningResourceRecord[];
  resourceLoadError: string | null;
  onResourcesChanged: () => void;
}

export function AdminDashboard({
  token,
  currentUser,
  verifiedResources,
  resourceLoadError,
  onResourcesChanged,
}: AdminDashboardProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [overviewRes, usersRes, analyticsRes] = await Promise.all([
        apiFetch('/api/admin/overview', { headers }),
        apiFetch('/api/admin/users', { headers }),
        apiFetch('/api/admin/analytics', { headers }),
      ]);

      if (!overviewRes.ok || !usersRes.ok) {
        setError('Failed to load administrator console data.');
        return;
      }

      const overviewJson = (await overviewRes.json()) as { ok: boolean; overview: AdminOverview };
      const usersJson = (await usersRes.json()) as { ok: boolean; users: AuthUser[] };
      setOverview(overviewJson.overview);
      setUsers(usersJson.users);
      if (analyticsRes.ok) {
        const analyticsJson = (await analyticsRes.json()) as {
          ok: boolean;
          summary: AnalyticsSummary;
        };
        setAnalytics(analyticsJson.summary);
      }
    } catch {
      setError('Network error while loading admin console.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  async function handleRoleChange(userId: string, nextRole: UserRole) {
    setBusyId(userId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role: nextRole }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Failed to update user role.');
        return;
      }
      setNotice(`Updated user role to ${nextRole}.`);
      await loadAdminData();
    } catch {
      setError('Network error updating user role.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(userId: string, nextStatus: UserStatus) {
    setBusyId(userId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Failed to update user status.');
        return;
      }
      setNotice(`Updated account status to ${nextStatus}.`);
      await loadAdminData();
    } catch {
      setError('Network error updating account status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteResource(resourceId: string) {
    setBusyId(resourceId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/admin/resources/${resourceId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Failed to remove resource.');
        return;
      }
      setNotice('Verified resource removed from catalog.');
      onResourcesChanged();
      await loadAdminData();
    } catch {
      setError('Network error removing resource.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunAdminPipeline() {
    setBusyId('pipeline');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/admin/pipeline/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as {
        ok?: boolean;
        resources?: { valid_records: number; total_records: number };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error ?? 'Failed to run integrity pipeline.');
        return;
      }
      setNotice(
        `Integrity pipeline completed: ${json.resources?.valid_records ?? 0}/${json.resources?.total_records ?? 0} verified resources valid.`,
      );
      await loadAdminData();
    } catch {
      setError('Network error running integrity pipeline.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-console">
      <div className="card admin-banner">
        <div>
          <span className="admin-portal-pill">Admin Console</span>
          <h2 style={{ marginBottom: 4, marginTop: 8 }}>Platform Governance &amp; Audit</h2>
          <p className="muted" style={{ margin: 0 }}>
            Signed in as <strong>{currentUser.email}</strong>. Manage accounts, roles, verified
            resources, and security audit events.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void loadAdminData()}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleRunAdminPipeline()}
            disabled={busyId === 'pipeline'}
          >
            {busyId === 'pipeline' ? 'Running...' : 'Run Integrity Pipeline'}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
      {resourceLoadError && (
        <div className="alert-error" role="alert">
          Could not load verified resources: {resourceLoadError}
        </div>
      )}
      {notice && (
        <div className="alert-success" role="status">
          {notice}
        </div>
      )}

      {overview && (
        <div className="metrics-grid">
          <div className="metric-box">
            <div className="metric-label">Total Users</div>
            <div className="metric-value">{overview.total_users}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Active Users</div>
            <div className="metric-value">{overview.active_users}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Administrators</div>
            <div className="metric-value">{overview.admin_users}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Active Sessions</div>
            <div className="metric-value">{overview.active_sessions_count}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Logged Activities</div>
            <div className="metric-value">{overview.total_activities}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Verified Resources</div>
            <div className="metric-value">{overview.verified_resources_count}</div>
          </div>
        </div>
      )}

      {analytics && (
        <div className="card">
          <h3>First-Party Analytics (Opt-In)</h3>
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-label">Consented Page Views</div>
              <div className="metric-value">{analytics.page_views}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">CTA Clicks</div>
              <div className="metric-value">{analytics.cta_clicks}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Total Events</div>
              <div className="metric-value">{analytics.total_events}</div>
            </div>
          </div>
          {analytics.top_paths.length > 0 && (
            <p className="muted" style={{ margin: 0 }}>
              Top paths:{' '}
              {analytics.top_paths.map((p) => `${p.path} (${p.count})`).join(' · ')}
            </p>
          )}
        </div>
      )}

      <div className="card">
        <h3>User &amp; Role Management ({users.length})</h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Display Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isBusy = busyId === u.id;
                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.display_name}</strong>
                      {isSelf && <span className="self-tag">You</span>}
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`role-badge role-${u.role}`}>{u.role}</span>
                    </td>
                    <td>
                      <span className={`status-badge status-${u.status}`}>{u.status}</span>
                    </td>
                    <td className="muted">
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}
                    </td>
                    <td>
                      <div className="row">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={isBusy}
                          onClick={() =>
                            void handleRoleChange(u.id, u.role === 'admin' ? 'user' : 'admin')
                          }
                        >
                          {u.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                        </button>
                        <button
                          type="button"
                          className={`btn-sm ${u.status === 'active' ? 'btn-danger-outline' : 'btn-secondary'}`}
                          disabled={isBusy || isSelf}
                          title={isSelf ? 'Cannot disable your own account' : undefined}
                          onClick={() =>
                            void handleStatusChange(
                              u.id,
                              u.status === 'active' ? 'disabled' : 'active',
                            )
                          }
                        >
                          {u.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>Verified Learning Resources ({verifiedResources.length})</h3>
        {verifiedResources.length === 0 ? (
          <p className="muted">No verified learning resources stored yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Platform</th>
                  <th>URL</th>
                  <th>HTTP</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {verifiedResources.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>{r.platform_name}</td>
                    <td>
                      <a href={r.url} target="_blank" rel="noreferrer">
                        {r.url}
                      </a>
                    </td>
                    <td>{r.http_status}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-danger-outline btn-sm"
                        disabled={busyId === r.id}
                        onClick={() => void handleDeleteResource(r.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h3>Security &amp; Audit Log</h3>
        {!overview || overview.audit_logs.length === 0 ? (
          <p className="muted">No audit events recorded yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Event</th>
                  <th>Actor</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {overview.audit_logs.map((log) => (
                  <tr key={log.id}>
                    <td className="muted">{new Date(log.occurred_at).toLocaleString()}</td>
                    <td>
                      <code>{log.event_type}</code>
                    </td>
                    <td>{log.actor_email}</td>
                    <td>{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
