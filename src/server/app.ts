import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { calculateDashboardMetrics } from '../pipeline/dashboardCalculator.js';
import { validateRecordBatch } from '../pipeline/validator.js';
import type {
  AdminOverview,
  AnalyticsEventRecord,
  AnalyticsSummary,
  AuthUser,
  GapAnalysisSkillEntry,
  GapSkillCategory,
  GapSkillPriority,
  LearningProgramEvidence,
  LearningProgram,
  LearningProgramSkill,
  LearningProgramWeek,
  LearningProgramWeekProgress,
  RoleGapAnalysis,
  UnavailableState,
  UserAccountRecord,
  UserActivityEvent,
  UserProfile,
  UserRole,
  UserStatus,
} from '../shared/types.js';
import {
  createSession,
  ensureDefaultAdmin,
  extractBearerToken,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  recordAuditLog,
  resolveSessionUser,
  toPublicUser,
  verifyPassword,
} from './auth.js';
import { searchEscoOccupations, searchEscoSkills } from './connectors/escoConnector.js';
import { searchGitHubRepos } from './connectors/githubConnector.js';
import { verifyLearningResource } from './connectors/resourceVerifier.js';
import { buildSourceRegistry } from './connectors/sourceRegistry.js';
import {
  checkAccountLock,
  clearFailedLogins,
  createRateLimiter,
  isBotSubmission,
  recordFailedLogin,
  securityHeadersAndHttps,
} from './security.js';
import { JsonStore, type SkillPathStore } from './store.js';

