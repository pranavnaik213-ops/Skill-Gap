import { useCallback, useEffect, useMemo, useState } from 'react';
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

type AdminTab = 'users' | 'resources' | 'audit';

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
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [userSearch, setUserSearch] = useState('');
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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    );
  }, [users, userSearch]);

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
        `Integrity check completed: ${json.resources?.valid_records ?? 0}/${json.resources?.total_records ?? 0} verified resources valid.`,
      );
      await loadAdminData();
    } catch {
      setError('Network error running integrity check.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-console" aria-busy={loading}>
      <section className="card admin-banner">
        <div className="admin-banner-copy">
          <span className="admin-portal-pill">Admin Console</span>
          <h2>Platform Overview</h2>
          <p className="admin-description">
            Manage accounts, verified resources, and platform activity.
          </p>
          <p className="muted admin-signed-in">
            Signed in as <strong>{currentUser.email}</strong>
          </p>
        </div>
        <div className="admin-banner-actions">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => void loadAdminData()}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => void handleRunAdminPipeline()}
            disabled={busyId === 'pipeline'}
          >
            {busyId === 'pipeline' ? 'Checking...' : 'Run Integrity Check'}
          </button>
        </div>
      </section>

      {error && <div className="alert-error" role="alert">{error}</div>}
      {resourceLoadError && (
        <div className="alert-error" role="alert">
          Could not load verified resources: {resourceLoadError}
        </div>
      )}
      {notice && <div className="alert-success" role="status">{notice}</div>}

      {overview && (
        <section className="metrics-grid admin-metrics" aria-label="Platform metrics">
          <div className="metric-box">
            <div className="metric-label">Total Users</div>
            <div className="metric-value">{overview.total_users}</div>
            <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
              {overview.active_users} active · {overview.admin_users} admin
            </div>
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
        </section>
      )}

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'users'}
          className="admin-tab"
          onClick={() => setActiveTab('users')}
        >
          Users &amp; Roles ({users.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'resources'}
          className="admin-tab"
          onClick={() => setActiveTab('resources')}
        >
          Verified Resources ({verifiedResources.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className="admin-tab"
          onClick={() => setActiveTab('audit')}
        >
          Audit &amp; Analytics
        </button>
      </div>

      {activeTab === 'users' && (
        <section className="card admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h3>User &amp; Role Management</h3>
              <p className="muted">Search accounts and manage access.</p>
            </div>
            <input
              type="search"
              aria-label="Filter users"
              placeholder="Search name, email, or role..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="gap-filter-input admin-search"
            />
          </div>
          {filteredUsers.length === 0 ? (
            <div className="admin-empty-state">
              <strong>{userSearch.trim() ? 'No matching accounts' : 'No member accounts yet'}</strong>
              <p className="muted">
                {userSearch.trim()
                  ? 'Try another name, email, or role.'
                  : 'New member accounts will appear here.'}
              </p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last Login</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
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
                              {u.role === 'admin' ? 'Demote' : 'Make Admin'}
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
          )}
        </section>
      )}

      {activeTab === 'resources' && (
        <section className="card admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h3>Verified Learning Resources</h3>
              <p className="muted">Review resources available in the catalog.</p>
            </div>
          </div>
          {verifiedResources.length === 0 ? (
            <div className="admin-empty-state">
              <strong>No verified resources yet</strong>
              <p className="muted">Verified resources will appear here when available.</p>
            </div>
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
        </section>
      )}

      {activeTab === 'audit' && (
        <div className="admin-audit">
          {analytics && (
            <section className="card admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h3>First-Party Analytics</h3>
                  <p className="muted">Aggregated activity from consented analytics events.</p>
                </div>
              </div>
              <div className="metrics-grid" style={{ marginBottom: analytics.top_paths.length > 0 ? 12 : 0 }}>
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
                <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                  Top paths: {analytics.top_paths.map((p) => `${p.path} (${p.count})`).join(' · ')}
                </p>
              )}
            </section>
          )}

          <section className="card admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h3>Security &amp; Audit Log</h3>
                <p className="muted">Recent account and platform security events.</p>
              </div>
            </div>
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
                        <td><code>{log.event_type}</code></td>
                        <td>{log.actor_email}</td>
                        <td>{log.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
