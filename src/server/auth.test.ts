import fs from 'node:fs/promises';
import http from 'node:http';
import { Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApiResult,
  AdminOverview,
  AnalyticsSummary,
  AuthUser,
  DashboardMetrics,
  OccupationRecord,
  SkillRecord,
} from '../shared/types.js';
import { createApp } from './app.js';
import {
  hashPassword,
  verifyPassword,
} from './auth.js';
import { JsonStore, type SkillPathStore } from './store.js';

const TEST_ADMIN_EMAIL = 'auth-admin@example.com';
const TEST_ADMIN_PASSWORD = 'TestOnly-Admin-Password-2026!';

interface TestResponse<T = unknown> {
  status: number;
  headers: http.OutgoingHttpHeaders;
  json: T;
}

async function requestApp<T = unknown>(
  app: express.Express,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    path: string;
    headers?: Record<string, string>;
    body?: unknown;
  },
): Promise<TestResponse<T>> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const req = new http.IncomingMessage(socket);
    req.method = options.method;
    req.url = options.path;

    const payload = options.body !== undefined ? JSON.stringify(options.body) : null;
    const headers: Record<string, string> = {};
    if (options.headers) {
      for (const [k, v] of Object.entries(options.headers)) {
        headers[k.toLowerCase()] = v;
      }
    }
    if (payload !== null) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(payload));
    }
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return (origWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const result = (origEnd as (...args: unknown[]) => http.ServerResponse)(chunk, ...rest);
      const raw = Buffer.concat(chunks).toString('utf-8');
      let parsed: T = undefined as T;
      if (raw) {
        try {
          parsed = JSON.parse(raw) as T;
        } catch {
          parsed = raw as unknown as T;
        }
      }
      resolve({ status: res.statusCode, headers: res.getHeaders(), json: parsed });
      return result;
    }) as typeof res.end;

    app(req, res);

    if (payload !== null) {
      req.push(payload);
    }
    req.push(null);
  });
}

async function loginTestAdmin(app: express.Express): Promise<TestResponse<{ ok: boolean; token: string; user: AuthUser }>> {
  const previousEmail = process.env.SKILLPATH_ADMIN_EMAIL;
  const previousPassword = process.env.SKILLPATH_ADMIN_PASSWORD;
  process.env.SKILLPATH_ADMIN_EMAIL = TEST_ADMIN_EMAIL;
  process.env.SKILLPATH_ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;
  try {
    return await requestApp(app, {
      method: 'POST',
      path: '/api/auth/admin/login',
      body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
    });
  } finally {
    if (previousEmail === undefined) delete process.env.SKILLPATH_ADMIN_EMAIL;
    else process.env.SKILLPATH_ADMIN_EMAIL = previousEmail;
    if (previousPassword === undefined) delete process.env.SKILLPATH_ADMIN_PASSWORD;
    else process.env.SKILLPATH_ADMIN_PASSWORD = previousPassword;
  }
}