export async function verifyStoredResources(
  store: SkillPathStore,
  fetchFn: typeof fetch = fetch,
): Promise<{ checked: number; verified: number; unavailable: number; checked_at: string }> {
  const current = await store.read();
  const checkedAt = new Date().toISOString();
  if (current.verified_resources.length === 0) {
    return { checked: 0, verified: 0, unavailable: 0, checked_at: checkedAt };
  }
  const results = await Promise.all(
    current.verified_resources.map((resource) =>
      verifyLearningResource({ url: resource.url }, fetchFn),
    ),
  );
  const byId = new Map(
    current.verified_resources.flatMap((resource, index) => {
      const result = results[index];
      return result ? [[resource.id, result] as const] : [];
    }),
  );
  const verifiedCount = results.filter((result) => result?.ok).length;
  const unavailableCount = results.filter((result) => result && !result.ok).length;
  await store.update((latest) => ({
    ...latest,
    verified_resources: latest.verified_resources.map((resource) => {
      const result = byId.get(resource.id);
      if (!result) return resource;
      if (result.ok) return result.record;
      return {
        ...resource,
        provenance: { ...resource.provenance, verification_status: 'unavailable' as const },
      };
    }),
    last_successful_updates: verifiedCount > 0
      ? { ...latest.last_successful_updates, course: checkedAt }
      : latest.last_successful_updates,
  }));
  return { checked: results.length, verified: verifiedCount, unavailable: unavailableCount, checked_at: checkedAt };
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function createApp(store: SkillPathStore = new JsonStore(), fetchFn: typeof fetch = fetch) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeadersAndHttps);
  const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(
    cors(
      allowedOrigins.length > 0
        ? { origin: allowedOrigins, credentials: false }
        : undefined,
    ),
  );
  app.use(express.json());

  const authRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30 });

  async function getAuthenticatedUser(req: express.Request): Promise<AuthUser | null> {
    const token = extractBearerToken(req);
    if (!token) return null;
    return resolveSessionUser(store, token);
  }

  async function requireAdmin(
    req: express.Request,
    res: express.Response,
  ): Promise<AuthUser | null> {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return null;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'Administrator privileges required.' });
      return null;
    }
    return user;
  }

  function toUserProfile(user: AuthUser): UserProfile {
    return {
      id: user.id,
      display_name: user.display_name,
      target_occupation_uri: user.target_occupation_uri,
      target_occupation_title: user.target_occupation_title,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }

  app.get('/api/health', async (_req, res) => {
    const database = store.healthCheck
      ? await store.healthCheck()
      : { backend: 'unknown', connected: true };
    res.status(database.connected ? 200 : 503).json({
      status: database.connected ? 'ok' : 'degraded',
      database,
      timestamp: new Date().toISOString(),
    });
  });

  // --- Authentication Routes ---

  app.post('/api/auth/register', authRateLimiter, async (req, res) => {
    if (isBotSubmission(req.body)) {
      res.status(400).json({ ok: false, error: 'Automated spam submission rejected.' });
      return;
    }
    await ensureDefaultAdmin(store);
    const body = req.body as {
      email?: string;
      password?: string;
      display_name?: string;
    };

    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ ok: false, error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ ok: false, error: 'Display name is required.' });
      return;
    }

    const existingData = await store.read();
    if (existingData.users.some((u) => u.email === email)) {
      res.status(409).json({ ok: false, error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const newUser: UserAccountRecord = {
      id: crypto.randomUUID(),
      email,
      display_name: displayName,
      role: 'user',
      status: 'active',
      target_occupation_uri: null,
      target_occupation_title: null,
      created_at: now,
      updated_at: now,
      last_login_at: now,
      password_hash: hashPassword(password),
    };

    await store.update((curr) => ({
      ...curr,
      users: [newUser, ...curr.users],
    }));

    const session = await createSession(store, newUser.id);
    await recordAuditLog(store, {
      event_type: 'user_registered',
      actor_user_id: newUser.id,
      actor_email: newUser.email,
      target_id: newUser.id,
      detail: `New member account registered (${newUser.display_name})`,
    });

    res.status(201).json({
      ok: true,
      token: session.token,
      user: toPublicUser(newUser),
    });
  });

  app.post('/api/auth/login', authRateLimiter, async (req, res) => {
    if (isBotSubmission(req.body)) {
      res.status(400).json({ ok: false, error: 'Automated spam submission rejected.' });
      return;
    }
    await ensureDefaultAdmin(store);
    const body = req.body as { email?: string; password?: string };
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ ok: false, error: 'Email and password are required.' });
      return;
    }

    const lockedForSeconds = checkAccountLock(email);
    if (lockedForSeconds !== null) {
      res.setHeader('Retry-After', String(lockedForSeconds));
      res.status(429).json({
        ok: false,
        error: 'Too many failed login attempts. Please try again later.',
      });
      return;
    }

    const data = await store.read();
    const user = data.users.find((u) => u.email === email);

    if (!user || !verifyPassword(password, user.password_hash)) {
      recordFailedLogin(email);
      await recordAuditLog(store, {
        event_type: 'login_failed',
        actor_user_id: user?.id ?? null,
        actor_email: email,
        detail: 'Invalid email or password on member login',
      });
      res.status(401).json({ ok: false, error: 'Invalid email or password.' });
      return;
    }

    clearFailedLogins(email);

    if (user.status !== 'active') {
      await recordAuditLog(store, {
        event_type: 'login_failed',
        actor_user_id: user.id,
        actor_email: user.email,
        detail: 'Blocked login attempt on disabled account',
      });
      res.status(403).json({ ok: false, error: 'This account has been disabled by an administrator.' });
      return;
    }

    const now = new Date().toISOString();
    let updatedUser = user;
    await store.update((curr) => ({
      ...curr,
      users: curr.users.map((u) => {
        if (u.id !== user.id) return u;
        updatedUser = { ...u, last_login_at: now, updated_at: now };
        return updatedUser;
      }),
    }));

    const session = await createSession(store, user.id);
    await recordAuditLog(store, {
      event_type: 'login_success',
      actor_user_id: user.id,
      actor_email: user.email,
      detail: `Member signed in (${user.role})`,
    });

    res.json({
      ok: true,
      token: session.token,
      user: toPublicUser(updatedUser),
    });
  });

  app.post('/api/auth/admin/login', authRateLimiter, async (req, res) => {
    if (isBotSubmission(req.body)) {
      res.status(400).json({ ok: false, error: 'Automated spam submission rejected.' });
      return;
    }
    await ensureDefaultAdmin(store);
    const body = req.body as { email?: string; password?: string };
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ ok: false, error: 'Administrator email and password are required.' });
      return;
    }

    const lockedForSeconds = checkAccountLock(email);
    if (lockedForSeconds !== null) {
      res.setHeader('Retry-After', String(lockedForSeconds));
      res.status(429).json({
        ok: false,
        error: 'Too many failed administrator login attempts. Please try again later.',
      });
      return;
    }

    const data = await store.read();
    if (
      process.env.NODE_ENV === 'production' &&
      !process.env.SKILLPATH_ADMIN_PASSWORD &&
      !data.users.some((u) => u.role === 'admin')
    ) {
      res.status(503).json({
        ok: false,
        error:
          'Administrator account is not configured on this server. Set SKILLPATH_ADMIN_PASSWORD in environment variables.',
      });
      return;
    }

    const user = data.users.find((u) => u.email === email);

    if (!user || !verifyPassword(password, user.password_hash)) {
      recordFailedLogin(email);
      await recordAuditLog(store, {
        event_type: 'admin_login_failed',
        actor_user_id: user?.id ?? null,
        actor_email: email,
        detail: 'Invalid credentials on admin portal login',
      });
      res.status(401).json({ ok: false, error: 'Invalid administrator credentials.' });
      return;
    }

    clearFailedLogins(email);

    if (user.role !== 'admin') {
      await recordAuditLog(store, {
        event_type: 'admin_login_failed',
        actor_user_id: user.id,
        actor_email: user.email,
        detail: 'Non-admin user attempted admin portal login',
      });
      res.status(403).json({ ok: false, error: 'Administrator privileges are required for this portal.' });
      return;
    }

    if (user.status !== 'active') {
      await recordAuditLog(store, {
        event_type: 'admin_login_failed',
        actor_user_id: user.id,
        actor_email: user.email,
        detail: 'Disabled admin account attempted login',
      });
      res.status(403).json({ ok: false, error: 'This administrator account is disabled.' });
      return;
    }

    const now = new Date().toISOString();
    let updatedUser = user;
    await store.update((curr) => ({
      ...curr,
      users: curr.users.map((u) => {
        if (u.id !== user.id) return u;
        updatedUser = { ...u, last_login_at: now, updated_at: now };
        return updatedUser;
      }),
    }));

    const session = await createSession(store, user.id);
    await recordAuditLog(store, {
      event_type: 'admin_login_success',
      actor_user_id: user.id,
      actor_email: user.email,
      detail: 'Administrator signed in to Admin Console',
    });

    res.json({
      ok: true,
      token: session.token,
      user: toPublicUser(updatedUser),
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Not authenticated.' });
      return;
    }
    res.json({ ok: true, user });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = extractBearerToken(req);
    const user = token ? await resolveSessionUser(store, token) : null;
    if (token) {
      await store.update((curr) => ({
        ...curr,
        sessions: curr.sessions.filter((s) => s.token !== token),
      }));
    }
    if (user) {
      await recordAuditLog(store, {
        event_type: 'logout',
        actor_user_id: user.id,
        actor_email: user.email,
        detail: 'User signed out',
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/registry', async (_req, res) => {
    const data = await store.read();
    res.json({
      checked_at: new Date().toISOString(),
      entries: buildSourceRegistry(data),
    });
  });

  app.get('/api/occupations', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await store.read();
    const result = await searchEscoOccupations(
      q,
      data.last_successful_updates.occupation ?? null,
      fetchFn,
    );

    if (result.ok && result.data.length > 0) {
      await store.update((curr) => ({
        ...curr,
        last_successful_updates: {
          ...curr.last_successful_updates,
          occupation: result.provenance_summary.retrieved_at,
        },
      }));
    }

    res.json(result);
  });

  app.get('/api/skills', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await store.read();
    const result = await searchEscoSkills(
      q,
      data.last_successful_updates.skill ?? null,
      fetchFn,
    );

    if (result.ok && result.data.length > 0) {
      await store.update((curr) => ({
        ...curr,
        last_successful_updates: {
          ...curr.last_successful_updates,
          skill: result.provenance_summary.retrieved_at,
        },
      }));
    }

    res.json(result);
  });

  app.get('/api/github', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await store.read();
    const result = await searchGitHubRepos(
      q,
      data.last_successful_updates.github_project ?? null,
      fetchFn,
    );

    if (result.ok && result.data.length > 0) {
      await store.update((curr) => ({
        ...curr,
        last_successful_updates: {
          ...curr.last_successful_updates,
          github_project: result.provenance_summary.retrieved_at,
        },
      }));
    }

    res.json(result);
  });

  app.get('/api/resources', async (_req, res) => {
    const data = await store.read();
    const { valid, report } = validateRecordBatch(data.verified_resources, {
      getCanonicalKey: (r) => r.url,
      getPrimaryUrl: (r) => r.url,
    });
    const unavailable: UnavailableState | undefined =
      valid.length === 0 && data.verified_resources.length > 0
        ? {
            status: 'unavailable',
            source_name: 'Configured learning resource publishers',
            source_url: 'https://www.freecodecamp.org/',
            data_category: 'course',
            reason: 'No stored resource passed the current verification and freshness checks.',
            last_successful_update: data.last_successful_updates.course ?? null,
            retryable: true,
            checked_at: report.checked_at,
          }
        : undefined;
    res.json({
      resources: valid.map((resource) => ({
        ...resource,
        pricing: 'unknown' as const,
        difficulty: 'unspecified' as const,
      })),
      validation_report: report,
      unavailable,
    });
  });

  app.post('/api/resources/verify', async (req, res) => {
    const body = req.body as {
      url?: string;
      title?: string;
      pricing?: 'free' | 'paid' | 'freemium' | 'unknown';
      difficulty?: 'beginner' | 'intermediate' | 'advanced' | 'unspecified';
    };

    if (!body.url || typeof body.url !== 'string') {
      res.status(400).json({ ok: false, error: 'A valid resource URL is required.' });
      return;
    }

    const result = await verifyLearningResource(
      {
        url: body.url,
        title: body.title,
        pricing: body.pricing,
        difficulty: body.difficulty,
      },
      fetchFn,
    );

    if (!result.ok) {
      res.status(422).json(result);
      return;
    }

    await store.update((curr) => {
      const existing = curr.verified_resources.filter((r) => r.url !== result.record.url);
      return {
        ...curr,
        verified_resources: [result.record, ...existing],
        last_successful_updates: {
          ...curr.last_successful_updates,
          course: result.record.provenance.last_verified_at,
        },
      };
    });

    res.json({ ok: true, record: result.record });
  });

  app.get('/api/jobs', async (_req, res) => {
    const data = await store.read();
    if (data.verified_jobs.length === 0) {
      const unavailable: UnavailableState = {
        status: 'unavailable',
        source_name: 'National Career Service (NCS) & Authorized Job Feeds',
        source_url: 'https://www.ncs.gov.in/',
        data_category: 'job_listing',
        reason:
          'No authorized live job API feed is configured. Per Strict Data Integrity Policy, SkillPath does not generate synthetic job listings.',
        last_successful_update: data.last_successful_updates.job_listing ?? null,
        retryable: true,
        checked_at: new Date().toISOString(),
      };
      res.json({ ok: false, unavailable });
      return;
    }

    const activeJobs = data.verified_jobs.filter((job) => job.is_active);
    const { valid } = validateRecordBatch(activeJobs, {
      getCanonicalKey: (j) => j.posting_url,
      getPrimaryUrl: (j) => j.posting_url,
    });

    res.json({
      ok: true,
      data: valid,
      provenance_summary: {
        total: valid.length,
        verified: valid.length,
        retrieved_at: new Date().toISOString(),
      },
    });
  });

  app.get('/api/statistics', async (_req, res) => {
    const data = await store.read();
    const unavailable: UnavailableState = {
      status: 'unavailable',
      source_name: 'MoSPI Periodic Labour Force Survey (PLFS)',
      source_url: 'https://api.mospi.gov.in/plfs',
      data_category: 'salary_statistic',
      reason:
        'No authorized MoSPI API token or verified dataset import is configured in this installation. Per Strict Data Integrity Policy, no salary ranges or growth statistics are fabricated.',
      last_successful_update: data.last_successful_updates.salary_statistic ?? null,
      retryable: true,
      checked_at: new Date().toISOString(),
    };
    res.json({ ok: false, unavailable });
  });

  app.get('/api/dashboard', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.json(calculateDashboardMetrics(null, []));
      return;
    }
    const data = await store.read();
    const userActivities = data.activities.filter((a) => a.user_id === authUser.id);
    res.json(calculateDashboardMetrics(toUserProfile(authUser), userActivities));
  });

  app.post('/api/profile', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to create a private progress profile.' });
      return;
    }
    const body = req.body as {
      display_name?: string;
      target_occupation_uri?: string | null;
      target_occupation_title?: string | null;
    };

    const displayName = body.display_name?.trim();
    if (!displayName) {
      res.status(400).json({ error: 'display_name is required' });
      return;
    }

    const now = new Date().toISOString();

      let updatedUserRecord: UserAccountRecord | null = null;
      const updated = await store.update((curr) => ({
        ...curr,
        users: curr.users.map((u) => {
          if (u.id !== authUser.id) return u;
          updatedUserRecord = {
            ...u,
            display_name: displayName,
            target_occupation_uri: body.target_occupation_uri ?? u.target_occupation_uri,
            target_occupation_title: body.target_occupation_title ?? u.target_occupation_title,
            updated_at: now,
          };
          return updatedUserRecord;
        }),
        last_successful_updates: {
          ...curr.last_successful_updates,
          dashboard_metric: now,
        },
      }));
      const profile = updatedUserRecord ? toUserProfile(toPublicUser(updatedUserRecord)) : toUserProfile(authUser);
      const userActivities = updated.activities.filter((a) => a.user_id === authUser.id);
      res.json(calculateDashboardMetrics(profile, userActivities));
      return;

  });

  app.post('/api/activity', async (req, res) => {
    const body = req.body as Partial<UserActivityEvent>;
    const allowedTypes = new Set<UserActivityEvent['type']>([
      'assessment_completed',
      'study_session_logged',
      'resource_completed',
      'occupation_saved',
    ]);
    if (!body.type || !allowedTypes.has(body.type) || typeof body.label !== 'string' || !body.label.trim()) {
      res.status(400).json({ error: 'A supported activity type and label are required.' });
      return;
    }
    if (body.type === 'study_session_logged' &&
        (!Number.isInteger(body.duration_minutes) || (body.duration_minutes ?? 0) < 1 || (body.duration_minutes ?? 0) > 1440)) {
      res.status(400).json({ error: 'Study duration must be between 1 and 1440 minutes.' });
      return;
    }
    if (body.type === 'assessment_completed' &&
        (typeof body.score_percent !== 'number' || !Number.isFinite(body.score_percent) || body.score_percent < 0 || body.score_percent > 100)) {
      res.status(400).json({ error: 'A self-reported assessment score from 0 to 100 is required.' });
      return;
    }

    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to record private learning activity.' });
      return;
    }
    const now = new Date().toISOString();
    const currentStore = await store.read();
    let activityLabel = body.label.trim().slice(0, 160);
    let verifiedSourceUrl: string | undefined;
    if (body.type === 'occupation_saved') {
      const result = await searchEscoOccupations(
        activityLabel,
        currentStore.last_successful_updates.occupation ?? null,
        fetchFn,
      );
      if (!result.ok) {
        res.status(503).json({ error: 'ESCO is unavailable; the occupation was not saved.' });
        return;
      }
      const occupation = result.data.find((item) => item.provenance.source_url === body.verified_source_url);
      if (!occupation) {
        res.status(400).json({ error: 'The occupation could not be verified against the live ESCO source.' });
        return;
      }
      activityLabel = occupation.title;
      verifiedSourceUrl = occupation.provenance.source_url;
    }
    if (body.type === 'resource_completed') {
      const resource = currentStore.verified_resources.find(
        (item) => item.url === body.verified_source_url &&
          item.provenance.verification_status === 'verified',
      );
      if (!resource) {
        res.status(400).json({ error: 'Choose a resource that SkillPath has verified and saved.' });
        return;
      }
      activityLabel = resource.title;
      verifiedSourceUrl = resource.url;
    }
    const event: UserActivityEvent = {
      id: crypto.randomUUID(),
      user_id: authUser.id,
      type: body.type,
      label: activityLabel,
      detail: body.type === 'assessment_completed' ? 'Self-reported assessment activity' : '',
      duration_minutes: body.type === 'study_session_logged' ? body.duration_minutes : undefined,
      score_percent: body.type === 'assessment_completed' ? body.score_percent : undefined,
      verified_source_url: verifiedSourceUrl,
      occurred_at: now,
    };

    const updated = await store.update((curr) => ({
      ...curr,
      activities: [event, ...curr.activities],
      last_successful_updates: {
        ...curr.last_successful_updates,
        dashboard_metric: now,
      },
    }));

    const userActivities = updated.activities.filter((a) => a.user_id === authUser.id);
    res.json(calculateDashboardMetrics(toUserProfile(authUser), userActivities));
  });

  app.get('/api/learning-programs', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to view private learning programs.' });
      return;
    }
    const data = await store.read();
    res.json({
      programs: data.learning_programs.filter((program) => program.user_id === authUser.id),
    });
  });

  app.post('/api/learning-programs', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to create a private learning program.' });
      return;
    }
    const body = req.body as {
      title?: unknown;
      target_role?: unknown;
      duration_weeks?: unknown;
      skills?: unknown;
      source_name?: unknown;
      source_url?: unknown;
      weekly_plan?: unknown;
      certification_objectives?: unknown;
    };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const targetRole = typeof body.target_role === 'string' ? body.target_role.trim() : '';
    if (!title || title.length > 100 || !targetRole || targetRole.length > 120) {
      res.status(400).json({ error: 'Program name (up to 100 characters) and target role (up to 120 characters) are required.' });
      return;
    }
    if (!Number.isInteger(body.duration_weeks) || (body.duration_weeks as number) < 2 || (body.duration_weeks as number) > 52) {
      res.status(400).json({ error: 'Program duration must be between 2 and 52 weeks.' });
      return;
    }
    if (!Array.isArray(body.skills) || body.skills.length < 1 || body.skills.length > 20) {
      res.status(400).json({ error: 'Add between 1 and 20 skills to the program.' });
      return;
    }

    const skills: LearningProgramSkill[] = [];
    const seenSkills = new Set<string>();
    for (const input of body.skills) {
      if (!input || typeof input !== 'object') {
        res.status(400).json({ error: 'Each skill needs a name, starting level, and target level.' });
        return;
      }
      const skill = input as Record<string, unknown>;
      const name = typeof skill.name === 'string' ? skill.name.trim() : '';
      const relatedWeekNumbers = skill.related_week_numbers;
      if (!name || name.length > 80 ||
          !Number.isInteger(skill.starting_level) || (skill.starting_level as number) < 0 || (skill.starting_level as number) > 4 ||
          !Number.isInteger(skill.target_level) || (skill.target_level as number) < 1 || (skill.target_level as number) > 4 ||
          (skill.target_level as number) < (skill.starting_level as number) ||
          (relatedWeekNumbers !== undefined && (!Array.isArray(relatedWeekNumbers) ||
            relatedWeekNumbers.length > (body.duration_weeks as number) ||
            relatedWeekNumbers.some((week) => !Number.isInteger(week) || (week as number) < 1 || (week as number) > (body.duration_weeks as number)) ||
            new Set(relatedWeekNumbers).size !== relatedWeekNumbers.length))) {
        res.status(400).json({ error: 'Each skill must have a unique name and a target level at or above its starting level (levels 0–4).' });
        return;
      }
      const normalizedName = name.toLocaleLowerCase();
      if (seenSkills.has(normalizedName)) {
        res.status(400).json({ error: 'Skill names must be unique within a program.' });
        return;
      }
      seenSkills.add(normalizedName);
      skills.push({
        id: crypto.randomUUID(),
        name,
        starting_level: skill.starting_level as number,
        target_level: skill.target_level as number,
        related_week_numbers: Array.isArray(relatedWeekNumbers) ? relatedWeekNumbers as number[] : undefined,
      });
    }

    let sourceName: string | undefined;
    let sourceUrl: string | undefined;
    if (body.source_name !== undefined || body.source_url !== undefined) {
      if (typeof body.source_name !== 'string' || !body.source_name.trim() || body.source_name.length > 100 ||
          typeof body.source_url !== 'string' || !isHttpsUrl(body.source_url)) {
        res.status(400).json({ error: 'Learning source must include a name and a valid HTTPS URL.' });
        return;
      }
      sourceName = body.source_name.trim();
      sourceUrl = body.source_url;
    }

    let weeklyPlan: LearningProgramWeek[] | undefined;
    if (body.weekly_plan !== undefined) {
      if (!Array.isArray(body.weekly_plan) || body.weekly_plan.length !== body.duration_weeks) {
        res.status(400).json({ error: 'A weekly plan must contain one valid entry for every program week.' });
        return;
      }
      weeklyPlan = [];
      for (const [index, input] of body.weekly_plan.entries()) {
        if (!input || typeof input !== 'object') {
          res.status(400).json({ error: 'Each weekly plan entry must include a title, focus topics, and HTTPS resource URL.' });
          return;
        }
        const week = input as Record<string, unknown>;
        if (week.week_number !== index + 1 ||
            typeof week.title !== 'string' || !week.title.trim() || week.title.length > 120 ||
            !Array.isArray(week.focus) || week.focus.length < 1 || week.focus.length > 5 ||
            week.focus.some((topic) => typeof topic !== 'string' || !topic.trim() || topic.length > 160) ||
            typeof week.resource_url !== 'string' || !isHttpsUrl(week.resource_url)) {
          res.status(400).json({ error: 'Each weekly plan entry must include a title, up to 5 focus topics, and HTTPS resource URL.' });
          return;
        }
        weeklyPlan.push({
          week_number: index + 1,
          title: week.title.trim(),
          focus: week.focus.map((topic) => (topic as string).trim()),
          resource_url: week.resource_url,
        });
      }
    }
    if (skills.some((skill) =>
      (skill.related_week_numbers ?? []).some((weekNumber) =>
        !weeklyPlan?.some((week) => week.week_number === weekNumber),
      ),
    )) {
      res.status(400).json({ error: 'Related skill weeks must exist in the program’s course plan.' });
      return;
    }

    let certificationObjectives: string[] | undefined;
    if (body.certification_objectives !== undefined) {
      if (!Array.isArray(body.certification_objectives) ||
          body.certification_objectives.length < 1 ||
          body.certification_objectives.length > 20 ||
          body.certification_objectives.some((objective) =>
            typeof objective !== 'string' || !objective.trim() || objective.length > 200,
          )) {
        res.status(400).json({ error: 'Certification objectives must be a unique list of up to 20 non-empty items.' });
        return;
      }
      certificationObjectives = body.certification_objectives.map((objective) => (objective as string).trim());
      if (new Set(certificationObjectives).size !== certificationObjectives.length) {
        res.status(400).json({ error: 'Certification objectives must be a unique list of up to 20 non-empty items.' });
        return;
      }
    }

    const program: LearningProgram = {
      id: crypto.randomUUID(),
      user_id: authUser.id,
      title,
      target_role: targetRole,
      duration_weeks: body.duration_weeks as number,
      skills,
      assessments: [],
      certification_objectives: certificationObjectives,
      source_name: sourceName,
      source_url: sourceUrl,
      weekly_plan: weeklyPlan,
      created_at: new Date().toISOString(),
    };
    await store.update((curr) => ({
      ...curr,
      learning_programs: [program, ...curr.learning_programs],
    }));
    res.status(201).json({ program });
  });

  app.post('/api/learning-programs/:id/schedule', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to save a private learning schedule.' });
      return;
    }
    const data = await store.read();
    const program = data.learning_programs.find(
      (item) => item.id === req.params.id && item.user_id === authUser.id,
    );
    if (!program) {
      res.status(404).json({ error: 'Learning program not found.' });
      return;
    }

    const body = req.body as { target_completion_date?: unknown; hours_per_week?: unknown };
    if (body.target_completion_date === null && body.hours_per_week === null) {
      const updatedProgram: LearningProgram = { ...program, schedule: undefined };
      await store.update((curr) => ({
        ...curr,
        learning_programs: curr.learning_programs.map((item) =>
          item.id === program.id && item.user_id === authUser.id ? updatedProgram : item,
        ),
      }));
      res.json({ program: updatedProgram });
      return;
    }

    if (program.assessments.length >= program.duration_weeks) {
      res.status(400).json({ error: 'A schedule can only be set for a program with unassessed weeks remaining.' });
      return;
    }

    if (typeof body.target_completion_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.target_completion_date) ||
        typeof body.hours_per_week !== 'number' ||
        !Number.isFinite(body.hours_per_week) ||
        body.hours_per_week < 0.5 ||
        body.hours_per_week > 60 ||
        !Number.isInteger(body.hours_per_week * 2)) {
      res.status(400).json({ error: 'Provide a valid target date and a weekly study goal from 0.5 to 60 hours in half-hour increments.' });
      return;
    }
    const targetDate = new Date(`${body.target_completion_date}T00:00:00.000Z`);
    const today = new Date().toISOString().slice(0, 10);
    if (Number.isNaN(targetDate.getTime()) ||
        targetDate.toISOString().slice(0, 10) !== body.target_completion_date ||
        body.target_completion_date < today) {
      res.status(400).json({ error: 'Target completion date must be today or a valid future calendar date.' });
      return;
    }

    const updatedProgram: LearningProgram = {
      ...program,
      schedule: {
        started_on: today,
        start_week_number: program.assessments.length + 1,
        target_completion_date: body.target_completion_date,
        hours_per_week: body.hours_per_week,
      },
    };
    await store.update((curr) => ({
      ...curr,
      learning_programs: curr.learning_programs.map((item) =>
        item.id === program.id && item.user_id === authUser.id ? updatedProgram : item,
      ),
    }));
    res.json({ program: updatedProgram });
  });

  app.post('/api/learning-programs/:id/objectives', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to save private certification objective progress.' });
      return;
    }
    const data = await store.read();
    const program = data.learning_programs.find(
      (item) => item.id === req.params.id && item.user_id === authUser.id,
    );
    if (!program) {
      res.status(404).json({ error: 'Learning program not found.' });
      return;
    }
    const body = req.body as { completed_objectives?: unknown };
    const objectives = program.certification_objectives ?? [];
    if (!objectives.length ||
        !Array.isArray(body.completed_objectives) ||
        body.completed_objectives.some((objective) =>
          typeof objective !== 'string' || !objectives.includes(objective),
        ) ||
        new Set(body.completed_objectives).size !== body.completed_objectives.length) {
      res.status(400).json({ error: 'Completed objectives must match the program’s official objective checklist.' });
      return;
    }

    const updatedProgram: LearningProgram = {
      ...program,
      completed_certification_objectives: body.completed_objectives as string[],
    };
    await store.update((curr) => ({
      ...curr,
      learning_programs: curr.learning_programs.map((item) =>
        item.id === program.id && item.user_id === authUser.id ? updatedProgram : item,
      ),
    }));
    res.json({ program: updatedProgram });
  });

  app.post('/api/learning-programs/:id/assessments', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to record a private weekly assessment.' });
      return;
    }
    const body = req.body as { week_number?: unknown; ratings?: unknown; reflection?: unknown };
    const data = await store.read();
    const program = data.learning_programs.find(
      (item) => item.id === req.params.id && item.user_id === authUser.id,
    );
    if (!program) {
      res.status(404).json({ error: 'Learning program not found.' });
      return;
    }
    const nextWeek = program.assessments.length + 1;
    if (!Number.isInteger(body.week_number) || body.week_number !== nextWeek || nextWeek > program.duration_weeks) {
      res.status(400).json({ error: `Complete the next unassessed week in order (week ${nextWeek}).` });
      return;
    }
    if (!Array.isArray(body.ratings) || body.ratings.length !== program.skills.length) {
      res.status(400).json({ error: 'Provide a rating for every skill in this program.' });
      return;
    }
    const ratings: Array<{ skill_id: string; level: number }> = [];
    const seenSkillIds = new Set<string>();
    for (const input of body.ratings) {
      if (!input || typeof input !== 'object') {
        res.status(400).json({ error: 'Each weekly rating needs a skill and a level from 0 to 4.' });
        return;
      }
      const rating = input as Record<string, unknown>;
      if (typeof rating.skill_id !== 'string' ||
          !program.skills.some((skill) => skill.id === rating.skill_id) ||
          seenSkillIds.has(rating.skill_id) ||
          !Number.isInteger(rating.level) || (rating.level as number) < 0 || (rating.level as number) > 4) {
        res.status(400).json({ error: 'Each program skill must have exactly one valid level from 0 to 4.' });
        return;
      }
      seenSkillIds.add(rating.skill_id);
      ratings.push({ skill_id: rating.skill_id, level: rating.level as number });
    }
    if (program.skills.some((skill) => !seenSkillIds.has(skill.id))) {
      res.status(400).json({ error: 'Provide a rating for every skill in this program.' });
      return;
    }
    const reflection = typeof body.reflection === 'string' ? body.reflection.trim() : '';
    if (reflection.length > 1000) {
      res.status(400).json({ error: 'Weekly reflection must be 1000 characters or fewer.' });
      return;
    }
    const assessment = {
      week_number: nextWeek,
      ratings,
      reflection,
      assessed_at: new Date().toISOString(),
    };
    const updatedProgram: LearningProgram = {
      ...program,
      assessments: [...program.assessments, assessment],
    };
    await store.update((curr) => ({
      ...curr,
      learning_programs: curr.learning_programs.map((item) =>
        item.id === program.id && item.user_id === authUser.id ? updatedProgram : item,
      ),
    }));
    res.status(201).json({ program: updatedProgram });
  });

  // --- Structured 8-Section Skills Gap Analysis Routes ---

  app.get('/api/gap-analyses', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in to view saved skills gap analyses.' });
      return;
    }
    const data = await store.read();
    res.json({
      ok: true,
      analyses: data.gap_analyses.filter((item) => item.user_id === authUser.id),
    });
  });

  app.post('/api/gap-analyses', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in to save a skills gap analysis.' });
      return;
    }

    const body = req.body as Partial<RoleGapAnalysis>;
    const title = typeof body.target_role_title === 'string' ? body.target_role_title.trim() : '';
    const level = typeof body.target_role_level === 'string' ? body.target_role_level.trim() : '';
    if (!title || title.length > 140 || !level || level.length > 60) {
      res.status(400).json({ ok: false, error: 'Target role title and level are required.' });
      return;
    }
    if (!Array.isArray(body.skills) || body.skills.length === 0 || body.skills.length > 60) {
      res.status(400).json({ ok: false, error: 'Include between 1 and 60 skills in the gap analysis.' });
      return;
    }

    const allowedCategories = new Set<GapSkillCategory>(['technical', 'strategic', 'leadership']);
    const allowedPriorities = new Set<GapSkillPriority>(['critical', 'important', 'nice_to_have']);
    const allowedDifficulties = new Set(['Low', 'Moderate', 'High']);
    const sanitizedSkills: GapAnalysisSkillEntry[] = [];

    for (const rawSkill of body.skills) {
      if (!rawSkill || typeof rawSkill !== 'object') {
        res.status(400).json({ ok: false, error: 'Each skill entry must be a valid object.' });
        return;
      }
      const name = typeof rawSkill.name === 'string' ? rawSkill.name.trim() : '';
      if (!name || name.length > 120) {
        res.status(400).json({ ok: false, error: 'Each skill must have a non-empty name (max 120 chars).' });
        return;
      }
      const category = allowedCategories.has(rawSkill.category as GapSkillCategory)
        ? (rawSkill.category as GapSkillCategory)
        : 'technical';
      const priority = allowedPriorities.has(rawSkill.priority as GapSkillPriority)
        ? (rawSkill.priority as GapSkillPriority)
        : 'important';
      const reqLevel = Number.isInteger(rawSkill.required_level)
        ? Math.min(4, Math.max(1, rawSkill.required_level))
        : 3;
      const curLevel =
        rawSkill.current_level === null || rawSkill.current_level === undefined
          ? null
          : Number.isInteger(rawSkill.current_level)
            ? Math.min(4, Math.max(0, rawSkill.current_level))
            : null;
      const difficulty = allowedDifficulties.has(rawSkill.difficulty as string)
        ? (rawSkill.difficulty as 'Low' | 'Moderate' | 'High')
        : 'Moderate';

      sanitizedSkills.push({
        id: typeof rawSkill.id === 'string' && rawSkill.id ? rawSkill.id : crypto.randomUUID(),
        name,
        category,
        subcategory: typeof rawSkill.subcategory === 'string' ? rawSkill.subcategory.trim().slice(0, 80) : '',
        source_name: typeof rawSkill.source_name === 'string' ? rawSkill.source_name.trim().slice(0, 120) : 'User-defined',
        source_url: typeof rawSkill.source_url === 'string' && isHttpsUrl(rawSkill.source_url) ? rawSkill.source_url : '',
        required_level: reqLevel,
        current_level: curLevel,
        priority,
        evidence: typeof rawSkill.evidence === 'string' ? rawSkill.evidence.trim().slice(0, 600) : '',
        demonstrated_how: typeof rawSkill.demonstrated_how === 'string' ? rawSkill.demonstrated_how.trim().slice(0, 600) : '',
        feedback_received: typeof rawSkill.feedback_received === 'string' ? rawSkill.feedback_received.trim().slice(0, 600) : '',
        estimated_time: typeof rawSkill.estimated_time === 'string' ? rawSkill.estimated_time.trim().slice(0, 80) : '',
        difficulty,
        why_critical: typeof rawSkill.why_critical === 'string' ? rawSkill.why_critical.trim().slice(0, 500) : '',
        how_to_develop: typeof rawSkill.how_to_develop === 'string' ? rawSkill.how_to_develop.trim().slice(0, 500) : '',
        timeline_milestones: typeof rawSkill.timeline_milestones === 'string' ? rawSkill.timeline_milestones.trim().slice(0, 500) : '',
        success_indicators: typeof rawSkill.success_indicators === 'string' ? rawSkill.success_indicators.trim().slice(0, 500) : '',
        books_articles: typeof rawSkill.books_articles === 'string' ? rawSkill.books_articles.trim().slice(0, 400) : '',
        practice_opportunities: typeof rawSkill.practice_opportunities === 'string' ? rawSkill.practice_opportunities.trim().slice(0, 400) : '',
        projects_to_request: typeof rawSkill.projects_to_request === 'string' ? rawSkill.projects_to_request.trim().slice(0, 400) : '',
        people_to_learn_from: typeof rawSkill.people_to_learn_from === 'string' ? rawSkill.people_to_learn_from.trim().slice(0, 300) : '',
        stretch_assignments: typeof rawSkill.stretch_assignments === 'string' ? rawSkill.stretch_assignments.trim().slice(0, 400) : '',
      });
    }

    const now = new Date().toISOString();
    const requestedId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;
    const quickWins = Array.isArray(body.quick_win_actions)
      ? body.quick_win_actions
          .filter((a): a is { id: string; text: string; done: boolean } =>
            Boolean(a && typeof a.text === 'string' && a.text.trim()),
          )
          .slice(0, 20)
          .map((a) => ({
            id: typeof a.id === 'string' && a.id ? a.id : crypto.randomUUID(),
            text: a.text.trim().slice(0, 240),
            done: Boolean(a.done),
          }))
      : [];

    const support = body.support_needed ?? {
      training_budget: '',
      stretch_assignments: '',
      mentorship_coaching: '',
      time_allocation: '',
      tools_access: '',
    };

    let savedAnalysis: RoleGapAnalysis | null = null;
    await store.update((curr) => {
      const existing = requestedId
        ? curr.gap_analyses.find((g) => g.id === requestedId && g.user_id === authUser.id)
        : undefined;

      const record: RoleGapAnalysis = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: authUser.id,
        target_role_title: title,
        target_role_level: level,
        source_name: typeof body.source_name === 'string' ? body.source_name.trim().slice(0, 140) : 'User-defined',
        source_url: typeof body.source_url === 'string' && isHttpsUrl(body.source_url) ? body.source_url : '',
        isco_group: typeof body.isco_group === 'string' ? body.isco_group.trim().slice(0, 60) : undefined,
        role_description: typeof body.role_description === 'string' ? body.role_description.trim().slice(0, 1200) : '',
        key_responsibilities: typeof body.key_responsibilities === 'string' ? body.key_responsibilities.trim().slice(0, 1200) : '',
        experience_expectations: typeof body.experience_expectations === 'string' ? body.experience_expectations.trim().slice(0, 600) : '',
        career_path: typeof body.career_path === 'string' ? body.career_path.trim().slice(0, 600) : '',
        skills: sanitizedSkills,
        quick_win_actions: quickWins,
        support_needed: {
          training_budget: typeof support.training_budget === 'string' ? support.training_budget.trim().slice(0, 300) : '',
          stretch_assignments: typeof support.stretch_assignments === 'string' ? support.stretch_assignments.trim().slice(0, 300) : '',
          mentorship_coaching: typeof support.mentorship_coaching === 'string' ? support.mentorship_coaching.trim().slice(0, 300) : '',
          time_allocation: typeof support.time_allocation === 'string' ? support.time_allocation.trim().slice(0, 200) : '',
          tools_access: typeof support.tools_access === 'string' ? support.tools_access.trim().slice(0, 300) : '',
        },
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      savedAnalysis = record;

      return {
        ...curr,
        gap_analyses: existing
          ? curr.gap_analyses.map((g) => (g.id === existing.id ? record : g))
          : [record, ...curr.gap_analyses],
      };
    });

    res.status(201).json({ ok: true, analysis: savedAnalysis });
  });

  app.delete('/api/gap-analyses/:id', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const targetId = req.params.id;
    const data = await store.read();
    const exists = data.gap_analyses.some((g) => g.id === targetId && g.user_id === authUser.id);
    if (!exists) {
      res.status(404).json({ ok: false, error: 'Skills gap analysis not found.' });
      return;
    }
    await store.update((curr) => ({
      ...curr,
      gap_analyses: curr.gap_analyses.filter(
        (g) => !(g.id === targetId && g.user_id === authUser.id),
      ),
    }));
    res.json({ ok: true });
  });

  app.post('/api/learning-programs/:id/weeks/:weekNumber/progress', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'Sign in to save private weekly learning progress.' });
      return;
    }
    const data = await store.read();
    const program = data.learning_programs.find(
      (item) => item.id === req.params.id && item.user_id === authUser.id,
    );
    if (!program) {
      res.status(404).json({ error: 'Learning program not found.' });
      return;
    }
    const weekNumber = Number(req.params.weekNumber);
    const nextWeek = program.assessments.length + 1;
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > program.duration_weeks || weekNumber > nextWeek) {
      res.status(400).json({ error: `Weekly progress must be recorded for an available week (up to week ${Math.min(nextWeek, program.duration_weeks)}).` });
      return;
    }

    const body = req.body as {
      completed_focus?: unknown;
      study_minutes?: unknown;
      evidence_item?: unknown;
      test_score_percent?: unknown;
    };
    const weekPlan = program.weekly_plan?.find((week) => week.week_number === weekNumber);
    if (!Array.isArray(body.completed_focus)) {
      res.status(400).json({ error: 'Provide the completed lesson topics for this week.' });
      return;
    }
    const completedFocus = body.completed_focus;
    if (!weekPlan && completedFocus.length > 0) {
      res.status(400).json({ error: 'This custom program does not have a course lesson checklist.' });
      return;
    }
    if (weekPlan && (
      completedFocus.length > weekPlan.focus.length ||
      completedFocus.some((topic) => typeof topic !== 'string' || !weekPlan.focus.includes(topic)) ||
      new Set(completedFocus).size !== completedFocus.length
    )) {
      res.status(400).json({ error: 'Completed topics must match the selected week’s course checklist.' });
      return;
    }
    if (body.study_minutes !== undefined &&
        (!Number.isInteger(body.study_minutes) || (body.study_minutes as number) < 1 || (body.study_minutes as number) > 600)) {
      res.status(400).json({ error: 'Study time must be between 1 and 600 minutes per session.' });
      return;
    }
    if (body.test_score_percent !== undefined &&
        (!Number.isInteger(body.test_score_percent) || (body.test_score_percent as number) < 0 || (body.test_score_percent as number) > 100)) {
      res.status(400).json({ error: 'Weekly test score must be an integer from 0 to 100.' });
      return;
    }

    let evidenceItem: LearningProgramEvidence | undefined;
    if (body.evidence_item !== undefined) {
      if (!body.evidence_item || typeof body.evidence_item !== 'object') {
        res.status(400).json({ error: 'Project evidence must include a title and optional HTTPS link and notes.' });
        return;
      }
      const input = body.evidence_item as Record<string, unknown>;
      const evidenceTitle = typeof input.title === 'string' ? input.title.trim() : '';
      const evidenceUrl = typeof input.url === 'string' ? input.url.trim() : '';
      const evidenceNotes = typeof input.notes === 'string' ? input.notes.trim() : '';
      if (!evidenceTitle || evidenceTitle.length > 120 ||
          (input.url !== undefined && typeof input.url !== 'string') ||
          (evidenceUrl.length > 0 && !isHttpsUrl(evidenceUrl)) ||
          (input.notes !== undefined && typeof input.notes !== 'string') ||
          evidenceNotes.length > 1000) {
        res.status(400).json({ error: 'Project evidence needs a title (up to 120 characters), optional HTTPS link, and notes of up to 1000 characters.' });
        return;
      }
      evidenceItem = {
        id: crypto.randomUUID(),
        title: evidenceTitle,
        url: evidenceUrl || undefined,
        notes: evidenceNotes,
        created_at: new Date().toISOString(),
      };
    }

    const existingProgress = program.week_progress?.find((entry) => entry.week_number === weekNumber);
    const sameChecklist = JSON.stringify([...(existingProgress?.completed_focus ?? [])].sort()) ===
      JSON.stringify([...completedFocus as string[]].sort());
    if (body.study_minutes === undefined && body.test_score_percent === undefined && sameChecklist && !evidenceItem) {
      res.status(400).json({ error: 'Check or uncheck a lesson topic, log study minutes, record a test score, or add project evidence before saving.' });
      return;
    }

    const nextTestScore =
      typeof body.test_score_percent === 'number'
        ? body.test_score_percent
        : existingProgress?.test_score_percent;
    const nextTestPassed =
      typeof nextTestScore === 'number' ? nextTestScore >= 70 : existingProgress?.test_passed;

    const loggedAt = new Date().toISOString();
    const updatedProgress: LearningProgramWeekProgress = {
      week_number: weekNumber,
      completed_focus: completedFocus as string[],
      study_sessions: [
        ...(existingProgress?.study_sessions ?? []),
        ...(typeof body.study_minutes === 'number'
          ? [{ id: crypto.randomUUID(), minutes: body.study_minutes, logged_at: loggedAt }]
          : []),
      ],
      evidence: [
        ...(existingProgress?.evidence ?? []),
        ...(evidenceItem ? [evidenceItem] : []),
      ],
      ...(typeof nextTestScore === 'number' ? { test_score_percent: nextTestScore } : {}),
      ...(typeof nextTestPassed === 'boolean' ? { test_passed: nextTestPassed } : {}),
      updated_at: loggedAt,
    };
    const updatedProgram: LearningProgram = {
      ...program,
      week_progress: [
        ...(program.week_progress ?? []).filter((entry) => entry.week_number !== weekNumber),
        updatedProgress,
      ].sort((a, b) => a.week_number - b.week_number),
    };
    await store.update((curr) => ({
      ...curr,
      learning_programs: curr.learning_programs.map((item) =>
        item.id === program.id && item.user_id === authUser.id ? updatedProgram : item,
      ),
    }));
    res.status(201).json({ program: updatedProgram });
  });

  // --- Structured 8-Section Skills Gap Analysis Routes ---

  app.get('/api/gap-analyses', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in to view saved skills gap analyses.' });
      return;
    }
    const data = await store.read();
    res.json({
      ok: true,
      analyses: data.gap_analyses.filter((item) => item.user_id === authUser.id),
    });
  });

  app.post('/api/gap-analyses', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in to save a skills gap analysis.' });
      return;
    }

    const body = req.body as Partial<RoleGapAnalysis>;
    const title = typeof body.target_role_title === 'string' ? body.target_role_title.trim() : '';
    const level = typeof body.target_role_level === 'string' ? body.target_role_level.trim() : '';
    if (!title || title.length > 140 || !level || level.length > 60) {
      res.status(400).json({ ok: false, error: 'Target role title and level are required.' });
      return;
    }
    if (!Array.isArray(body.skills) || body.skills.length === 0 || body.skills.length > 60) {
      res.status(400).json({ ok: false, error: 'Include between 1 and 60 skills in the gap analysis.' });
      return;
    }

    const allowedCategories = new Set<GapSkillCategory>(['technical', 'strategic', 'leadership']);
    const allowedPriorities = new Set<GapSkillPriority>(['critical', 'important', 'nice_to_have']);
    const allowedDifficulties = new Set(['Low', 'Moderate', 'High']);
    const sanitizedSkills: GapAnalysisSkillEntry[] = [];

    for (const rawSkill of body.skills) {
      if (!rawSkill || typeof rawSkill !== 'object') {
        res.status(400).json({ ok: false, error: 'Each skill entry must be a valid object.' });
        return;
      }
      const name = typeof rawSkill.name === 'string' ? rawSkill.name.trim() : '';
      if (!name || name.length > 120) {
        res.status(400).json({ ok: false, error: 'Each skill must have a non-empty name (max 120 chars).' });
        return;
      }
      const category = allowedCategories.has(rawSkill.category as GapSkillCategory)
        ? (rawSkill.category as GapSkillCategory)
        : 'technical';
      const priority = allowedPriorities.has(rawSkill.priority as GapSkillPriority)
        ? (rawSkill.priority as GapSkillPriority)
        : 'important';
      const reqLevel = Number.isInteger(rawSkill.required_level)
        ? Math.min(4, Math.max(1, rawSkill.required_level))
        : 3;
      const curLevel =
        rawSkill.current_level === null || rawSkill.current_level === undefined
          ? null
          : Number.isInteger(rawSkill.current_level)
            ? Math.min(4, Math.max(0, rawSkill.current_level))
            : null;
      const difficulty = allowedDifficulties.has(rawSkill.difficulty as string)
        ? (rawSkill.difficulty as 'Low' | 'Moderate' | 'High')
        : 'Moderate';

      sanitizedSkills.push({
        id: typeof rawSkill.id === 'string' && rawSkill.id ? rawSkill.id : crypto.randomUUID(),
        name,
        category,
        subcategory: typeof rawSkill.subcategory === 'string' ? rawSkill.subcategory.trim().slice(0, 80) : '',
        source_name: typeof rawSkill.source_name === 'string' ? rawSkill.source_name.trim().slice(0, 120) : 'User-defined',
        source_url: typeof rawSkill.source_url === 'string' && isHttpsUrl(rawSkill.source_url) ? rawSkill.source_url : '',
        required_level: reqLevel,
        current_level: curLevel,
        priority,
        evidence: typeof rawSkill.evidence === 'string' ? rawSkill.evidence.trim().slice(0, 600) : '',
        demonstrated_how: typeof rawSkill.demonstrated_how === 'string' ? rawSkill.demonstrated_how.trim().slice(0, 600) : '',
        feedback_received: typeof rawSkill.feedback_received === 'string' ? rawSkill.feedback_received.trim().slice(0, 600) : '',
        estimated_time: typeof rawSkill.estimated_time === 'string' ? rawSkill.estimated_time.trim().slice(0, 80) : '',
        difficulty,
        why_critical: typeof rawSkill.why_critical === 'string' ? rawSkill.why_critical.trim().slice(0, 500) : '',
        how_to_develop: typeof rawSkill.how_to_develop === 'string' ? rawSkill.how_to_develop.trim().slice(0, 500) : '',
        timeline_milestones: typeof rawSkill.timeline_milestones === 'string' ? rawSkill.timeline_milestones.trim().slice(0, 500) : '',
        success_indicators: typeof rawSkill.success_indicators === 'string' ? rawSkill.success_indicators.trim().slice(0, 500) : '',
        books_articles: typeof rawSkill.books_articles === 'string' ? rawSkill.books_articles.trim().slice(0, 400) : '',
        practice_opportunities: typeof rawSkill.practice_opportunities === 'string' ? rawSkill.practice_opportunities.trim().slice(0, 400) : '',
        projects_to_request: typeof rawSkill.projects_to_request === 'string' ? rawSkill.projects_to_request.trim().slice(0, 400) : '',
        people_to_learn_from: typeof rawSkill.people_to_learn_from === 'string' ? rawSkill.people_to_learn_from.trim().slice(0, 300) : '',
        stretch_assignments: typeof rawSkill.stretch_assignments === 'string' ? rawSkill.stretch_assignments.trim().slice(0, 400) : '',
      });
    }

    const now = new Date().toISOString();
    const requestedId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;
    const quickWins = Array.isArray(body.quick_win_actions)
      ? body.quick_win_actions
          .filter((a): a is { id: string; text: string; done: boolean } =>
            Boolean(a && typeof a.text === 'string' && a.text.trim()),
          )
          .slice(0, 20)
          .map((a) => ({
            id: typeof a.id === 'string' && a.id ? a.id : crypto.randomUUID(),
            text: a.text.trim().slice(0, 240),
            done: Boolean(a.done),
          }))
      : [];

    const support = body.support_needed ?? {
      training_budget: '',
      stretch_assignments: '',
      mentorship_coaching: '',
      time_allocation: '',
      tools_access: '',
    };

    let savedAnalysis: RoleGapAnalysis | null = null;
    await store.update((curr) => {
      const existing = requestedId
        ? curr.gap_analyses.find((g) => g.id === requestedId && g.user_id === authUser.id)
        : undefined;

      const record: RoleGapAnalysis = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: authUser.id,
        target_role_title: title,
        target_role_level: level,
        source_name: typeof body.source_name === 'string' ? body.source_name.trim().slice(0, 140) : 'User-defined',
        source_url: typeof body.source_url === 'string' && isHttpsUrl(body.source_url) ? body.source_url : '',
        isco_group: typeof body.isco_group === 'string' ? body.isco_group.trim().slice(0, 60) : undefined,
        role_description: typeof body.role_description === 'string' ? body.role_description.trim().slice(0, 1200) : '',
        key_responsibilities: typeof body.key_responsibilities === 'string' ? body.key_responsibilities.trim().slice(0, 1200) : '',
        experience_expectations: typeof body.experience_expectations === 'string' ? body.experience_expectations.trim().slice(0, 600) : '',
        career_path: typeof body.career_path === 'string' ? body.career_path.trim().slice(0, 600) : '',
        skills: sanitizedSkills,
        quick_win_actions: quickWins,
        support_needed: {
          training_budget: typeof support.training_budget === 'string' ? support.training_budget.trim().slice(0, 300) : '',
          stretch_assignments: typeof support.stretch_assignments === 'string' ? support.stretch_assignments.trim().slice(0, 300) : '',
          mentorship_coaching: typeof support.mentorship_coaching === 'string' ? support.mentorship_coaching.trim().slice(0, 300) : '',
          time_allocation: typeof support.time_allocation === 'string' ? support.time_allocation.trim().slice(0, 200) : '',
          tools_access: typeof support.tools_access === 'string' ? support.tools_access.trim().slice(0, 300) : '',
        },
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      savedAnalysis = record;

      return {
        ...curr,
        gap_analyses: existing
          ? curr.gap_analyses.map((g) => (g.id === existing.id ? record : g))
          : [record, ...curr.gap_analyses],
      };
    });

    res.status(201).json({ ok: true, analysis: savedAnalysis });
  });

  app.delete('/api/gap-analyses/:id', async (req, res) => {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const targetId = req.params.id;
    const data = await store.read();
    const exists = data.gap_analyses.some((g) => g.id === targetId && g.user_id === authUser.id);
    if (!exists) {
      res.status(404).json({ ok: false, error: 'Skills gap analysis not found.' });
      return;
    }
    await store.update((curr) => ({
      ...curr,
      gap_analyses: curr.gap_analyses.filter(
        (g) => !(g.id === targetId && g.user_id === authUser.id),
      ),
    }));
    res.json({ ok: true });
  });

  app.post('/api/pipeline/run', async (_req, res) => {
    const admin = await requireAdmin(_req, res);
    if (!admin) return;
    const resourceRecheck = await verifyStoredResources(store, fetchFn);
    const data = await store.read();
    const resourceValidation = validateRecordBatch(data.verified_resources, {
      getCanonicalKey: (r) => r.url,
      getPrimaryUrl: (r) => r.url,
    });
    const jobValidation = validateRecordBatch(data.verified_jobs, {
      getCanonicalKey: (j) => j.posting_url,
      getPrimaryUrl: (j) => j.posting_url,
    });

    res.json({
      checked_at: new Date().toISOString(),
      resource_recheck: resourceRecheck,
      resources: resourceValidation.report,
      jobs: jobValidation.report,
    });
  });

  // --- Admin Console Routes ---

  app.get('/api/admin/overview', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const data = await store.read();
    const now = Date.now();
    const activeSessions = data.sessions.filter((s) => new Date(s.expires_at).getTime() > now);
    const verifiedResources = validateRecordBatch(data.verified_resources, {
      getCanonicalKey: (resource) => resource.url,
      getPrimaryUrl: (resource) => resource.url,
    }).valid;
    const verifiedJobs = validateRecordBatch(data.verified_jobs.filter((job) => job.is_active), {
      getCanonicalKey: (job) => job.posting_url,
      getPrimaryUrl: (job) => job.posting_url,
    }).valid;

    const overview: AdminOverview = {
      total_users: data.users.length,
      active_users: data.users.filter((u) => u.status === 'active').length,
      admin_users: data.users.filter((u) => u.role === 'admin').length,
      total_activities: data.activities.filter((activity) =>
        typeof activity.user_id === 'string' &&
        data.users.some((user) => user.id === activity.user_id),
      ).length,
      verified_resources_count: verifiedResources.length,
      verified_jobs_count: verifiedJobs.length,
      active_sessions_count: activeSessions.length,
      audit_logs: data.audit_logs,
      checked_at: new Date().toISOString(),
    };

    res.json({ ok: true, overview });
  });

  app.get('/api/admin/users', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const data = await store.read();
    res.json({
      ok: true,
      users: data.users.map(toPublicUser),
    });
  });

  app.patch('/api/admin/users/:id/role', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const targetId = req.params.id;
    const body = req.body as { role?: UserRole };
    if (body.role !== 'user' && body.role !== 'admin') {
      res.status(400).json({ ok: false, error: 'Role must be "user" or "admin".' });
      return;
    }

    const data = await store.read();
    const target = data.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'User not found.' });
      return;
    }

    if (target.id === admin.id && body.role !== 'admin') {
      const otherActiveAdmins = data.users.filter(
        (u) => u.id !== admin.id && u.role === 'admin' && u.status === 'active',
      );
      if (otherActiveAdmins.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Cannot remove admin role from the only active administrator.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    let updatedUser: UserAccountRecord = target;
    await store.update((curr) => ({
      ...curr,
      users: curr.users.map((u) => {
        if (u.id !== targetId) return u;
        updatedUser = { ...u, role: body.role as UserRole, updated_at: now };
        return updatedUser;
      }),
    }));

    await recordAuditLog(store, {
      event_type: 'role_updated',
      actor_user_id: admin.id,
      actor_email: admin.email,
      target_id: targetId,
      detail: `Changed role of ${target.email} from ${target.role} to ${body.role}`,
    });

    res.json({ ok: true, user: toPublicUser(updatedUser) });
  });

  app.patch('/api/admin/users/:id/status', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const targetId = req.params.id;
    const body = req.body as { status?: UserStatus };
    if (body.status !== 'active' && body.status !== 'disabled') {
      res.status(400).json({ ok: false, error: 'Status must be "active" or "disabled".' });
      return;
    }

    if (targetId === admin.id && body.status === 'disabled') {
      res.status(400).json({ ok: false, error: 'You cannot disable your own administrator account.' });
      return;
    }

    const data = await store.read();
    const target = data.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'User not found.' });
      return;
    }

    const now = new Date().toISOString();
    let updatedUser: UserAccountRecord = target;
    await store.update((curr) => ({
      ...curr,
      users: curr.users.map((u) => {
        if (u.id !== targetId) return u;
        updatedUser = { ...u, status: body.status as UserStatus, updated_at: now };
        return updatedUser;
      }),
      sessions:
        body.status === 'disabled'
          ? curr.sessions.filter((s) => s.user_id !== targetId)
          : curr.sessions,
    }));

    await recordAuditLog(store, {
      event_type: 'status_updated',
      actor_user_id: admin.id,
      actor_email: admin.email,
      target_id: targetId,
      detail: `Changed status of ${target.email} to ${body.status}`,
    });

    res.json({ ok: true, user: toPublicUser(updatedUser) });
  });

  app.delete('/api/admin/resources/:id', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const resourceId = req.params.id;
    const data = await store.read();
    const target = data.verified_resources.find((r) => r.id === resourceId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Resource not found.' });
      return;
    }

    await store.update((curr) => ({
      ...curr,
      verified_resources: curr.verified_resources.filter((r) => r.id !== resourceId),
    }));

    await recordAuditLog(store, {
      event_type: 'resource_deleted',
      actor_user_id: admin.id,
      actor_email: admin.email,
      target_id: resourceId,
      detail: `Removed verified resource "${target.title}" (${target.url})`,
    });

    res.json({ ok: true });
  });

  app.post('/api/admin/pipeline/run', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const resourceRecheck = await verifyStoredResources(store, fetchFn);
    const data = await store.read();
    const resourceValidation = validateRecordBatch(data.verified_resources, {
      getCanonicalKey: (r) => r.url,
      getPrimaryUrl: (r) => r.url,
    });
    const jobValidation = validateRecordBatch(data.verified_jobs, {
      getCanonicalKey: (j) => j.posting_url,
      getPrimaryUrl: (j) => j.posting_url,
    });

    await recordAuditLog(store, {
      event_type: 'pipeline_run',
      actor_user_id: admin.id,
      actor_email: admin.email,
      detail: `Admin ran integrity pipeline (${resourceValidation.report.valid_records}/${resourceValidation.report.total_records} resources valid)`,
    });

    res.json({
      ok: true,
      checked_at: new Date().toISOString(),
      resource_recheck: resourceRecheck,
      resources: resourceValidation.report,
      jobs: jobValidation.report,
    });
  });

  // --- First-Party Privacy-Respecting Analytics ---

  app.post('/api/analytics/event', async (req, res) => {
    const body = req.body as Partial<AnalyticsEventRecord>;
    const allowedEvents = new Set([
      'page_view',
      'cta_click',
      'search_performed',
      'resource_verified',
    ]);
    if (!body.event_name || !allowedEvents.has(body.event_name) || typeof body.path !== 'string') {
      res.status(400).json({ ok: false, error: 'Valid event_name and path are required.' });
      return;
    }

    const record: AnalyticsEventRecord = {
      id: crypto.randomUUID(),
      event_name: body.event_name,
      path: body.path.slice(0, 120),
      label: typeof body.label === 'string' ? body.label.slice(0, 120) : undefined,
      occurred_at: new Date().toISOString(),
    };

    await store.update((curr) => ({
      ...curr,
      analytics_events: [record, ...curr.analytics_events].slice(0, 500),
    }));

    res.status(201).json({ ok: true });
  });

  app.get('/api/admin/analytics', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const data = await store.read();
    const pathCounts = new Map<string, number>();
    let pageViews = 0;
    let ctaClicks = 0;

    for (const ev of data.analytics_events) {
      if (ev.event_name === 'page_view') {
        pageViews += 1;
        pathCounts.set(ev.path, (pathCounts.get(ev.path) ?? 0) + 1);
      } else if (ev.event_name === 'cta_click') {
        ctaClicks += 1;
      }
    }

    const topPaths = Array.from(pathCounts.entries())
      .map(([pathKey, count]) => ({ path: pathKey, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const summary: AnalyticsSummary = {
      total_events: data.analytics_events.length,
      page_views: pageViews,
      cta_clicks: ctaClicks,
      top_paths: topPaths,
      recent_events: data.analytics_events.slice(0, 25),
    };

    res.json({ ok: true, summary });
  });

  // Serve built React frontend in single-service deployments (e.g., Render/Railway/Docker)
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexHtml)) {
    app.use(express.static(clientDistDir, { dotfiles: 'deny' }));
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(clientIndexHtml);
    });
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error && status < 500
          ? err.message
          : 'An unexpected server error occurred.';
      res.status(status).json({ ok: false, error: message });
    },
  );

  return app;
}
