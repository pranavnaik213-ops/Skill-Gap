import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, LearningResourceRecord, UnavailableState } from '../shared/types.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthPage, type AuthMode } from './components/AuthPage.tsx';
import { CookieBanner } from './components/CookieBanner.tsx';
import { NotFoundPage } from './components/NotFoundPage.tsx';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage.tsx';
import { SkillGapAnalyzer } from './components/SkillGapAnalyzer.tsx';
import { StructuredGapAnalysis } from './components/StructuredGapAnalysis.tsx';
import { TermsPage } from './components/TermsPage.tsx';
import { trackAnalyticsEvent } from './utils/analytics.ts';
import { apiFetch } from './utils/api.ts';

const AUTH_STORAGE_KEY = 'skillpath_auth_token';

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'SkillPath — Skill Gap Learning Studio',
    description: 'Match real learning programs to your skill gaps and track weekly progress.',
  },
  '/skill-gap': {
    title: 'Skill Gap Analyser — SkillPath',
    description: 'Match real learning programs to your skill gaps and track weekly progress.',
  },
  '/gap-analysis': {
    title: 'Role Skills Gap Analysis — SkillPath',
    description: 'Compare your real current skills to a verified target role across 8 structured sections.',
  },
  '/login': {
    title: 'Sign In — SkillPath',
    description: 'Sign in to your SkillPath member or administrator account.',
  },
  '/admin': {
    title: 'Admin Console — SkillPath',
    description: 'Administrator governance, user management, and security audit logs.',
  },
  '/privacy': {
    title: 'Privacy Policy — SkillPath',
    description: 'How SkillPath handles account data, cookies, and first-party analytics.',
  },
  '/terms': {
    title: 'Terms & Conditions — SkillPath',
    description: 'SkillPath terms of use, Strict Data Integrity Policy, and governance.',
  },
};

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname || '/';
}

