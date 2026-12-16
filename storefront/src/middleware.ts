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

  // Redirect Search Console legacy 404/Soft-404 URLs and archived shop filter queries via 301 -> /shop
  const lowerPath = pathname.toLowerCase();
  const catParam = (request.nextUrl.searchParams.get('cat') || '').toLowerCase();
  if (lowerPath === '/shop' && ['blanks', 'womens', 'accessories', 'general'].includes(catParam)) {
    return NextResponse.redirect('https://www.rareember.shop/shop', 301);
  }
  if (
    /^\/product\/(?:rare-ember-button-badge|rare-ember-acrylic-display-stand|crop-top-32476851|rare-ember-unisex-oversized-jersey-64950694|qikink-64950694-oversized-jersey)\/?$/i.test(
      lowerPath
    )
  ) {
    const dest = lowerPath.includes('64950694') ? 'https://www.rareember.shop/shop?cat=tees' : 'https://www.rareember.shop/shop';
    return NextResponse.redirect(dest, 301);
  }

  // Block legacy test/sandbox or purged blank/unprinted/180-GSM product URLs at the edge with true 404/410
  if (pathname.startsWith('/product/')) {
    const ACTIVE_ID_RE = /(?:32585561|32585584|32585570|32476629|32585577|32493938|32476280|32476431|32476620|32476332|32607990|32608032|32608139|32608150|32608173|32608180|32608189|32608202|32608216|32608231|32611148|32611173|32611509|32611552|32611555|32611694)/;
    if (/^\/product\/(?:rare-ember-gateway-test-pass|.*test[-_ ]?pass.*)/i.test(pathname)) {
      return new NextResponse('Drop Not Located', { status: 404 });
    }
    if (/(?:32493953|32493470|32608129|32608402|32608409|32611584|32611621|32611661)/.test(pathname)) {
      return new NextResponse('Drop Permanently Removed', { status: 410 });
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
