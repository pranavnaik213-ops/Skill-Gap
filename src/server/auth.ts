import crypto from 'node:crypto';
import type express from 'express';
import type {
  AuditEventType,
  AuditLogEntry,
  AuthUser,
  SessionRecord,
  UserAccountRecord,
} from '../shared/types.js';
import type { SkillPathStore } from './store.js';

export const DEFAULT_ADMIN_EMAIL =
  process.env.SKILLPATH_ADMIN_EMAIL?.trim().toLowerCase() || 'admin@skillpath.local';
export const DEFAULT_ADMIN_PASSWORD = (() => {
  if (process.env.SKILLPATH_ADMIN_PASSWORD) {
    return process.env.SKILLPATH_ADMIN_PASSWORD;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SKILLPATH_ADMIN_PASSWORD must be set in production.');
  }
  return 'Admin@SkillPath2026';
})();

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_AUDIT_LOGS = 200;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function toPublicUser(user: UserAccountRecord): AuthUser {
  const { password_hash: _ignored, ...publicUser } = user;
  return publicUser;
}

export async function ensureDefaultAdmin(store: SkillPathStore): Promise<void> {
  const data = await store.read();
  const hasAdmin = data.users.some((u) => u.role === 'admin');
  if (hasAdmin) return;

  const now = new Date().toISOString();
  const adminAccount: UserAccountRecord = {
    id: crypto.randomUUID(),
    email: DEFAULT_ADMIN_EMAIL,
    display_name: 'SkillPath Administrator',
    role: 'admin',
    status: 'active',
    target_occupation_uri: null,
    target_occupation_title: null,
    created_at: now,
    updated_at: now,
    last_login_at: null,
    password_hash: hashPassword(DEFAULT_ADMIN_PASSWORD),
  };

  await store.update((curr) => {
    if (curr.users.some((u) => u.role === 'admin')) {
      return curr;
    }
    return {
      ...curr,
      users: [adminAccount, ...curr.users],
    };
  });
}

export async function createSession(store: SkillPathStore, userId: string): Promise<SessionRecord> {
  const now = Date.now();
  const session: SessionRecord = {
    token: crypto.randomBytes(32).toString('hex'),
    user_id: userId,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + SESSION_TTL_MS).toISOString(),
  };

  await store.update((curr) => {
    const activeSessions = curr.sessions.filter(
      (s) => new Date(s.expires_at).getTime() > now,
    );
    return {
      ...curr,
      sessions: [session, ...activeSessions],
    };
  });

  return session;
}

export async function resolveSessionUser(store: SkillPathStore, token: string): Promise<AuthUser | null> {
  if (!token) return null;
  const data = await store.read();
  const now = Date.now();
  const session = data.sessions.find(
    (s) => s.token === token && new Date(s.expires_at).getTime() > now,
  );
  if (!session) return null;

  const user = data.users.find((u) => u.id === session.user_id);
  if (!user || user.status !== 'active') return null;

  return toPublicUser(user);
}

export function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    return token.length > 0 ? token : null;
  }
  const fallbackHeader = req.headers['x-session-token'];
  if (typeof fallbackHeader === 'string' && fallbackHeader.trim().length > 0) {
    return fallbackHeader.trim();
  }
  return null;
}

export async function recordAuditLog(
  store: SkillPathStore,
  params: {
    event_type: AuditEventType;
    actor_user_id: string | null;
    actor_email: string;
    target_id?: string | null;
    detail: string;
  },
): Promise<void> {
  const entry: AuditLogEntry = {
    id: crypto.randomUUID(),
    event_type: params.event_type,
    actor_user_id: params.actor_user_id,
    actor_email: params.actor_email,
    target_id: params.target_id ?? null,
    detail: params.detail,
    occurred_at: new Date().toISOString(),
  };

  await store.update((curr) => ({
    ...curr,
    audit_logs: [entry, ...curr.audit_logs].slice(0, MAX_AUDIT_LOGS),
  }));
}
