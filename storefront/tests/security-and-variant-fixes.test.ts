import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  normalizeEmail,
  escapePostgrestLike,
  sanitizeCheckoutItems,
} from '@/lib/security/validation';
import { POST as codVerifyPost } from '@/app/api/cod-otp/verify/route';

const mockOrderRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'delivered',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  user_email: 'rohan@gmail.com',
  shipping_address: { phone: '9812345678' },
  items: [{ title: 'Test Drop', price: 749, qty: 1 }],
};

const mockAnalyticsRows = [
  {
    type: 'page_view',
    session_id: 're_sum_1',
    path: '/',
    referrer: 'https://www.instagram.com/',
    product_id: null,
    ts: new Date().toISOString(),
    meta: { d: 'mobile', city: 'Mumbai', country: 'IN' },
  },
  {
    type: 'page_view',
    session_id: 're_sum_2',
    path: '/shop',
    referrer: 'https://www.google.com/',
    product_id: null,
    ts: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
    meta: { d: 'desktop', city: 'Sao Paulo', country: 'BR' },
  },
];

function createFluentTableMock(table: string) {
  let isSingleLookup = false;
  let pendingInsertRow: Record<string, unknown> | null = null;

  const getRows = () => {
    if (table === 'orders') return [mockOrderRecord];
    if (table === 'analytics_events') return mockAnalyticsRows;
    return [];
  };

  const makeResult = () => {
    if (pendingInsertRow) {
      return { data: isSingleLookup ? { id: 'ret-1', ...pendingInsertRow } : [pendingInsertRow], error: null };
    }
    const rows = getRows();
    if (isSingleLookup) {
      return { data: rows[0] || null, error: null };
    }
    return { data: rows, error: null };
  };

  const chain: Record<string, unknown> = {
    select: () => proxy,
    eq: () => proxy,
    neq: () => proxy,
    ilike: () => proxy,
    or: () => proxy,
    in: () => proxy,
    gte: () => proxy,
    lte: () => proxy,
    order: () => proxy,
    limit: () => proxy,
    range: () => proxy,
    insert: (row: Record<string, unknown>) => {
      pendingInsertRow = row;
      return proxy;
    },
    update: () => proxy,
    maybeSingle: () => {
      isSingleLookup = true;
      return Promise.resolve(makeResult());
    },
    single: () => {
      isSingleLookup = true;
      return Promise.resolve(makeResult());
    },
    then: (onFulfilled: (val: unknown) => unknown, onRejected?: (err: unknown) => unknown) =>
      Promise.resolve(makeResult()).then(onFulfilled, onRejected),
  };

  const proxy: unknown = new Proxy(chain, {
    get(target, prop) {
      if (prop in target) return target[prop as keyof typeof target];
      return () => proxy;
    },
  });

  return proxy;
}

const sharedMockSupabase = {
  from: (table: string) => createFluentTableMock(table),
};

vi.mock('@/lib/supabase/admin', () => ({
  getServiceRoleSupabase: () => sharedMockSupabase,
  supabaseAdmin: sharedMockSupabase,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => sharedMockSupabase,
}));

