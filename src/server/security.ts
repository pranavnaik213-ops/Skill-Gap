import type express from 'express';

export function securityHeadersAndHttps(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const host = req.headers.host ?? '';
  const isLocalhost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const forceHttps =
    process.env.FORCE_HTTPS === 'true' ||
    (process.env.NODE_ENV === 'production' && !isLocalhost);

  if (isHttps || forceHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (forceHttps && !isHttps && host) {
    res.redirect(301, `https://${host}${req.originalUrl}`);
    return;
  }

  next();
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const hits = new Map<string, number[]>();

  return function rateLimitMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ): void {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      const retryAfterSec = Math.ceil(options.windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment before trying again.',
      });
      return;
    }

    recent.push(now);
    hits.set(key, recent);

    if (hits.size > 1000) {
      for (const [entryKey, timestamps] of hits.entries()) {
        if (!timestamps.some((ts) => ts > cutoff)) {
          hits.delete(entryKey);
        }
      }
    }

    next();
  };
}

const ACCOUNT_LOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const failedLoginAttempts = new Map<string, { count: number; lockedUntil: number }>();

export function checkAccountLock(email: string): number | null {
  const entry = failedLoginAttempts.get(email);
  if (!entry) return null;
  if (entry.lockedUntil > Date.now()) {
    return Math.ceil((entry.lockedUntil - Date.now()) / 1000);
  }
  if (entry.lockedUntil !== 0) {
    failedLoginAttempts.delete(email);
  }
  return null;
}

export function recordFailedLogin(email: string): void {
  const curr = failedLoginAttempts.get(email) ?? { count: 0, lockedUntil: 0 };
  const count = curr.count + 1;
  failedLoginAttempts.set(email, {
    count,
    lockedUntil: count >= MAX_FAILED_ATTEMPTS ? Date.now() + ACCOUNT_LOCK_WINDOW_MS : 0,
  });
}

export function clearFailedLogins(email: string): void {
  failedLoginAttempts.delete(email);
}

export function isBotSubmission(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  if (typeof record.sp_hp_field === 'string' && record.sp_hp_field.trim().length > 0) {
    return true;
  }
  if (typeof record.website === 'string' && record.website.trim().length > 0) {
    return true;
  }
  if (typeof record.company_url === 'string' && record.company_url.trim().length > 0) {
    return true;
  }
  return false;
}
