import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const WINDOW_MS = 60_000;
const edgeBuckets = new Map<string, number[]>();

function hitEdge(key: string, limit: number): boolean {
  const now = Date.now();
  if (edgeBuckets.size > 2000) {
    for (const [k, arr] of edgeBuckets) {
      const active = arr.filter((t) => now - t < WINDOW_MS);
      if (active.length === 0) edgeBuckets.delete(k);
      else edgeBuckets.set(k, active);
    }
  }
  const hits = (edgeBuckets.get(key) || []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  edgeBuckets.set(key, hits);
  if (edgeBuckets.size > 5000) {
    const oldest = edgeBuckets.keys().next().value;
    if (oldest) edgeBuckets.delete(oldest);
  }
  return hits.length <= limit;
}

/**
 * Middleware: Canonical Domain Enforcement, Edge Rate Limiting & Route Handling.
 * Redirects non-canonical hostnames (*.vercel.app, bare rareember.shop) to https://www.rareember.shop.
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
    const ACTIVE_ID_RE = /(?:32585561|32585584|32585570|32476629|32585577|32493938|32607990|32608032|32608139|32608150|32608173|32608180|32608189|32608216|32608231|32611148|32611173|32611509|32611552|32611555|32611694|32643014|32643060|32643072|32643123|32643147|32646714|32646760|32646792|32646817|32646920|32646933|32646973|32646981)/;
    if (/^\/product\/(?:rare-ember-gateway-test-pass|.*test[-_ ]?pass.*)/i.test(pathname)) {
      return new NextResponse('Drop Not Located', { status: 404 });
    }
    if (/(?:32493953|32493470|32608129|32608402|32608409|32611584|32611621|32611661|32476332|32476280|32476431|32608202|32635708|32635746|32635761|32637344|32637532|32637609|32637781|32637815|32637834|32637895|32637919|32637969|32476620)/.test(pathname)) {
      return new NextResponse('Drop Permanently Removed', { status: 410 });
    }
    if (
      !ACTIVE_ID_RE.test(pathname) &&
      /(?:^|[-_/])(blank|180[-_ ]?gsm|classic[-_ ]?crew|basic[-_ ]?t[-_ ]?shirt|crop[-_ ]?top|baby[-_ ]?tee|tank[-_ ]?top|raglan|ringer|v[-_ ]?neck|desk[-_ ]?mat|mouse[-_ ]?pad|coffee[-_ ]?mug|coaster|bookmark|scrunchie|tattoo|button[-_ ]?badge|romper|kids|girl|boy|balaclava|arm[-_ ]?sleeve)(?:[-_/]|$)/i.test(pathname)
    ) {
      return new NextResponse('Drop Permanently Removed', { status: 410 });
    }
  }

  // Never rate-limit payment/bot webhooks so retries aren't dropped.
  if (pathname.startsWith('/api/webhooks/')) {
    const res = NextResponse.next();
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  }

  const ip =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown';

  if (pathname === '/api/telemetry/collect') {
    if (!hitEdge(`telemetry:${ip}`, 120)) return new NextResponse(null, { status: 204 });
  } else if (pathname === '/api/mcp' || pathname.startsWith('/api/admin/')) {
    if (!hitEdge(`ops:${ip}`, 90)) {
      return NextResponse.json({ ok: false, error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': '60' } });
    }
  } else if (pathname.startsWith('/api/')) {
    if (!hitEdge(`api:${ip}`, 45)) {
      return NextResponse.json({ ok: false, error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': '60' } });
    }
  } else if (!hitEdge(`page:${ip}`, 150)) {
    return new NextResponse('Too many requests', { status: 429 });
  }

  const res = NextResponse.next();
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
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