vi.mock('@/lib/notifications/telegram', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications/telegram')>();
  return {
    ...actual,
    sendFounderTelegramAlert: vi.fn().mockResolvedValue(true),
    notifyTelegramReturnClaim: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('@/lib/notifications/email', () => ({
  sendReturnClaimConfirmationEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

import { POST as returnsPost } from '@/app/api/returns/route';
import { getBusinessSummary } from '@/lib/agent/control-plane';

describe('Security Validation & Injection Protections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test_service_role_key_returns');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects PostgREST filter injection characters in emails while accepting valid emails', () => {
    expect(normalizeEmail('rohan.sharma+drop@gmail.com')).toBe('rohan.sharma+drop@gmail.com');
    expect(normalizeEmail('attacker@evil.com,id.neq.0')).toBeNull();
    expect(normalizeEmail('bad(inject)@gmail.com')).toBeNull();
    expect(normalizeEmail('wild*card@gmail.com')).toBeNull();
    expect(normalizeEmail('pct%test@gmail.com')).toBeNull();
  });

  it('escapes PostgREST ILIKE wildcards and backslashes safely', () => {
    expect(escapePostgrestLike('user%_test\\bar')).toBe('user\\%\\_test\\\\bar');
  });

  it('blocks XSS and SVG protocols in sanitizeCheckoutItems customImage & imageUrl', () => {
    const result = sanitizeCheckoutItems([
      {
        id: '32608150',
        title: 'Drop',
        price: 1649,
        qty: 1,
        customImage: 'javascript:alert(1)',
        imageUrl: 'data:text/html,<script>alert(1)</script>',
      },
      {
        id: '32608150',
        title: 'Drop SVG',
        price: 1649,
        qty: 1,
        customImage: 'data:image/svg+xml;base64,PHN2Zz4=',
        imageUrl: 'https://cdn.rareember.shop/art.png',
      },
      {
        id: '32608150',
        title: 'Valid Raster',
        price: 1649,
        qty: 1,
        customImage: 'data:image/png;base64,iVBORw0KGgo=',
        imageUrl: '/images/mock.png',
      },
    ]);

    expect(result).not.toBeNull();
    expect(result![0].customImage).toBeUndefined();
    expect(result![0].imageUrl).toBeUndefined();
    expect(result![1].customImage).toBeUndefined();
    expect(result![1].imageUrl).toBe('https://cdn.rareember.shop/art.png');
    expect(result![2].customImage).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(result![2].imageUrl).toBe('/images/mock.png');
  });

  it('rejects malformed or non-Indian phones in /api/cod-otp/verify before minting tokens', async () => {
    const resInvalidPhone = await codVerifyPost(
      new NextRequest('https://www.rareember.shop/api/cod-otp/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'buyer@gmail.com',
          phone: '512345',
          otp: '123456',
          token: 'invalid',
        }),
      })
    );
    expect(resInvalidPhone.status).toBe(400);

    const resMalformed = await codVerifyPost(
      new NextRequest('https://www.rareember.shop/api/cod-otp/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-valid-json',
      })
    );
    expect(resMalformed.status).toBe(400);
  });

  it('enforces exact email or full 10-digit phone match in /api/returns (blocks 6-digit & substring bypass)', async () => {
    const partialPhoneRes = await returnsPost(
      new NextRequest('https://www.rareember.shop/api/returns', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: '11111111-1111-4111-8111-111111111111',
          contact: '123456',
          resolution: 'exchange',
          reasonCode: 'sizing_issue',
          sizeRequested: 'L',
        }),
      })
    );
    expect(partialPhoneRes.status).toBe(403);

    const substringEmailRes = await returnsPost(
      new NextRequest('https://www.rareember.shop/api/returns', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: '11111111-1111-4111-8111-111111111111',
          contact: 'evilrohan@gmail.com',
          resolution: 'exchange',
          reasonCode: 'sizing_issue',
          sizeRequested: 'L',
        }),
      })
    );
    expect(substringEmailRes.status).toBe(403);

    const exactPhoneRes = await returnsPost(
      new NextRequest('https://www.rareember.shop/api/returns', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: '11111111-1111-4111-8111-111111111111',
          contact: '+91 9812345678',
          resolution: 'exchange',
          reasonCode: 'sizing_issue',
          sizeRequested: 'L',
        }),
      })
    );
    expect(exactPhoneRes.status).toBe(200);
  });

  it('includes full 24h traffic metrics in getBusinessSummary without 180m truncation', async () => {
    const summary = await getBusinessSummary(7);
    expect(summary.ok).toBe(true);
    expect(summary.liveTraffic.activeVisitorsLast24h).toBe(2);
    expect(summary.liveTraffic.activeVisitorsLast30m).toBe(1);
    expect(summary.liveTraffic.topCountries.map((c) => c.country)).toEqual(
      expect.arrayContaining(['IN', 'BR'])
    );
  });
});
