import { fixedTimeEqual, isTrustedMutationOrigin } from './pq-crypto';

/**
 * Shared-secret auth for ops endpoints (admin panel, cron worker).
 * Secrets come from env only — never hardcode, never log.
 * Uses fixed-width SHA-512 + timingSafeEqual (zero length or timing leak),
 * safe cookie parsing (zero URIError DoS), and Same-Origin CSRF checks.
 */

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return null;
}

function extractCookieToken(req: Request): string | null {
  const cookie = req.headers.get('cookie') ?? '';
  const match = cookie.match(/(?:^|;\s*)admin_token=([^;]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return null;
  }
}

function extractToken(req: Request): string | null {
  return extractBearerToken(req) ?? extractCookieToken(req);
}

export function requireEnvSecret(name: 'ADMIN_SECRET' | 'CRON_SECRET'): string | null {
  const v = process.env[name];
  return v && v.trim() !== '' ? v.trim() : null;
}

export function isAuthorized(req: Request, expected: string | null): boolean {
  if (!expected) return false;
  const bearer = extractBearerToken(req);
  if (bearer) return fixedTimeEqual(bearer, expected);
  const cookie = extractCookieToken(req);
  if (!cookie) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD' && !isTrustedMutationOrigin(req)) {
    return false;
  }
  return fixedTimeEqual(cookie, expected);
}

/**
 * Admin panel + admin API. Accepts ADMIN_SECRET only.
 * Enforces Same-Origin CSRF protection on cookie-authenticated mutations.
 *
 * SECURITY: never add a hardcoded fallback token here.
 */
export function isAdmin(req: Request): boolean {
  const adminSecret = process.env.ADMIN_SECRET?.trim();
  if (!adminSecret) return false;
  return isAuthorized(req, adminSecret);
}

/** Cron worker (Vercel Cron sends Authorization: Bearer <CRON_SECRET>). */
export function isCron(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const bearer = extractBearerToken(req);
  if (bearer) return fixedTimeEqual(bearer, cronSecret);
  const token = extractToken(req);
  if (!token) return false;
  return fixedTimeEqual(token, cronSecret);
}
