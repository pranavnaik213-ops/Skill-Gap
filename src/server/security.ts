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
    next();
  };
}

export function isBotSubmission(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  if (typeof record.website === 'string' && record.website.trim().length > 0) {
    return true;
  }
  if (typeof record.company_url === 'string' && record.company_url.trim().length > 0) {
    return true;
  }
  return false;
}
