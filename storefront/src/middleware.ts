import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Middleware: Canonical Domain Enforcement & Edge Route Handling.
 * Immediately redirects all non-canonical hostnames (e.g., *.vercel.app, bare rareember.shop)
 * to https://www.rareember.shop via 308 Permanent Redirect, preserving path and query params.
 */
export function middleware(request: NextRequest) {
  const host = request.headers.get('host') || '';
  const hostname = host.split(':')[0].toLowerCase();

  // Exclude local development environments
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.local') ||
    hostname.includes('192.168.');

  const { pathname, search } = request.nextUrl;

  if (!isLocal) {
    const isBareDomain = hostname === 'rareember.shop';
    const isVercelDomain = hostname.endsWith('.vercel.app');

    if (isBareDomain || isVercelDomain) {
      const destination = `https://www.rareember.shop${pathname}${search}`;
      return NextResponse.redirect(destination, 308);
    }
  }

  // Block legacy test/sandbox or purged blank/unprinted/180-GSM product URLs at the edge with true 404/410
  if (pathname.startsWith('/product/')) {
    const ACTIVE_ID_RE = /(?:32585561|32585584|32585570|32493470|32476629|32585577|32493953|32493938|32476280|32476431|32476620|32476332)/;
    if (/^\/product\/(?:rare-ember-gateway-test-pass|.*test[-_ ]?pass.*)/i.test(pathname)) {
      return new NextResponse('Drop Not Located', { status: 404 });
    }
    if (
      !ACTIVE_ID_RE.test(pathname) &&
      /(?:^|[-_/])(blank|180[-_ ]?gsm|classic[-_ ]?crew|basic[-_ ]?t[-_ ]?shirt|crop[-_ ]?top|baby[-_ ]?tee|tank[-_ ]?top|raglan|ringer|v[-_ ]?neck|desk[-_ ]?mat|mouse[-_ ]?pad|coffee[-_ ]?mug|coaster|bookmark|scrunchie|tattoo|button[-_ ]?badge|romper|kids|girl|boy|balaclava|arm[-_ ]?sleeve)(?:[-_/]|$)/i.test(pathname)
    ) {
      return new NextResponse('Drop Permanently Removed', { status: 410 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt, manifest.json
     * - static image/asset extensions
     */
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)',
  ],
};
