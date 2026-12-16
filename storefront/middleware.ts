import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Edge rate limiter (per-IP sliding window, in-memory).
// NOTE: resets on cold start / across regions — use Redis/Upstash in prod.
const buckets = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQ = 120;

function hit(ip: string): boolean {
  const now = Date.now();
  const hits = (buckets.get(ip) || []).filter(t => now - t < WINDOW_MS);
  hits.push(now);
  buckets.set(ip, hits);
  if (buckets.size > 5000) {
    const first = buckets.keys().next().value;
    if (first) buckets.delete(first);
  }
  return hits.length <= MAX_REQ;
}

export function middleware(req: NextRequest) {
  // Prefer the edge platform header, then the LAST proxy-appended hop.
  // The left-most x-forwarded-for entry is supplied by the caller and can be
  // rotated per request, which made every rate limit bypassable.
  const ip =
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';

  // Strict edge redirect/block: fix Search Console 404/Soft-404 legacy URLs via 301 to /shop,
  // and immediately return 404/410 for forbidden or user-retired SKUs.
  const pathname = req.nextUrl.pathname.toLowerCase();
  const catParam = (req.nextUrl.searchParams.get('cat') || '').toLowerCase();
  const ACTIVE_PRODUCT_ID_RE = /(?:32585561|32585584|32585570|32476629|32585577|32493938|32476280|32476431|32476620|32476332|32607990|32608032|32608139|32608150|32608173|32608180|32608189|32608202|32608216|32608231|32611148|32611173|32611509|32611552|32611555|32611694)/;

  if (pathname === '/shop' && ['blanks', 'womens', 'accessories', 'general'].includes(catParam)) {
    return NextResponse.redirect('https://www.rareember.shop/shop', 301);
  }
  if (
    /^\/product\/(?:rare-ember-button-badge|rare-ember-acrylic-display-stand|crop-top-32476851|rare-ember-unisex-oversized-jersey-64950694|qikink-64950694-oversized-jersey)\/?$/i.test(
      pathname
    )
  ) {
    const dest = pathname.includes('64950694') ? 'https://www.rareember.shop/shop?cat=tees' : 'https://www.rareember.shop/shop';
    return NextResponse.redirect(dest, 301);
  }
  if (
    pathname.startsWith('/product/') &&
    /(?:32493953|32493470|32608129|32608402|32608409|32611584|32611621|32611661)/.test(pathname)
  ) {
    return new NextResponse('Drop Permanently Removed', {
      status: 410,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  if (
    /(calmcloud|lickmat|warm-paw|ember-glow|pawtrack|cozy-nest|aesthetic-scratch|smart-fetch|disinfectant|medicine|medicinal|pharma|pharmaceutical|drug|anti-anxiety|veterinary|antibacterial|sanitizer)/i.test(
      pathname
    ) ||
    (pathname.startsWith('/product/') && /^\/product\/(?:rare-ember-gateway-test-pass|.*test[-_ ]?pass.*)/i.test(pathname))
  ) {
    return new NextResponse('404 Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  if (
    pathname.startsWith('/product/') &&
    !ACTIVE_PRODUCT_ID_RE.test(pathname) &&
    /(?:^|[-_/])(blank|180[-_ ]?gsm|classic[-_ ]?crew|basic[-_ ]?t[-_ ]?shirt|crop[-_ ]?top|baby[-_ ]?tee|tank[-_ ]?top|raglan|ringer|v[-_ ]?neck|desk[-_ ]?mat|mouse[-_ ]?pad|coffee[-_ ]?mug|coaster|bookmark|scrunchie|tattoo|button[-_ ]?badge|romper|kids|girl|boy|balaclava|arm[-_ ]?sleeve)(?:[-_/]|$)/i.test(pathname)
  ) {
    return new NextResponse('Drop Permanently Removed', {
      status: 410,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  // Razorpay webhooks must never be rate limited: a 429 makes the gateway give
  // up, the order stays unpaid and never ships.
  if (req.nextUrl.pathname.startsWith('/api/webhooks/')) {
    const res = NextResponse.next();
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  }

  // Newsletter + checkout abuse guard (separate generous bucket for telemetry beacons & authed MCP/admin calls)
  if (req.nextUrl.pathname === '/api/telemetry/collect') {
    const key = `telemetry:${ip}`;
    const now = Date.now();
    const hits = (buckets.get(key) || []).filter(t => now - t < WINDOW_MS);
    hits.push(now);
    buckets.set(key, hits);
    if (hits.length > 120) {
      return new NextResponse(null, { status: 204 });
    }
  } else if (req.nextUrl.pathname === '/api/mcp' || req.nextUrl.pathname.startsWith('/api/admin/')) {
    const key = `ops:${ip}`;
    const now = Date.now();
    const hits = (buckets.get(key) || []).filter(t => now - t < WINDOW_MS);
    hits.push(now);
    buckets.set(key, hits);
    if (hits.length > 90) {
      return NextResponse.json(
        { ok: false, error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
  } else if (req.nextUrl.pathname.startsWith('/api/')) {
    const key = `api:${ip}`;
    const now = Date.now();
    const hits = (buckets.get(key) || []).filter(t => now - t < WINDOW_MS);
    hits.push(now);
    buckets.set(key, hits);
    if (hits.length > 30) {
      return NextResponse.json(
        { ok: false, error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
  } else if (!hit(ip)) {
    return new NextResponse('Too many requests', { status: 429 });
  }

  const res = NextResponse.next();
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
}

// Narrow the matcher. The previous pattern also matched RSC prefetch requests
// and static assets, so browsing a page consumed the 120/min page budget and
// the 30/min API budget, and real visitors (and crawlers) got 429'd.
export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\.(?:svg|png|jpg|jpeg|webp|gif|ico|webmanifest|txt|xml)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
        { type: 'header', key: 'rsc', value: 'prefetch' },
      ],
    },
  ],
};