export function App() {
  const [currentPath, setCurrentPath] = useState(() => normalizePath(window.location.pathname));
  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(AUTH_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(Boolean(authToken));
  const [guestMode, setGuestMode] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>('login');
  const [authReturnPath, setAuthReturnPath] = useState('/');
  const [pendingProgramId, setPendingProgramId] = useState<string | null>(null);
  const [verifiedResources, setVerifiedResources] = useState<LearningResourceRecord[]>([]);
  const [resourceLoadError, setResourceLoadError] = useState<string | null>(null);

  const navigate = useCallback((path: string) => {
    const normalized = normalizePath(path);
    if (normalized !== window.location.pathname) window.history.pushState({}, '', normalized);
    setCurrentPath(normalized);
    if (normalized === '/login') setGuestMode(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    function handlePopState() {
      setCurrentPath(normalizePath(window.location.pathname));
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const meta = ROUTE_META[currentPath];
    document.title = meta?.title ?? '404 Page Not Found — SkillPath';
    const description = document.querySelector('meta[name="description"]');
    if (description && meta?.description) description.setAttribute('content', meta.description);
    void trackAnalyticsEvent('page_view', currentPath);
  }, [currentPath]);

  const loadVerifiedResources = useCallback(async () => {
    try {
      const response = await apiFetch('/api/resources');
      if (!response.ok) throw new Error(`Resource service returned HTTP ${response.status}`);
      const data = (await response.json()) as {
        resources: LearningResourceRecord[];
        unavailable?: UnavailableState;
      };
      setVerifiedResources(data.resources);
      setResourceLoadError(data.unavailable?.reason ?? null);
    } catch (error) {
      setResourceLoadError(error instanceof Error ? error.message : 'Resource service is unavailable.');
    }
  }, []);

  useEffect(() => {
    async function verifySession() {
      if (!authToken) {
        setAuthUser(null);
        setAuthChecking(false);
        return;
      }
      setAuthChecking(true);
      try {
        const response = await apiFetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (response.ok) {
          const data = (await response.json()) as { ok: boolean; user: AuthUser };
          setAuthUser(data.user);
        } else {
          window.localStorage.removeItem(AUTH_STORAGE_KEY);
          setAuthToken(null);
          setAuthUser(null);
        }
      } catch {
        setAuthUser(null);
      } finally {
        setAuthChecking(false);
      }
    }
    void verifySession();
  }, [authToken]);

  useEffect(() => {
    if (authUser?.role === 'admin') void loadVerifiedResources();
  }, [authUser?.role, loadVerifiedResources]);

  function handleAuthenticated(token: string, user: AuthUser) {
    window.localStorage.setItem(AUTH_STORAGE_KEY, token);
    setAuthToken(token);
    setAuthUser(user);
    setGuestMode(false);
    const destination = user.role === 'admin' && currentPath === '/login' ? '/admin' : authReturnPath;
    setAuthReturnPath('/');
    navigate(destination);
  }

  async function handleLogout() {
    if (authToken) {
      try {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Local sign-out must still complete if the server is unreachable.
      }
    }
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    setAuthToken(null);
    setAuthUser(null);
    setGuestMode(false);
    navigate('/login');
  }

  function handleProgramAuth(programId?: string) {
    setAuthModalMode('register');
    setAuthReturnPath('/skill-gap');
    setPendingProgramId(programId ?? null);
    navigate('/login');
  }

  const isKnownRoute = Boolean(ROUTE_META[currentPath]);
  const isLegalPage = currentPath === '/privacy' || currentPath === '/terms';
  const isPublicLearningPage =
    currentPath === '/' || currentPath === '/skill-gap' || currentPath === '/gap-analysis';
  const isAuthPage = currentPath === '/login' && !authUser && !guestMode;

  return (
    <div className="app-shell">
      <header className="app-header">
        <a
          href="/"
          className="brand brand-link"
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
        >
          <img
            src="/favicon.svg"
            alt="SkillPath learning studio logo"
            width={36}
            height={36}
            className="brand-logo"
          />
          <div>
            <h1>SkillPath</h1>
            <p>Real programs. Clear skill gaps. Weekly progress.</p>
          </div>
        </a>
        <div className="header-actions">
          <span className="integrity-pill">Self-reported progress, no invented scores</span>
          {authUser ? (
            <div className="user-session-pill">
              <span className="user-session-name">{authUser.display_name}</span>
              <span className={`role-badge role-${authUser.role}`}>{authUser.role}</span>
              <button type="button" className="btn-secondary btn-sm" onClick={() => void handleLogout()}>
                Sign Out
              </button>
            </div>
          ) : !isLegalPage ? (
            <div className="row">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => {
                  setAuthModalMode('login');
                  navigate('/login');
                }}
              >
                Member Login
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setAuthModalMode('admin');
                  navigate('/login');
                }}
              >
                Admin Login
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main>
        {isLegalPage ? (
          currentPath === '/privacy' ? (
            <PrivacyPolicyPage onNavigate={navigate} />
          ) : (
            <TermsPage onNavigate={navigate} />
          )
        ) : !isKnownRoute ? (
          <NotFoundPage requestedPath={currentPath} onNavigate={navigate} />
        ) : authChecking ? (
          <div className="card"><p className="muted">Verifying your session...</p></div>
        ) : isAuthPage ? (
          <AuthPage
            initialMode={authModalMode}
            onAuthenticated={handleAuthenticated}
            onContinueAsGuest={() => {
              setGuestMode(true);
              navigate('/');
            }}
          />
        ) : !authUser && !guestMode && !isPublicLearningPage ? (
          <AuthPage
            initialMode={authModalMode}
            onAuthenticated={handleAuthenticated}
            onContinueAsGuest={() => {
              setGuestMode(true);
              navigate('/');
            }}
          />
        ) : (
          <>
            <nav className="nav-tabs" aria-label="Primary navigation">
              <button
                type="button"
                className={`nav-tab ${currentPath !== '/admin' && currentPath !== '/gap-analysis' ? 'active' : ''}`}
                onClick={() => navigate('/skill-gap')}
              >
                Skill Gap &amp; Programs
              </button>
              <button
                type="button"
                className={`nav-tab ${currentPath === '/gap-analysis' ? 'active' : ''}`}
                onClick={() => navigate('/gap-analysis')}
              >
                Role Gap Analysis
              </button>
              {authUser?.role === 'admin' && (
                <button
                  type="button"
                  className={`nav-tab nav-tab-admin ${currentPath === '/admin' ? 'active' : ''}`}
                  onClick={() => navigate('/admin')}
                >
                  Admin Console
                </button>
              )}
            </nav>

            {currentPath === '/admin' ? (
              authUser?.role === 'admin' && authToken ? (
                <AdminDashboard
                  token={authToken}
                  currentUser={authUser}
                  verifiedResources={verifiedResources}
                  resourceLoadError={resourceLoadError}
                  onResourcesChanged={() => void loadVerifiedResources()}
                />
              ) : (
                <div className="card"><p className="error-text">Administrator access is required.</p></div>
              )
            ) : currentPath === '/gap-analysis' ? (
              <StructuredGapAnalysis
                token={authUser ? authToken : null}
                onRequestAuth={() => {
                  setAuthModalMode('register');
                  setAuthReturnPath('/gap-analysis');
                  navigate('/login');
                }}
              />
            ) : (
              <SkillGapAnalyzer
                token={authUser ? authToken : null}
                initialProgramId={pendingProgramId}
                onRequestAuth={handleProgramAuth}
                onProgramSelectionRestored={() => setPendingProgramId(null)}
              />
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <span className="muted">© {new Date().getFullYear()} SkillPath — Weekly Skill-Gap Learning</span>
        <nav className="footer-links" aria-label="Footer navigation">
          <a href="/privacy" onClick={(event) => { event.preventDefault(); navigate('/privacy'); }}>Privacy Policy</a>
          <a href="/terms" onClick={(event) => { event.preventDefault(); navigate('/terms'); }}>Terms &amp; Conditions</a>
          <a href="/sitemap.xml">Sitemap</a>
          <a href="/robots.txt">Robots.txt</a>
        </nav>
      </footer>

      <CookieBanner onNavigate={navigate} />
    </div>
  );
}
