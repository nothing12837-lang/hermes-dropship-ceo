import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { deriveDomainKey, hmacSha3_512, readTextWithLimit } from '@/lib/security/pq-crypto';
import { getServiceSupabase } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_EVENT_TYPES = new Set([
  'page_view',
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'add_shipping_info',
  'purchase',
  'session_ping',
]);

function cleanString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\0/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

function safeDecodeHeader(value: string | null, maxLen = 64): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value).trim().slice(0, maxLen) || null;
  } catch {
    return value.trim().slice(0, maxLen) || null;
  }
}

const EPHEMERAL_TELEMETRY_SECRET = randomBytes(32);

function ipHash(headers: Headers): string {
  const baseSecret =
    process.env.ADMIN_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.COD_OTP_SECRET?.trim() ||
    EPHEMERAL_TELEMETRY_SECRET;
  const day = new Date().toISOString().slice(0, 10);
  const dailyKey = deriveDomainKey(baseSecret, `rareember:telemetry:${day}`, 32);
  return hmacSha3_512(dailyKey, clientIp(headers)).slice(0, 24);
}

const BOT_USER_AGENT_RE =
  /(bot|crawler|spider|headless|playwright|puppeteer|selenium|phantomjs|lighthouse|pagespeed|gtmetrix|bingpreview|slurp|duckduckbot|yandex|baiduspider|bytespider|petalbot|ahrefs|semrush|mj12bot|dotbot|curl|wget|python-requests|python-urllib|axios|node-fetch|go-http-client|facebookexternalhit|whatsapp|telegrambot|twitterbot|discordbot|slackbot|linkedinbot|applebot|gptbot|claudebot|anthropic|perplexity|monitoring|uptime)/i;

function isAutomatedTraffic(ua: string): boolean {
  const clean = ua.trim();
  return !clean || BOT_USER_AGENT_RE.test(clean);
}

/**
 * Privacy-first real-time visitor & e-commerce funnel beacon for Hermes live analytics.
 * Stores strictly anonymized event + geo headers into public.analytics_events. Never stores IPs or PII.
 */
export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent') || '';
  if (isAutomatedTraffic(ua)) {
    return new NextResponse(null, { status: 204 });
  }

  const hash = ipHash(req.headers);
  const rl = checkRateLimit(`telemetry:${hash}`, 120, 60_000);
  if (!rl.allowed) {
    return new NextResponse(null, { status: 204 });
  }

  try {
    const rawBody = await readTextWithLimit(req, 1500);
    if (!rawBody.ok || !rawBody.text) {
      return new NextResponse(null, { status: 204 });
    }
    const raw = rawBody.text;

    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      body = null;
    }

    const type = body ? String(body.type || '').trim() : '';
    if (!body || !ALLOWED_EVENT_TYPES.has(type)) {
      return new NextResponse(null, { status: 204 });
    }

    const device = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'desktop';
    const rawMeta = body.meta && typeof body.meta === 'object' ? (body.meta as Record<string, unknown>) : {};
    const numValue =
      typeof rawMeta.value === 'number' && Number.isFinite(rawMeta.value) && rawMeta.value >= 0
        ? Math.min(Math.round(rawMeta.value), 10_000_000)
        : undefined;

    const row = {
      type,
      session_id: cleanString(body.sessionId, 64),
      path: cleanString(body.path, 300),
      referrer: cleanString(body.referrer, 700),
      product_id: cleanString(body.productId, 200),
      meta: {
        d: cleanString(rawMeta.device, 20) || device,
        title: cleanString(rawMeta.title, 120),
        value: numValue,
        city: safeDecodeHeader(req.headers.get('x-vercel-ip-city')),
        region: safeDecodeHeader(req.headers.get('x-vercel-ip-country-region'), 32),
        country: safeDecodeHeader(req.headers.get('x-vercel-ip-country'), 16),
      },
    };

    const svc = getServiceSupabase();
    if (svc) {
      await svc.from('analytics_events').insert(row);
    } else {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (url && key) {
        await createClient(url, key).from('analytics_events').insert(row);
      }
    }
  } catch {
    // Non-blocking: storefront analytics never breaks UX.
  }

  return new NextResponse(null, { status: 204 });
}