describe('Authentication & Admin Portal', () => {
  let tmpDir: string;
  let store: JsonStore;
  let app: express.Express;
  let originalAdminEmail: string | undefined;
  let originalAdminPassword: string | undefined;

  beforeEach(async () => {
    originalAdminEmail = process.env.SKILLPATH_ADMIN_EMAIL;
    originalAdminPassword = process.env.SKILLPATH_ADMIN_PASSWORD;
    delete process.env.SKILLPATH_ADMIN_EMAIL;
    delete process.env.SKILLPATH_ADMIN_PASSWORD;
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skillpath-auth-test-'));
    store = new JsonStore(path.join(tmpDir, 'store.json'));
    app = createApp(store);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
    if (originalAdminEmail === undefined) delete process.env.SKILLPATH_ADMIN_EMAIL;
    else process.env.SKILLPATH_ADMIN_EMAIL = originalAdminEmail;
    if (originalAdminPassword === undefined) delete process.env.SKILLPATH_ADMIN_PASSWORD;
    else process.env.SKILLPATH_ADMIN_PASSWORD = originalAdminPassword;
  });

  it('hashes and verifies passwords with scrypt + timingSafeEqual', () => {
    const hash = hashPassword('SuperSecret123!');
    expect(hash).toContain(':');
    expect(verifyPassword('SuperSecret123!', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('does not create an implicit default administrator for member registration', async () => {
    const registration = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'member@example.com',
        password: 'Password123!',
        display_name: 'Member',
      },
    });
    expect(registration.status).toBe(201);
    const state = await store.read();
    expect(state.users).toHaveLength(1);
    expect(state.users.some((user) => user.role === 'admin')).toBe(false);
  });

  it('registers a new member, rejects duplicates, and logs in', async () => {
    const regRes = await requestApp<{ ok: boolean; token: string; user: AuthUser }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'alice@example.com',
        password: 'Password123!',
        display_name: 'Alice',
      },
    });
    expect(regRes.status).toBe(201);
    expect(regRes.json.ok).toBe(true);
    expect(regRes.json.user.role).toBe('user');
    expect(regRes.json.user.email).toBe('alice@example.com');

    // Duplicate registration should fail with 409
    const dupRes = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'alice@example.com',
        password: 'Password123!',
        display_name: 'Alice 2',
      },
    });
    expect(dupRes.status).toBe(409);

    // Wrong password should fail with 401
    const badLogin = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/login',
      body: {
        email: 'alice@example.com',
        password: 'wrong-password',
      },
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const goodLogin = await requestApp<{ ok: boolean; token: string; user: AuthUser }>(app, {
      method: 'POST',
      path: '/api/auth/login',
      body: {
        email: 'alice@example.com',
        password: 'Password123!',
      },
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.json.ok).toBe(true);
    expect(goodLogin.json.token).toBeTruthy();

    // /api/auth/me returns user, and /api/auth/logout revokes token
    const meRes = await requestApp(app, {
      method: 'GET',
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${goodLogin.json.token}` },
    });
    expect(meRes.status).toBe(200);

    await requestApp(app, {
      method: 'POST',
      path: '/api/auth/logout',
      headers: { Authorization: `Bearer ${goodLogin.json.token}` },
    });

    const meAfterLogout = await requestApp(app, {
      method: 'GET',
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${goodLogin.json.token}` },
    });
    expect(meAfterLogout.status).toBe(401);
  });

  it('prevents simultaneous registrations from creating duplicate email accounts', async () => {
    const body = {
      email: 'concurrent@example.com',
      password: 'Password123!',
      display_name: 'Concurrent Learner',
    };
    const responses = await Promise.all([
      requestApp(app, { method: 'POST', path: '/api/auth/register', body }),
      requestApp(app, { method: 'POST', path: '/api/auth/register', body }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const savedUsers = (await store.read()).users.filter((user) => user.email === body.email);
    expect(savedUsers).toHaveLength(1);
  });

  it('keeps learning programs private and records complete weekly assessments in order', async () => {
    const unauthenticated = await requestApp(app, {
      method: 'GET',
      path: '/api/learning-programs',
    });
    expect(unauthenticated.status).toBe(401);

    const firstRegistration = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'learner@example.com',
        password: 'Password123!',
        display_name: 'Learner',
      },
    });
    const firstHeaders = { Authorization: `Bearer ${firstRegistration.json.token}` };
    const invalidSource = await requestApp(app, {
      method: 'POST',
      path: '/api/learning-programs',
      headers: firstHeaders,
      body: {
        title: 'Untrusted source',
        target_role: 'Developer',
        duration_weeks: 2,
        skills: [{ name: 'JavaScript', starting_level: 0, target_level: 1 }],
        source_name: 'Invalid provider',
        source_url: 'javascript:alert(1)',
      },
    });
    expect(invalidSource.status).toBe(400);

    const invalidSkillWeeks = await requestApp(app, {
      method: 'POST',
      path: '/api/learning-programs',
      headers: firstHeaders,
      body: {
        title: 'Unmatched skill map',
        target_role: 'Developer',
        duration_weeks: 2,
        skills: [{ name: 'JavaScript', starting_level: 0, target_level: 1, related_week_numbers: [1] }],
      },
    });
    expect(invalidSkillWeeks.status).toBe(400);

    const duplicateObjectives = await requestApp(app, {
      method: 'POST',
      path: '/api/learning-programs',
      headers: firstHeaders,
      body: {
        title: 'Duplicate objectives',
        target_role: 'Developer',
        duration_weeks: 2,
        skills: [{ name: 'JavaScript', starting_level: 0, target_level: 1 }],
        certification_objectives: ['Objective one', ' Objective one '],
      },
    });
    expect(duplicateObjectives.status).toBe(400);

    const created = await requestApp<{
      program: {
        id: string;
        skills: Array<{ id: string; related_week_numbers?: number[] }>;
        assessments: unknown[];
        certification_objectives: string[];
        source_name: string;
        weekly_plan: unknown[];
      };
    }>(app, {
      method: 'POST',
      path: '/api/learning-programs',
      headers: firstHeaders,
      body: {
        title: 'Frontend foundations',
        target_role: 'Frontend developer',
        duration_weeks: 2,
        skills: [
          { name: 'JavaScript', starting_level: 1, target_level: 3, related_week_numbers: [1] },
          { name: 'Accessibility', starting_level: 0, target_level: 2, related_week_numbers: [2] },
        ],
        certification_objectives: ['Describe cloud concepts', 'Describe Azure architecture and services'],
        source_name: 'Example Learning Provider',
        source_url: 'https://learn.example.edu/frontend',
        weekly_plan: [
          { week_number: 1, title: 'HTML foundations', focus: ['Semantics', 'Structure'], resource_url: 'https://learn.example.edu/frontend/html' },
          { week_number: 2, title: 'CSS foundations', focus: ['Selectors', 'Layout'], resource_url: 'https://learn.example.edu/frontend/css' },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.json.program.assessments).toHaveLength(0);
    expect(created.json.program.source_name).toBe('Example Learning Provider');
    expect(created.json.program.weekly_plan).toHaveLength(2);
    expect(created.json.program.skills[0]?.related_week_numbers).toEqual([1]);

    const invalidSchedule = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/schedule`,
      headers: firstHeaders,
      body: { target_completion_date: '2025-02-31', hours_per_week: 5 },
    });
    expect(invalidSchedule.status).toBe(400);

    const targetCompletionDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const savedSchedule = await requestApp<{
      program: { schedule: { target_completion_date: string; hours_per_week: number; start_week_number: number } };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/schedule`,
      headers: firstHeaders,
      body: { target_completion_date: targetCompletionDate, hours_per_week: 3.5 },
    });
    expect(savedSchedule.status).toBe(200);
    expect(savedSchedule.json.program.schedule).toMatchObject({
      target_completion_date: targetCompletionDate,
      hours_per_week: 3.5,
      start_week_number: 1,
    });

    const invalidObjectives = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/objectives`,
      headers: firstHeaders,
      body: { completed_objectives: ['Not an official objective'] },
    });
    expect(invalidObjectives.status).toBe(400);

    const savedObjectives = await requestApp<{
      program: { completed_certification_objectives: string[] };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/objectives`,
      headers: firstHeaders,
      body: { completed_objectives: ['Describe cloud concepts'] },
    });
    expect(savedObjectives.status).toBe(200);
    expect(savedObjectives.json.program.completed_certification_objectives).toEqual(['Describe cloud concepts']);

    const futureProgress = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/2/progress`,
      headers: firstHeaders,
      body: { completed_focus: [], study_minutes: 20 },
    });
    expect(futureProgress.status).toBe(400);

    const invalidChecklist = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: firstHeaders,
      body: { completed_focus: ['Unlisted lesson'], study_minutes: 20 },
    });
    expect(invalidChecklist.status).toBe(400);

    const invalidStudyTime = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: firstHeaders,
      body: { completed_focus: [], study_minutes: 601 },
    });
    expect(invalidStudyTime.status).toBe(400);

    const invalidEvidence = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: firstHeaders,
      body: {
        completed_focus: [],
        evidence_item: { title: 'Unsafe project link', url: 'javascript:alert(1)' },
      },
    });
    expect(invalidEvidence.status).toBe(400);

    const weekProgress = await requestApp<{
      program: {
        week_progress: Array<{
          week_number: number;
          completed_focus: string[];
          study_sessions: Array<{ minutes: number }>;
          evidence: Array<{ title: string; url?: string; notes: string }>;
        }>;
      };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: firstHeaders,
      body: {
        completed_focus: ['Semantics'],
        study_minutes: 45,
        evidence_item: {
          title: 'Accessible component',
          url: 'https://portfolio.example.edu/component',
          notes: 'Built and keyboard-tested a component.',
        },
      },
    });
    expect(weekProgress.status).toBe(201);
    expect(weekProgress.json.program.week_progress[0]?.completed_focus).toEqual(['Semantics']);
    expect(weekProgress.json.program.week_progress[0]?.study_sessions[0]?.minutes).toBe(45);
    expect(weekProgress.json.program.week_progress[0]?.evidence[0]).toMatchObject({
      title: 'Accessible component',
      url: 'https://portfolio.example.edu/component',
    });

    const weekTwoFirst = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/assessments`,
      headers: firstHeaders,
      body: { week_number: 2, ratings: [] },
    });
    expect(weekTwoFirst.status).toBe(400);

    const incompleteAssessment = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/assessments`,
      headers: firstHeaders,
      body: {
        week_number: 1,
        ratings: [{ skill_id: created.json.program.skills[0]?.id, level: 2 }],
      },
    });
    expect(incompleteAssessment.status).toBe(400);

    const weekOne = await requestApp<{
      program: { assessments: Array<{ week_number: number; ratings: unknown[] }> };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/assessments`,
      headers: firstHeaders,
      body: {
        week_number: 1,
        ratings: [
          { skill_id: created.json.program.skills[0]?.id, level: 2 },
          { skill_id: created.json.program.skills[1]?.id, level: 1 },
        ],
        reflection: 'Built a small accessible component.',
      },
    });
    expect(weekOne.status).toBe(201);
    expect(weekOne.json.program.assessments).toHaveLength(1);
    expect(weekOne.json.program.assessments[0]?.week_number).toBe(1);

    const updatedSchedule = await requestApp<{
      program: { schedule: { start_week_number: number; hours_per_week: number } };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/schedule`,
      headers: firstHeaders,
      body: {
        target_completion_date: new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10),
        hours_per_week: 4,
      },
    });
    expect(updatedSchedule.status).toBe(200);
    expect(updatedSchedule.json.program.schedule).toMatchObject({ start_week_number: 2, hours_per_week: 4 });

    const clearedSchedule = await requestApp<{ program: { schedule?: unknown } }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/schedule`,
      headers: firstHeaders,
      body: { target_completion_date: null, hours_per_week: null },
    });
    expect(clearedSchedule.status).toBe(200);
    expect(clearedSchedule.json.program).not.toHaveProperty('schedule');

    const updatedProgress = await requestApp<{
      program: {
        week_progress: Array<{
          completed_focus: string[];
          study_sessions: unknown[];
          evidence: Array<{ title: string }>;
        }>;
      };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: firstHeaders,
      body: { completed_focus: ['Semantics', 'Structure'] },
    });
    expect(updatedProgress.status).toBe(201);
    expect(updatedProgress.json.program.week_progress[0]?.completed_focus).toEqual(['Semantics', 'Structure']);
    expect(updatedProgress.json.program.week_progress[0]?.study_sessions).toHaveLength(1);
    expect(updatedProgress.json.program.week_progress[0]?.evidence).toHaveLength(1);

    const secondRegistration = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'another@example.com',
        password: 'Password123!',
        display_name: 'Another',
      },
    });
    const otherPrograms = await requestApp<{ programs: unknown[] }>(app, {
      method: 'GET',
      path: '/api/learning-programs',
      headers: { Authorization: `Bearer ${secondRegistration.json.token}` },
    });
    expect(otherPrograms.status).toBe(200);
    expect(otherPrograms.json.programs).toHaveLength(0);

    const crossAccountProgress = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers: { Authorization: `Bearer ${secondRegistration.json.token}` },
      body: { completed_focus: [], study_minutes: 20 },
    });
    expect(crossAccountProgress.status).toBe(404);

    const crossAccountAssessment = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/assessments`,
      headers: { Authorization: `Bearer ${secondRegistration.json.token}` },
      body: { week_number: 2, ratings: [] },
    });
    expect(crossAccountAssessment.status).toBe(404);

    const crossAccountSchedule = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/schedule`,
      headers: { Authorization: `Bearer ${secondRegistration.json.token}` },
      body: { target_completion_date: targetCompletionDate, hours_per_week: 2 },
    });
    expect(crossAccountSchedule.status).toBe(404);

    const crossAccountObjectives = await requestApp(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/objectives`,
      headers: { Authorization: `Bearer ${secondRegistration.json.token}` },
      body: { completed_objectives: [] },
    });
    expect(crossAccountObjectives.status).toBe(404);
  });

  it('enforces admin-only access on /api/auth/admin/login and /api/admin/* routes', async () => {
    // Register regular user
    const regRes = await requestApp<{ token: string; user: AuthUser }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'bob@example.com',
        password: 'Password123!',
        display_name: 'Bob',
      },
    });
    expect(regRes.status).toBe(201);

    // Regular user cannot use admin login endpoint
    const userAdminLogin = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/admin/login',
      body: {
        email: 'bob@example.com',
        password: 'Password123!',
      },
    });
    expect(userAdminLogin.status).toBe(403);

    // Unauthenticated request to /api/admin/overview gets 401
    const unauthAdmin = await requestApp(app, {
      method: 'GET',
      path: '/api/admin/overview',
    });
    expect(unauthAdmin.status).toBe(401);

    // Regular user gets 403 on /api/admin/overview
    const forbiddenAdmin = await requestApp(app, {
      method: 'GET',
      path: '/api/admin/overview',
      headers: { Authorization: `Bearer ${regRes.json.token}` },
    });
    expect(forbiddenAdmin.status).toBe(403);

    expect((await store.read()).users.some((user) => user.role === 'admin')).toBe(false);
    const adminLogin = await loginTestAdmin(app);
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.json.user.role).toBe('admin');

    // Admin can fetch overview and users
    const overviewRes = await requestApp<{ ok: boolean; overview: AdminOverview }>(app, {
      method: 'GET',
      path: '/api/admin/overview',
      headers: { Authorization: `Bearer ${adminLogin.json.token}` },
    });
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.json.overview.total_users).toBe(2);
    expect(overviewRes.json.overview.admin_users).toBe(1);
    expect(overviewRes.json.overview.audit_logs.length).toBeGreaterThan(0);

    // Admin can disable Bob, preventing Bob from logging in
    const disableRes = await requestApp(app, {
      method: 'PATCH',
      path: `/api/admin/users/${regRes.json.user.id}/status`,
      headers: { Authorization: `Bearer ${adminLogin.json.token}` },
      body: { status: 'disabled' },
    });
    expect(disableRes.status).toBe(200);

    const bobRetry = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/login',
      body: {
        email: 'bob@example.com',
        password: 'Password123!',
      },
    });
    expect(bobRetry.status).toBe(403);
  });

  it('isolates dashboard activities per authenticated user', async () => {
    const userARes = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'usera@example.com',
        password: 'Password123!',
        display_name: 'User A',
      },
    });

    const userBRes = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'userb@example.com',
        password: 'Password123!',
        display_name: 'User B',
      },
    });

    await requestApp(app, {
      method: 'POST',
      path: '/api/activity',
      headers: { Authorization: `Bearer ${userARes.json.token}` },
      body: {
        type: 'study_session_logged',
        label: 'TypeScript Generics',
        duration_minutes: 45,
      },
    });

    const dashA = await requestApp<DashboardMetrics>(app, {
      method: 'GET',
      path: '/api/dashboard',
      headers: { Authorization: `Bearer ${userARes.json.token}` },
    });
    const dashB = await requestApp<DashboardMetrics>(app, {
      method: 'GET',
      path: '/api/dashboard',
      headers: { Authorization: `Bearer ${userBRes.json.token}` },
    });

    expect(dashA.json.total_study_minutes).toBe(45);
    expect(dashB.json.total_study_minutes).toBe(0);
    expect(dashB.json.onboarding_required).toBe(true);
  });

  it('rejects unverified activity metrics and client supplied event dates', async () => {
    const user = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: { email: 'activity@example.com', password: 'Password123!', display_name: 'Activity User' },
    });
    const headers = { Authorization: `Bearer ${user.json.token}` };

    const badScore = await requestApp(app, {
      method: 'POST',
      path: '/api/activity',
      headers,
      body: { type: 'assessment_completed', label: 'Assessment', score_percent: 150 },
    });
    expect(badScore.status).toBe(400);

    const fakeCompletion = await requestApp(app, {
      method: 'POST',
      path: '/api/activity',
      headers,
      body: {
        type: 'resource_completed',
        label: 'Completed course',
        verified_source_url: 'https://www.freecodecamp.org/learn/',
      },
    });
    expect(fakeCompletion.status).toBe(400);

    const ignoredClientDate = '2000-01-01T00:00:00.000Z';
    const logged = await requestApp<DashboardMetrics>(app, {
      method: 'POST',
      path: '/api/activity',
      headers,
      body: {
        type: 'study_session_logged',
        label: 'Study session',
        duration_minutes: 30,
        occurred_at: ignoredClientDate,
      },
    });
    expect(logged.status).toBe(200);
    const stored = await store.read();
    expect(stored.activities[0]?.occurred_at).not.toBe(ignoredClientDate);
    expect(logged.json.total_study_minutes).toBe(30);
  });

  it('keeps guest dashboards empty and requires accounts for private progress', async () => {
    const now = new Date().toISOString();
    await store.update((current) => ({
      ...current,
      profile: {
        id: 'legacy-guest-profile',
        display_name: 'Legacy Guest',
        target_occupation_uri: null,
        target_occupation_title: null,
        created_at: now,
        updated_at: now,
      },
      activities: [{
        id: 'legacy-guest-activity',
        type: 'study_session_logged',
        label: 'Legacy shared activity',
        detail: '',
        duration_minutes: 90,
        occurred_at: now,
      }],
    }));

    const guestDashboard = await requestApp<DashboardMetrics>(app, {
      method: 'GET',
      path: '/api/dashboard',
    });
    expect(guestDashboard.json.profile).toBeNull();
    expect(guestDashboard.json.total_study_minutes).toBe(0);
    expect(guestDashboard.json.onboarding_required).toBe(true);

    const guestProfile = await requestApp(app, {
      method: 'POST',
      path: '/api/profile',
      body: { display_name: 'Guest' },
    });
    expect(guestProfile.status).toBe(401);
  });

  it('rejects honeypot bot submissions and records first-party analytics', async () => {
    const botRes = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'bot@example.com',
        password: 'Password123!',
        display_name: 'Spam Bot',
        website: 'https://spam-links.example',
      },
    });
    expect(botRes.status).toBe(400);

    const analyticsRes = await requestApp(app, {
      method: 'POST',
      path: '/api/analytics/event',
      body: {
        event_name: 'page_view',
        path: '/occupations',
      },
    });
    expect(analyticsRes.status).toBe(201);

    const adminLogin = await loginTestAdmin(app);

    const summaryRes = await requestApp<{ ok: boolean; summary: AnalyticsSummary }>(app, {
      method: 'GET',
      path: '/api/admin/analytics',
      headers: { Authorization: `Bearer ${adminLogin.json.token}` },
    });
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.json.summary.page_views).toBe(1);
    expect(summaryRes.json.summary.top_paths[0]?.path).toBe('/occupations');
  });

  it('redirects HTTP to HTTPS when FORCE_HTTPS is true', async () => {
    const prev = process.env.FORCE_HTTPS;
    process.env.FORCE_HTTPS = 'true';
    try {
      const res = await requestApp(app, {
        method: 'GET',
        path: '/api/health',
        headers: { host: 'skillpath.example.com' },
      });
      expect(res.status).toBe(301);
      expect(res.headers.location).toBe('https://skillpath.example.com/api/health');
    } finally {
      if (prev === undefined) {
        delete process.env.FORCE_HTTPS;
      } else {
        process.env.FORCE_HTTPS = prev;
      }
    }
  });

  it('locks an account after 5 failed login attempts', async () => {
    await requestApp(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        email: 'locktest@example.com',
        password: 'Password123!',
        display_name: 'Lock Test',
      },
    });

    for (let i = 0; i < 5; i += 1) {
      const attempt = await requestApp(app, {
        method: 'POST',
        path: '/api/auth/login',
        body: { email: 'locktest@example.com', password: 'WrongPassword!' },
      });
      expect(attempt.status).toBe(401);
    }

    const lockedAttempt = await requestApp(app, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: 'locktest@example.com', password: 'Password123!' },
    });
    expect(lockedAttempt.status).toBe(429);
    expect(lockedAttempt.headers['retry-after']).toBeTruthy();
  });

  it('reports live store health on GET /api/health', async () => {
    const res = await requestApp<{
      status: string;
      database: { backend: string; connected: boolean };
    }>(app, {
      method: 'GET',
      path: '/api/health',
    });
    expect(res.status).toBe(200);
    expect(res.json.status).toBe('ok');
    expect(res.json.database).toEqual({ backend: 'json', connected: true });
  });

  it('uses freshness-validated cached catalogue results when ESCO is unavailable', async () => {
    const retrievedAt = new Date().toISOString();
    const occupation: OccupationRecord = {
      id: 'http://data.europa.eu/esco/occupation/test',
      uri: 'http://data.europa.eu/esco/occupation/test',
      title: 'Software developer',
      description: 'Develops software.',
      alternative_labels: [],
      essential_skills: ['analyse software specifications'],
      optional_skills: ['write tests'],
      provenance: {
        source_name: 'ESCO',
        source_url: 'https://data.europa.eu/esco/occupation/test',
        retrieved_at: retrievedAt,
        last_verified_at: retrievedAt,
        data_category: 'occupation',
        region: 'EU',
        license_or_usage: 'ESCO classification data.',
        verification_status: 'verified',
      },
    };
    const skill: SkillRecord = {
      id: 'http://data.europa.eu/esco/skill/test',
      uri: 'http://data.europa.eu/esco/skill/test',
      title: 'analyse software specifications',
      description: 'Analyze requirements.',
      provenance: {
        ...occupation.provenance,
        source_url: 'https://data.europa.eu/esco/skill/test',
        data_category: 'skill',
      },
    };
    const catalogStore: SkillPathStore = Object.assign(
      new JsonStore(path.join(tmpDir, 'catalog-store.json')),
      {
        searchOccupationCatalog: async () => [occupation],
        searchSkillCatalog: async () => [skill],
      },
    );
    const escoUnavailable: typeof fetch = async () =>
      new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });
    const catalogApp = createApp(catalogStore, escoUnavailable);

    const occupationResponse = await requestApp<ApiResult<OccupationRecord>>(catalogApp, {
      method: 'GET',
      path: '/api/occupations?q=software',
    });
    expect(occupationResponse.status).toBe(200);
    expect(occupationResponse.json.ok).toBe(true);
    if (occupationResponse.json.ok) {
      expect(occupationResponse.json.data[0]?.title).toBe('Software developer');
      expect(occupationResponse.json.data[0]?.essential_skills).toEqual([
        'analyse software specifications',
      ]);
      expect(occupationResponse.json.data[0]?.optional_skills).toEqual(['write tests']);
    }

    const skillResponse = await requestApp<ApiResult<SkillRecord>>(catalogApp, {
      method: 'GET',
      path: '/api/skills?q=software',
    });
    expect(skillResponse.status).toBe(200);
    expect(skillResponse.json.ok).toBe(true);
    if (skillResponse.json.ok) {
      expect(skillResponse.json.data[0]?.title).toBe('analyse software specifications');
    }

    const escoAvailable: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          _embedded: {
            results: [{
              uri: occupation.uri,
              title: occupation.title,
              description: { en: { literal: occupation.description } },
              _links: { self: { href: occupation.provenance.source_url } },
            }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    const liveApp = createApp(catalogStore, escoAvailable);
    const liveResponse = await requestApp<ApiResult<OccupationRecord>>(liveApp, {
      method: 'GET',
      path: '/api/occupations?q=software',
    });
    expect(liveResponse.json.ok).toBe(true);
    if (liveResponse.json.ok) {
      expect(liveResponse.json.data[0]?.essential_skills).toEqual([
        'analyse software specifications',
      ]);
      expect(liveResponse.json.data[0]?.optional_skills).toEqual(['write tests']);
    }
  });

  it('restricts production cross-origin requests to the configured allowlist', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousCorsOrigin = process.env.CORS_ORIGIN;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.CORS_ORIGIN;
      app = createApp(store);
      const defaultResponse = await requestApp(app, {
        method: 'GET',
        path: '/api/health',
        headers: { Origin: 'https://untrusted.example' },
      });
      expect(defaultResponse.headers['access-control-allow-origin']).toBeUndefined();

      process.env.CORS_ORIGIN = 'https://app.example';
      app = createApp(store);
      const allowedResponse = await requestApp(app, {
        method: 'GET',
        path: '/api/health',
        headers: { Origin: 'https://app.example' },
      });
      const rejectedResponse = await requestApp(app, {
        method: 'GET',
        path: '/api/health',
        headers: { Origin: 'https://untrusted.example' },
      });
      expect(allowedResponse.headers['access-control-allow-origin']).toBe('https://app.example');
      expect(rejectedResponse.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousCorsOrigin === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = previousCorsOrigin;
    }
  });

  it('persists and isolates structured 8-section role gap analyses per user', async () => {
    const userA = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: { email: 'uxa@example.com', password: 'Password123!', display_name: 'UX A' },
    });
    const userB = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: { email: 'uxb@example.com', password: 'Password123!', display_name: 'UX B' },
    });

    const created = await requestApp<{ ok: boolean; analysis: { id: string; target_role_title: string } }>(app, {
      method: 'POST',
      path: '/api/gap-analyses',
      headers: { Authorization: `Bearer ${userA.json.token}` },
      body: {
        target_role_title: 'Senior UX Designer',
        target_role_level: 'Senior',
        skills: [
          {
            name: 'Usability Testing',
            category: 'technical',
            subcategory: 'Prototyping and testing',
            required_level: 3,
            current_level: 2,
            priority: 'critical',
          },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.json.analysis.target_role_title).toBe('Senior UX Designer');

    const listB = await requestApp<{ analyses: unknown[] }>(app, {
      method: 'GET',
      path: '/api/gap-analyses',
      headers: { Authorization: `Bearer ${userB.json.token}` },
    });
    expect(listB.status).toBe(200);
    expect(listB.json.analyses).toHaveLength(0);

    const deleteByB = await requestApp(app, {
      method: 'DELETE',
      path: `/api/gap-analyses/${created.json.analysis.id}`,
      headers: { Authorization: `Bearer ${userB.json.token}` },
    });
    expect(deleteByB.status).toBe(404);
  });

  it('grades weekly test scores with a 70% passing threshold', async () => {
    const user = await requestApp<{ token: string }>(app, {
      method: 'POST',
      path: '/api/auth/register',
      body: { email: 'quiz@example.com', password: 'Password123!', display_name: 'Quiz User' },
    });
    const headers = { Authorization: `Bearer ${user.json.token}` };
    const created = await requestApp<{ program: { id: string } }>(app, {
      method: 'POST',
      path: '/api/learning-programs',
      headers,
      body: {
        title: 'Quiz Program',
        target_role: 'Developer',
        duration_weeks: 2,
        skills: [{ name: 'HTML', starting_level: 1, target_level: 3 }],
      },
    });

    const failedAttempt = await requestApp<{
      program: { week_progress: Array<{ test_score_percent?: number; test_passed?: boolean }> };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers,
      body: { completed_focus: [], test_score_percent: 60 },
    });
    expect(failedAttempt.status).toBe(201);
    expect(failedAttempt.json.program.week_progress[0]?.test_score_percent).toBe(60);
    expect(failedAttempt.json.program.week_progress[0]?.test_passed).toBe(false);

    const passedAttempt = await requestApp<{
      program: { week_progress: Array<{ test_score_percent?: number; test_passed?: boolean }> };
    }>(app, {
      method: 'POST',
      path: `/api/learning-programs/${created.json.program.id}/weeks/1/progress`,
      headers,
      body: { completed_focus: [], test_score_percent: 80 },
    });
    expect(passedAttempt.status).toBe(201);
    expect(passedAttempt.json.program.week_progress[0]?.test_score_percent).toBe(80);
    expect(passedAttempt.json.program.week_progress[0]?.test_passed).toBe(true);
  });
});
