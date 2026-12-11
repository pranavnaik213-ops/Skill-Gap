import { useState } from 'react';
import type { AuthUser } from '../../shared/types.ts';
import { trackAnalyticsEvent } from '../utils/analytics.ts';
import { apiFetch } from '../utils/api.ts';

export type AuthMode = 'login' | 'register' | 'admin';

interface AuthPageProps {
  initialMode?: AuthMode;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onContinueAsGuest?: () => void;
}

interface FieldErrors {
  displayName?: string;
  email?: string;
  password?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthPage({
  initialMode = 'login',
  onAuthenticated,
  onContinueAsGuest,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setFieldErrors({});
  }

  function validateForm(): boolean {
    const next: FieldErrors = {};
    if (mode === 'register' && displayName.trim().length < 2) {
      next.displayName = 'Display name must be at least 2 characters.';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (mode === 'register' && password.length < 8) {
      next.password = 'Password must be at least 8 characters long.';
    } else if (password.length === 0) {
      next.password = 'Password is required.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function handlePrimaryCta() {
    void trackAnalyticsEvent('cta_click', '/login', 'hero_start_skillpath');
    switchMode('register');
    const nameInput = document.getElementById('auth-display-name');
    if (nameInput) nameInput.focus();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!validateForm()) return;

    setLoading(true);
    try {
      const endpoint =
        mode === 'register'
          ? '/api/auth/register'
          : mode === 'admin'
            ? '/api/auth/admin/login'
            : '/api/auth/login';

      const payload =
        mode === 'register'
          ? {
              email: email.trim(),
              password,
              display_name: displayName.trim(),
              sp_hp_field: honeypotWebsite,
            }
          : {
              email: email.trim(),
              password,
              sp_hp_field: honeypotWebsite,
            };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const rawText = await res.text();
      let data: {
        ok?: boolean;
        token?: string;
        user?: AuthUser;
        error?: string;
      } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as typeof data;
        } catch {
          setError(
            `Authentication server returned an unexpected response (HTTP ${res.status}). Check that the backend API is running.`,
          );
          return;
        }
      }

      if (!res.ok || !data.ok || !data.token || !data.user) {
        setError(data.error ?? `Authentication failed (HTTP ${res.status}). Please check your credentials.`);
        return;
      }

      onAuthenticated(data.token, data.user);
    } catch {
      setError('Unable to reach authentication server. Ensure the backend API is running and reachable.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <section className="auth-hero">
        <div className="auth-hero-badge">Weekly learning, made actionable</div>
        <h2>Build skills with a plan.</h2>
        <p className="auth-hero-lead">
          Find a real course for your skill gaps, follow a week-by-week checklist, and record
          self-assessments and study time as you learn.
        </p>

        <div className="hero-cta-wrap">
          <button type="button" className="btn-cta" onClick={handlePrimaryCta}>
            Start learning →
          </button>
        </div>

        <ul className="auth-feature-list">
          <li>
            <strong>Real learning programs</strong>
            <span>Choose from trusted provider courses and see which weeks cover your skill gaps.</span>
          </li>
          <li>
            <strong>Useful weekly tracking</strong>
            <span>Check off lesson topics, log study minutes, and review your skill timeline.</span>
          </li>
          <li>
            <strong>Private and honest by design</strong>
            <span>Your learning records stay in your account; assessments are self-reported.</span>
          </li>
        </ul>

        {onContinueAsGuest && (
          <button type="button" className="btn-ghost" onClick={onContinueAsGuest}>
            Explore courses as a guest →
          </button>
        )}
      </section>

      <section className={`auth-card ${mode === 'admin' ? 'auth-card-admin' : ''}`}>
        <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-mode-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Member Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-mode-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Create Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'admin'}
            className={`auth-mode-tab auth-mode-tab-admin ${mode === 'admin' ? 'active' : ''}`}
            onClick={() => switchMode('admin')}
          >
            Admin Login
          </button>
        </div>

        <div className="auth-card-header">
          {mode === 'admin' && <span className="admin-portal-pill">Administrator Portal</span>}
          <h3>
            {mode === 'login'
              ? 'Sign in to SkillPath'
              : mode === 'register'
                ? 'Create your SkillPath account'
                : 'Administrator Sign In'}
          </h3>
          <p className="muted">
            {mode === 'login'
              ? 'Sign in to continue your private learning plans and weekly progress.'
              : mode === 'register'
                ? 'Create an account to save programs, checklists, skill assessments, and study time.'
                : 'Restricted to authorized administrators. Sign in with your configured admin account.'}
          </p>
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          {/* Honeypot field for spam/bot protection (non-autofillable name) */}
          <div className="honeypot-field" aria-hidden="true">
            <label htmlFor="auth-sp-hp">Leave this field empty</label>
            <input
              id="auth-sp-hp"
              type="text"
              name="sp_hp_field"
              tabIndex={-1}
              autoComplete="nope"
              data-lpignore="true"
              data-1p-ignore="true"
              value={honeypotWebsite}
              onChange={(e) => setHoneypotWebsite(e.target.value)}
            />
          </div>

          {mode === 'register' && (
            <div className="field-group">
              <label htmlFor="auth-display-name">Display Name</label>
              <input
                id="auth-display-name"
                type="text"
                required
                aria-invalid={Boolean(fieldErrors.displayName)}
                placeholder="e.g. Pranav Sharma"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="name"
              />
              {fieldErrors.displayName && (
                <span className="field-error" role="alert">
                  {fieldErrors.displayName}
                </span>
              )}
            </div>
          )}

          <div className="field-group">
            <label htmlFor="auth-email">
              {mode === 'admin' ? 'Administrator Email' : 'Email Address'}
            </label>
            <input
              id="auth-email"
              type="email"
              required
              aria-invalid={Boolean(fieldErrors.email)}
              placeholder={mode === 'admin' ? 'admin@yourdomain.com' : 'you@example.com'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            {fieldErrors.email && (
              <span className="field-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="auth-password">Password</label>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                aria-invalid={Boolean(fieldErrors.password)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="btn-toggle-pw"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.password && (
              <span className="field-error" role="alert">
                {fieldErrors.password}
              </span>
            )}
          </div>

          <button
            type="submit"
            className={`btn-full ${mode === 'admin' ? 'btn-admin-submit' : 'btn-primary'}`}
            disabled={loading}
          >
            {loading
              ? 'Authenticating...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : 'Sign In to Admin Console'}
          </button>
        </form>
      </section>
    </div>
  );
}
