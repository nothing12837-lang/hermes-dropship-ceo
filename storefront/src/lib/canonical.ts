/**
 * Canonical Site Domain & URL Helper for RareEmber.
 * Strictly guarantees canonical production domain https://www.rareember.shop
 * to prevent OAuth, password-reset, and webview domain mismatches.
 */
export function getCanonicalSiteUrl(): string {
  // In production environments (or when VERCEL_ENV is production), strictly return canonical domain
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production') {
    return 'https://www.rareember.shop';
  }

  // Allow localhost for local development & unit testing
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
      return origin;
    }
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (appUrl && (appUrl.includes('localhost') || appUrl.includes('127.0.0.1'))) {
    return appUrl.replace(/\/$/, '');
  }

  return 'https://www.rareember.shop';
}

/**
 * Generates an absolute canonical auth callback URL.
 */
export function safeRedirectPath(raw: string | null | undefined, fallback = '/'): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const base = 'https://www.rareember.shop';
    const resolved = new URL(value, base);
    if (resolved.origin !== base) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}` || fallback;
  } catch {
    return fallback;
  }
}

export function getCanonicalAuthCallbackUrl(nextPath = '/profile'): string {
  const base = getCanonicalSiteUrl();
  const cleanNext = safeRedirectPath(nextPath, '/profile');
  return `${base}/auth/callback?next=${encodeURIComponent(cleanNext)}`;
}
