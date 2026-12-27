import { randomBytes, timingSafeEqual } from 'crypto';
import { NextRequest } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase-server';
import { requireEnvSecret } from '@/lib/security/auth';
import { estimateOrderFactoryCost, isTestOrder, verifyQikinkAuth } from '@/lib/fulfillment/qikink';
import { isDisallowed180GsmOrThin, isKidsProduct } from '@/lib/data/products';
import localCatalog from '@/lib/data/qikink-products.json';
import { escapeHtml, sendFounderTelegramAlert } from '@/lib/notifications/telegram';
import { listHostingerInboxEmails, readHostingerEmail, sendHostingerReply } from '@/lib/mail/hostinger';
import { GET as adminOrdersGet, PATCH as adminOrdersPatch, POST as adminOrdersPost, DELETE as adminOrdersDelete } from '@/app/api/admin/orders/route';
import { GET as adminSupportGet, PATCH as adminSupportPatch, POST as adminSupportPost, DELETE as adminSupportDelete } from '@/app/api/admin/support/route';
import { GET as adminReturnsGet, POST as adminReturnsPost } from '@/app/api/admin/returns/approve/route';
import { GET as adminProductsGet, PATCH as adminProductsPatch, DELETE as adminProductsDelete } from '@/app/api/admin/products/route';
import { POST as dailyAgentPost } from '@/app/api/agent/daily/route';

export type ImportantActionName =
  | 'fulfill_qikink_order'
  | 'update_order_status'
  | 'send_support_reply'
  | 'reply_inbox_email'
  | 'release_return_action'
  | 'update_product'
  | 'run_daily_retention'
  | 'delete_record';

export const IMPORTANT_ACTIONS = new Set<ImportantActionName>([
  'fulfill_qikink_order',
  'update_order_status',
  'send_support_reply',
  'reply_inbox_email',
  'release_return_action',
  'update_product',
  'run_daily_retention',
  'delete_record',
]);

export interface ApprovalRecordBody {
  approvalId: string;
  status: 'pending' | 'executing' | 'executed' | 'failed' | 'rejected';
  action: ImportantActionName;
  args: Record<string, unknown>;
  preview: string;
  requestedBy: string;
  createdAt: string;
  expiresAt: string;
  executedAt?: string;
  actor?: string;
  result?: unknown;
  rejectReason?: string;
}

function makeInternalAdminRequest(path: string, method: string, body?: Record<string, unknown>): NextRequest {
  const secret = requireEnvSecret('ADMIN_SECRET') || requireEnvSecret('CRON_SECRET');
  if (!secret) {
    throw new Error('ADMIN_SECRET is not configured');
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    'x-forwarded-for': '127.0.0.1',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  return new NextRequest(`https://www.rareember.shop${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function normalizeReferrerSource(referrer: string | null | undefined): string {
  const r = String(referrer || '').toLowerCase();
  if (!r) return 'Direct';
  if (r.includes('instagram') || r.includes('l.instagram') || r.includes('ig.me')) return 'Instagram';
  if (r.includes('google.')) return 'Google';
  if (r.includes('youtube') || r.includes('youtu.be')) return 'YouTube';
  if (r.includes('facebook') || r.includes('fb.')) return 'Facebook';
  if (r.includes('rareember.shop')) return 'Internal';
  try {
    return new URL(referrer!).hostname.replace(/^www\./, '');
  } catch {
    return 'Referral';
  }
}

function getSessionKey(ev: { session_id?: string | null; path?: string | null; meta?: any }): string {
  if (ev.session_id) return String(ev.session_id);
  const meta = (ev.meta && typeof ev.meta === 'object' ? ev.meta : {}) as Record<string, unknown>;
  return `anon:${String(meta.d || 'unk')}:${String(meta.city || '')}:${String(ev.path || '/')}`;
}

async function fetchAnalyticsWindow(
  supabase: NonNullable<ReturnType<typeof getServiceSupabase>>,
  cutoffIso: string,
  maxRows = 10_000
) {
  const PAGE_SIZE = 1000;
  const rows: any[] = [];
  let offset = 0;

  while (rows.length < maxRows) {
    const query: any = supabase
      .from('analytics_events')
      .select('id,ts,type,session_id,path,referrer,product_id,meta')
      .gte('ts', cutoffIso)
      .order('ts', { ascending: false });

    const { data, error } =
      typeof query.range === 'function'
        ? await query.range(offset, offset + PAGE_SIZE - 1)
        : await query.limit(maxRows);

    if (error) {
      return { data: null, error };
    }
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (typeof query.range !== 'function' || batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return { data: rows.slice(0, maxRows), error: null };
}

export async function getRealtimeVisitors(minutes = 30) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  // Support up to 7 days (10,080 minutes), including full 24h (1,440 minutes) access
  const clampedMinutes = Math.min(10_080, Math.max(5, Math.round(Number(minutes) || 30)));
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - clampedMinutes * 60_000).toISOString();
  const fiveMinCutoff = nowMs - 5 * 60_000;
  const thirtyMinCutoff = nowMs - 30 * 60_000;
  const dayCutoff = nowMs - 1440 * 60_000;

  const { data, error } = await fetchAnalyticsWindow(supabase, cutoffIso, 10_000);

  if (error) {
    return { ok: false, error: `Analytics query failed: ${error.message}` };
  }

  const rows = data ?? [];
  const fiveMinSessions = new Set<string>();
  const thirtyMinSessions = new Set<string>();
  const daySessions = new Set<string>();
  const windowSessions = new Map<
    string,
    {
      sessionId: string;
      lastSeen: string;
      lastPath: string;
      productId: string | null;
      device: string;
      city: string | null;
      country: string | null;
      referrerSource: string;
      eventCount: number;
      events: string[];
    }
  >();
  const pageCounts = new Map<string, number>();
  const productCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  const cityCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const deviceCounts: Record<string, number> = { mobile: 0, desktop: 0, unknown: 0 };
  const typeCounts: Record<string, number> = {};

  for (const row of rows) {
    const sid = getSessionKey(row);
    const tsMs = new Date(row.ts).getTime();
    const meta = (row.meta && typeof row.meta === 'object' ? row.meta : {}) as Record<string, unknown>;
    const evType = String(row.type || 'page_view');
    typeCounts[evType] = (typeCounts[evType] || 0) + 1;

    if (tsMs >= fiveMinCutoff) fiveMinSessions.add(sid);
    if (tsMs >= thirtyMinCutoff) thirtyMinSessions.add(sid);
    if (tsMs >= dayCutoff) daySessions.add(sid);
    if (row.path && evType !== 'session_ping') {
      pageCounts.set(row.path, (pageCounts.get(row.path) || 0) + 1);
    }
    if (row.product_id) {
      productCounts.set(row.product_id, (productCounts.get(row.product_id) || 0) + 1);
    }

    const existing = windowSessions.get(sid);
    if (!existing) {
      const device = String(meta.d || 'unknown');
      const city = typeof meta.city === 'string' && meta.city ? meta.city : null;
      const country = typeof meta.country === 'string' && meta.country ? meta.country : null;
      const referrerSource = normalizeReferrerSource(row.referrer);

      const devKey = device === 'mobile' || device === 'desktop' ? device : 'unknown';
      deviceCounts[devKey] += 1;
      if (country) countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
      if (city) cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
      if (referrerSource && referrerSource !== 'Internal') {
        sourceCounts.set(referrerSource, (sourceCounts.get(referrerSource) || 0) + 1);
      }

      windowSessions.set(sid, {
        sessionId: sid,
        lastSeen: row.ts,
        lastPath: row.path || '/',
        productId: row.product_id || null,
        device,
        city,
        country,
        referrerSource,
        eventCount: 1,
        events: [evType],
      });
    } else {
      existing.eventCount += 1;
      if (!existing.events.includes(evType)) existing.events.push(evType);
      if (!existing.productId && row.product_id) existing.productId = row.product_id;
    }
  }

  return {
    ok: true,
    windowMinutes: clampedMinutes,
    windowHours: Math.round((clampedMinutes / 60) * 10) / 10,
    activeVisitorsLast5m: fiveMinSessions.size,
    activeVisitorsLast30m: thirtyMinSessions.size,
    activeVisitorsLast24h: clampedMinutes >= 1440 ? daySessions.size : undefined,
    activeVisitorsInWindow: windowSessions.size,
    totalEventsInWindow: rows.length,
    eventsByType: typeCounts,
    devices: deviceCounts,
    topCountries: [...countryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([country, visitors]) => ({ country, visitors })),
    topCities: [...cityCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([city, visitors]) => ({ city, visitors })),
    topSources: [...sourceCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([source, visitors]) => ({ source, visitors })),
    topActivePages: [...pageCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([path, views]) => ({ path, views })),
    topActiveProducts: [...productCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([productId, hits]) => ({ productId, hits })),
    liveSessions: [...windowSessions.values()].slice(0, clampedMinutes >= 1440 ? 50 : 20),
    recentEvents: rows.slice(0, 15).map((r) => {
      const m = (r.meta && typeof r.meta === 'object' ? r.meta : {}) as Record<string, unknown>;
      return {
        ts: r.ts,
        type: r.type,
        path: r.path,
        productId: r.product_id,
        device: m.d || null,
        city: m.city || null,
        country: m.country || null,
      };
    }),
  };
}

export async function getVisitorFunnel(days = 7) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const clampedDays = Math.min(90, Math.max(1, Math.round(Number(days) || 7)));
  const cutoffIso = new Date(Date.now() - clampedDays * 86_400_000).toISOString();

  const evRes = await fetchAnalyticsWindow(supabase, cutoffIso, 10_000);
  const ordRes = await supabase
    .from('orders')
    .select('id,total_amount,status,payment_method,created_at,user_email,shipping_name')
    .gte('created_at', cutoffIso);

  if (evRes.error) {
    return { ok: false, error: `Funnel analytics query failed: ${evRes.error.message}` };
  }

  const events = evRes.data ?? [];
  const sessions = new Set<string>();
  const deviceCounts: Record<string, number> = { mobile: 0, desktop: 0, unknown: 0 };
  const referrerCounts = new Map<string, number>();
  const cityCounts = new Map<string, number>();
  const productViews = new Map<string, number>();
  const counts: Record<string, number> = {
    page_view: 0,
    view_item: 0,
    add_to_cart: 0,
    begin_checkout: 0,
    add_shipping_info: 0,
    purchase: 0,
  };

  const sessionSeenForDevice = new Set<string>();
  for (const row of events) {
    const sid = getSessionKey(row);
    sessions.add(sid);
    const t = String(row.type || '');
    const normalizedType = t === 'pageview' ? 'page_view' : t === 'view_product' ? 'view_item' : t;
    if (normalizedType in counts) counts[normalizedType] += 1;

    const meta = (row.meta && typeof row.meta === 'object' ? row.meta : {}) as Record<string, unknown>;
    if (!sessionSeenForDevice.has(sid)) {
      sessionSeenForDevice.add(sid);
      const dev = meta.d === 'mobile' || meta.d === 'desktop' ? meta.d : 'unknown';
      deviceCounts[dev] += 1;
      const refSrc = normalizeReferrerSource(row.referrer);
      if (refSrc !== 'Internal') {
        referrerCounts.set(refSrc, (referrerCounts.get(refSrc) || 0) + 1);
      }
      if (typeof meta.city === 'string' && meta.city) {
        cityCounts.set(meta.city, (cityCounts.get(meta.city) || 0) + 1);
      }
    }

    if (row.product_id && (normalizedType === 'view_item' || normalizedType === 'add_to_cart')) {
      productViews.set(row.product_id, (productViews.get(row.product_id) || 0) + 1);
    }
  }

  const realOrders = (ordRes.data ?? []).filter((o) => !isTestOrder(o) && o.status !== 'cancelled');
  const uniqueVisitors = sessions.size;
  const conversionRatePct = uniqueVisitors > 0 ? Math.round((realOrders.length / uniqueVisitors) * 10_000) / 100 : 0;

  return {
    ok: true,
    windowDays: clampedDays,
    uniqueVisitors,
    funnel: counts,
    groundTruthOrdersCount: realOrders.length,
    conversionRatePct,
    devices: deviceCounts,
    topSources: [...referrerCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([source, visitors]) => ({ source, visitors })),
    topCities: [...cityCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([city, visitors]) => ({ city, visitors })),
    topInterestProducts: [...productViews.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([productId, hits]) => ({ productId, hits })),
  };
}

export async function getBusinessSummary(days = 30) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const clampedDays = Math.min(365, Math.max(1, Math.round(Number(days) || 30)));
  const cutoffMs = Date.now() - clampedDays * 86_400_000;

  const [ordersRes, ticketsRes, leadsRes, claimsRes, returnsRes, pendingApprovalsRes, visitorRealtime, qikinkHealth] =
    await Promise.all([
      supabase.from('orders').select('id,total_amount,status,payment_method,items,created_at,user_email,shipping_name').order('created_at', { ascending: false }).limit(200),
      supabase.from('support_tickets').select('id,status,priority,category,created_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('custom_leads').select('lead_id,status,quantity,created_at').order('created_at', { ascending: false }).limit(50),
      supabase.from('return_claims').select('claim_id,status,credit_amount').limit(50),
      supabase.from('returns').select('claim_id,status,credit_amount').limit(50),
      supabase.from('agent_reports').select('id,ts,summary,body').eq('kind', 'approval_pending').order('ts', { ascending: false }).limit(20),
      getRealtimeVisitors(1440),
      verifyQikinkAuth(),
    ]);

  const allOrders = ordersRes.data ?? [];
  const windowOrders = allOrders.filter((o) => new Date(o.created_at).getTime() >= cutoffMs);
  const realWindowOrders = windowOrders.filter((o) => !isTestOrder(o) && o.status !== 'cancelled' && o.status !== 'refunded');

  let grossRevenue = 0;
  let estimatedLandedCost = 0;
  for (const o of realWindowOrders) {
    const amt = Number(o.total_amount || 0);
    grossRevenue += amt;
    estimatedLandedCost += estimateOrderFactoryCost(o.items).landedCost + Math.round(amt * 0.0236 * 100) / 100;
  }

  const allowedCatalog = (localCatalog as any[]).filter(
    (p) => p.active !== false && p.is_printed === true && Boolean(p.qikinkClientProductId) && !isDisallowed180GsmOrThin(p) && !isKidsProduct(p)
  );

  const openTickets = (ticketsRes.data ?? []).filter((t) => t.status === 'open' || t.status === 'in_progress');
  const openLeads = (leadsRes.data ?? []).filter((l) => l.status !== 'closed' && l.status !== 'converted');
  const openReturns = [...(claimsRes.data ?? []), ...(returnsRes.data ?? [])].filter(
    (r) => r.status !== 'credit_released' && r.status !== 'rejected' && r.status !== 'completed'
  );

  return {
    ok: true,
    windowDays: clampedDays,
    liveTraffic: visitorRealtime.ok
      ? {
          activeVisitorsLast5m: visitorRealtime.activeVisitorsLast5m,
          activeVisitorsLast30m: visitorRealtime.activeVisitorsLast30m,
          activeVisitorsLast24h: visitorRealtime.activeVisitorsLast24h ?? visitorRealtime.activeVisitorsInWindow,
          totalEventsLast24h: visitorRealtime.totalEventsInWindow,
          devices: visitorRealtime.devices,
          topCountries: visitorRealtime.topCountries,
          topCities: visitorRealtime.topCities,
          topSources: visitorRealtime.topSources,
          topActivePages: visitorRealtime.topActivePages,
          topActiveProducts: visitorRealtime.topActiveProducts,
        }
      : { error: visitorRealtime.error },
    commercials: {
      realOrdersInWindow: realWindowOrders.length,
      totalOrdersAllTimeFetched: allOrders.length,
      cancelledInWindow: windowOrders.filter((o) => o.status === 'cancelled').length,
      grossRevenueInr: Math.round(grossRevenue * 100) / 100,
      estimatedLandedAndPgCostInr: Math.round(estimatedLandedCost * 100) / 100,
      estimatedNetPreGstInr: Math.round((grossRevenue - estimatedLandedCost) * 100) / 100,
      aovInr: realWindowOrders.length > 0 ? Math.round(grossRevenue / realWindowOrders.length) : 0,
    },
    operationsQueue: {
      openSupportTickets: openTickets.length,
      openB2BLeads: openLeads.length,
      pendingReturnClaims: openReturns.length,
      pendingFounderApprovals: (pendingApprovalsRes.data ?? []).length,
      activeVerifiedCatalogDrops: allowedCatalog.length,
    },
    integrationsHealth: {
      supabase: true,
      qikink: qikinkHealth.ok,
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      resendEmail: Boolean(process.env.RESEND_API_KEY),
      hostingerMail: Boolean(process.env.HOSTINGER_MAIL_API_TOKEN),
      telegramAlerts: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      ga4MeasurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || null,
    },
  };
}

export async function lookupCustomerOps(query: string) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const clean = String(query || '').trim();
  if (clean.length < 3) return { ok: false, error: 'Provide at least 3 characters (email, 10-digit phone, or order ID)' };

  const cleanDigits = clean.replace(/\D/g, '').slice(-10);
  const { data: recentOrders } = await supabase
    .from('orders')
    .select('id,user_email,total_amount,status,payment_method,tracking_number,tracking_url,cj_order_id,items,shipping_name,shipping_address,created_at')
    .order('created_at', { ascending: false })
    .limit(200);

  const qLower = clean.toLowerCase();
  const matchedOrders = (recentOrders ?? []).filter((o: any) => {
    const phone = String(o.shipping_address?.phone || '').replace(/\D/g, '');
    return (
      String(o.id || '').toLowerCase().includes(qLower) ||
      String(o.user_email || '').toLowerCase().includes(qLower) ||
      String(o.shipping_name || '').toLowerCase().includes(qLower) ||
      (cleanDigits.length >= 8 && phone.includes(cleanDigits))
    );
  });

  const [ticketsRes, claimsRes, returnsRes] = await Promise.all([
    supabase.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('return_claims').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('returns').select('*').order('created_at', { ascending: false }).limit(100),
  ]);

  const matchedTickets = (ticketsRes.data ?? []).filter(
    (t: any) =>
      String(t.id || '').toLowerCase().includes(qLower) ||
      String(t.email || '').toLowerCase().includes(qLower) ||
      String(t.order_id || '').toLowerCase().includes(qLower) ||
      (cleanDigits.length >= 8 && String(t.phone || '').includes(cleanDigits))
  );

  const matchedReturns = [...(claimsRes.data ?? []), ...(returnsRes.data ?? [])].filter(
    (r: any) =>
      String(r.claim_id || '').toLowerCase().includes(qLower) ||
      String(r.order_id || '').toLowerCase().includes(qLower) ||
      String(r.contact || '').toLowerCase().includes(qLower)
  );

  const confirmedCount = matchedOrders.filter((o: any) => !isTestOrder(o) && o.status !== 'cancelled').length;

  return {
    ok: true,
    query: clean,
    isReturningCustomer: confirmedCount > 0,
    confirmedOrderCount: confirmedCount,
    orders: matchedOrders.slice(0, 20),
    supportTickets: matchedTickets.slice(0, 20),
    returnClaims: matchedReturns.slice(0, 20),
  };
}

export async function listOrdersOps(opts: { limit?: number; status?: string; syncQikink?: boolean } = {}) {
  const qs = new URLSearchParams();
  qs.set('limit', String(Math.min(100, Math.max(1, Number(opts.limit) || 25))));
  if (opts.status) qs.set('status', opts.status);
  if (opts.syncQikink) qs.set('sync', '1');
  const res = await adminOrdersGet(makeInternalAdminRequest(`/api/admin/orders?${qs.toString()}`, 'GET'));
  const data = await res.json();
  return { ok: res.ok, ...data };
}

export async function listSupportOps() {
  const res = await adminSupportGet(makeInternalAdminRequest('/api/admin/support', 'GET'));
  const data = await res.json();
  return { ok: res.ok, ...data };
}

export async function listInboxEmailsOps(opts: { folder?: string; limit?: number; unseenOnly?: boolean } = {}) {
  return await listHostingerInboxEmails(opts);
}

export async function readInboxEmailOps(opts: { uid: number; folder?: string }) {
  return await readHostingerEmail(opts);
}

export async function listReturnsOps() {
  const res = await adminReturnsGet(makeInternalAdminRequest('/api/admin/returns/approve', 'GET'));
  const data = await res.json();
  return { ok: res.ok, ...data };
}

export async function listProductsOps(opts: { search?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (opts.search) qs.set('search', opts.search);
  qs.set('status', opts.status || 'active');
  const res = await adminProductsGet(makeInternalAdminRequest(`/api/admin/products?${qs.toString()}`, 'GET'));
  const data = await res.json();
  return { ok: res.ok, ...data };
}

export async function triageSupportTicketInternal(params: {
  id: string;
  type?: 'ticket' | 'lead';
  status: 'open' | 'in_progress' | 'contacted';
  notes?: string;
}) {
  const allowedStatuses = new Set(['open', 'in_progress', 'contacted']);
  if (!allowedStatuses.has(params.status)) {
    return {
      ok: false,
      error: 'Resolving or deleting tickets requires approval or send_support_reply; internal triage accepts open, in_progress, or contacted.',
    };
  }
  const res = await adminSupportPatch(
    makeInternalAdminRequest('/api/admin/support', 'PATCH', {
      type: params.type || 'ticket',
      id: params.id,
      status: params.status,
      notes: params.notes,
    })
  );
  return await res.json();
}

function validateProductSafetyInvariant(productId: string, updates: Record<string, unknown>): string | null {
  const prod = (localCatalog as any[]).find(
    (p) => p.id === productId || p.slug === productId || p.qikinkClientProductId === productId
  );
  if (updates.active !== undefined && typeof updates.active !== 'boolean') {
    return 'Invalid active value: must be a boolean true or false.';
  }
  if (updates.active === true) {
    const printed = Boolean(prod && (prod.is_printed ?? prod.isPrinted) === true);
    if (!prod || !printed || !prod.qikinkClientProductId || isDisallowed180GsmOrThin(prod) || isKidsProduct(prod)) {
      return 'Blocked by AGENTS.md brand invariant: only verified custom-printed Qikink drops (non-180 GSM, non-blank) may be active.';
    }
  }
  if (updates.price !== undefined) {
    const pNum = Number(updates.price);
    if (!Number.isFinite(pNum) || pNum < 299 || pNum > 25000) {
      return 'Invalid selling price: must be between ₹299 and ₹25,000.';
    }
  }
  return null;
}

async function buildActionPreview(action: ImportantActionName, args: Record<string, unknown>): Promise<{ preview?: string; error?: string }> {
  const supabase = getServiceSupabase();

  if (action === 'fulfill_qikink_order') {
    const orderId = String(args.orderId || '').trim();
    if (!orderId) return { error: 'orderId is required' };
    if (supabase) {
      const { data: ord } = await supabase
        .from('orders')
        .select('id,shipping_name,total_amount,payment_method,status,items,cj_order_id')
        .eq('id', orderId)
        .maybeSingle();
      if (!ord) return { error: `Order ${orderId} not found` };
      const est = estimateOrderFactoryCost(ord.items);
      return {
        preview: `Submit Qikink factory order for #${ord.id.slice(0, 8)} (${ord.shipping_name || 'Guest'}, ${ord.payment_method}, Customer Total ₹${ord.total_amount}, Est. Qikink Landed ₹${est.landedCost}${ord.cj_order_id ? `, Existing Qikink #${ord.cj_order_id}` : ''}${args.force ? ', FORCE=true [BYPASSES PAYMENT GATE]' : ''})`,
      };
    }
    return { preview: `Submit Qikink factory order for ${orderId}${args.force ? ' [FORCE=true]' : ''}` };
  }

  if (action === 'update_order_status') {
    const orderId = String(args.orderId || '').trim();
    if (!orderId) return { error: 'orderId is required' };
    const nextStatus = args.status ? String(args.status).trim() : '(tracking/cod flag update)';
    const extras: string[] = [];
    if (args.trackingNumber) extras.push(`tracking=${String(args.trackingNumber)}`);
    if (args.trackingUrl) extras.push(`trackingUrl=${String(args.trackingUrl)}`);
    if (args.codConfirmed !== undefined) extras.push(`codConfirmed=${String(args.codConfirmed)}`);
    return {
      preview: `Update Order #${orderId.slice(0, 8)} → status: ${nextStatus}${extras.length ? ` [${extras.join(', ')}]` : ''}${args.status === 'delivered' ? ' (will email official receipt/invoice & loyalty voucher!)' : ''}`,
    };
  }

  if (action === 'send_support_reply') {
    const message = String(args.message || '').trim();
    const ticketId = String(args.ticketId || '').trim();
    let toEmail = String(args.toEmail || '').trim();
    if (!message || message.length < 3) return { error: 'message is required' };
    if (!toEmail && ticketId && supabase) {
      const { data: tkt } = await supabase.from('support_tickets').select('email,name,subject').eq('id', ticketId).maybeSingle();
      if (tkt?.email) toEmail = tkt.email;
    }
    if (!toEmail || !toEmail.includes('@') || toEmail === 'callback@rareember.shop') {
      return { error: 'Valid customer email is required for support email replies' };
    }
    return {
      preview: `Send customer email to ${toEmail}${ticketId ? ` (Ticket ${ticketId})` : ''}${args.subject ? ` | Subject: "${String(args.subject)}"` : ''}${args.markResolved !== undefined ? ` | markResolved=${String(args.markResolved)}` : ''}: "${message.slice(0, 140)}${message.length > 140 ? '…' : ''}"`,
    };
  }

  if (action === 'reply_inbox_email') {
    const message = String(args.message || '').trim();
    if (!message || message.length < 3) return { error: 'message is required' };
    let toEmail = String(args.toEmail || '').trim();
    let subject = String(args.subject || '').trim();
    const uid = args.inReplyToUid != null ? Number(args.inReplyToUid) : undefined;
    const folder = String(args.folder || 'INBOX');
    if (uid && (!toEmail || !subject)) {
      const email = await readHostingerEmail({ uid, folder });
      if (email.ok) {
        if (!toEmail) toEmail = String(email.replyTo || email.fromAddress || '').trim();
        if (!subject) subject = /^re:/i.test(String(email.subject)) ? String(email.subject) : `Re: ${email.subject}`;
      }
    }
    if (!toEmail || !toEmail.includes('@')) {
      return { error: 'Valid recipient toEmail (or valid inReplyToUid) is required' };
    }
    args.toEmail = toEmail;
    args.subject = subject || 'Re: Rare Ember Support';
    return {
      preview: `Send email via Hostinger (support@rareember.shop) to ${toEmail}${uid ? ` [Thread UID #${uid}]` : ''} — Subject: "${args.subject}"`,
    };
  }

  if (action === 'release_return_action') {
    const claimId = String(args.claimId || '').trim();
    const orderId = String(args.orderId || '').trim();
    const subAction = String(args.action || 'release_credit').trim();
    if (!claimId && !orderId) return { error: 'claimId or orderId is required' };
    if (!['release_credit', 'approve_exchange', 'reject'].includes(subAction)) {
      return { error: 'action must be release_credit, approve_exchange, or reject' };
    }
    return {
      preview: `Return claim action '${subAction}' for ${claimId || `order ${orderId.slice(0, 8)}`}`,
    };
  }

  if (action === 'update_product') {
    const productId = String(args.productId || '').trim();
    if (!productId) return { error: 'productId is required' };
    const safetyErr = validateProductSafetyInvariant(productId, args);
    if (safetyErr) return { error: safetyErr };
    return {
      preview: `Modify catalog drop '${productId}' (${JSON.stringify(args)})`,
    };
  }

  if (action === 'run_daily_retention') {
    return { preview: 'Trigger daily loyalty voucher reminder emails to eligible delivered customers (/api/agent/daily)' };
  }

  if (action === 'delete_record') {
    const kind = String(args.kind || '').trim();
    const id = String(args.id || '').trim();
    if (!['order', 'ticket', 'lead', 'product'].includes(kind) || !id) {
      return { error: 'kind (order|ticket|lead|product) and id are required' };
    }
    return { preview: `Delete/archive ${kind} '${id}'` };
  }

  return { error: `Unknown important action: ${action}` };
}

/**
 * Stages any sensitive/important business mutation for mandatory founder approval.
 * Persisted in public.agent_reports (`kind = 'approval_pending'`) with 30-min TTL.
 */
export async function stageImportantAction(
  action: ImportantActionName,
  args: Record<string, unknown>,
  requestedBy = 'hermes-phone'
) {
  if (!IMPORTANT_ACTIONS.has(action)) {
    return { ok: false, error: `Action '${action}' is not a registered important action` };
  }

  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const { preview, error: previewErr } = await buildActionPreview(action, args);
  if (previewErr || !preview) {
    return { ok: false, error: previewErr || 'Invalid action payload' };
  }

  const approvalId = `APR-${randomBytes(6).toString('hex').toUpperCase()}`;
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();

  const body: ApprovalRecordBody = {
    approvalId,
    status: 'pending',
    action,
    args,
    preview,
    requestedBy,
    createdAt,
    expiresAt,
  };

  const { error } = await supabase.from('agent_reports').insert({
    kind: 'approval_pending',
    summary: `${approvalId} | ${action} | ${preview}`.slice(0, 500),
    body,
  });

  if (error) {
    console.error('[ControlPlane] Failed to stage approval request:', error.message);
    return { ok: false, error: 'Failed to stage approval request.' };
  }

  const draftLine =
    (action === 'send_support_reply' || action === 'reply_inbox_email') && typeof args.message === 'string'
      ? `\n\n✉️ <b>Draft Reply:</b>\n<blockquote>${escapeHtml(args.message.slice(0, 600))}</blockquote>`
      : '';

  const inlineKeyboard =
    process.env.TELEGRAM_WEBHOOK_ENABLED === 'true'
      ? [
          [
            { text: `✅ Approve ${approvalId}`, callback_data: `apr:approve:${approvalId}` },
            { text: `❌ Reject`, callback_data: `apr:reject:${approvalId}` },
          ],
        ]
      : undefined;

  await sendFounderTelegramAlert(
    [
      `🛡️ <b>APPROVAL NEEDED (${escapeHtml(approvalId)})</b>`,
      `<b>Action:</b> <code>${escapeHtml(action)}</code>`,
      `<b>Summary:</b> ${escapeHtml(preview)}`,
      `<b>Source:</b> ${escapeHtml(requestedBy)}`,
      draftLine,
      ``,
      `<i>Reply "approve ${escapeHtml(approvalId)}" in Hermes on your phone${process.env.TELEGRAM_WEBHOOK_ENABLED === 'true' ? ' or tap below' : ''} to execute (30m expiry).</i>`,
    ]
      .filter(Boolean)
      .join('\n'),
    true,
    inlineKeyboard
  ).catch(() => false);

  return {
    ok: true,
    status: 'APPROVAL_REQUIRED',
    approvalId,
    action,
    preview,
    expiresAt,
    message: `Founder confirmation required before executing ${action}. Show the preview to Ajay and only call approve_and_execute after he explicitly approves.`,
  };
}

export async function listPendingApprovals() {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const { data, error } = await supabase
    .from('agent_reports')
    .select('id,ts,kind,summary,body')
    .in('kind', ['approval_pending', 'approval_done', 'approval_failed', 'approval_rejected'])
    .order('ts', { ascending: false })
    .limit(25);

  if (error) {
    console.error('[ControlPlane] listPendingApprovals query error:', error.message);
    return { ok: false, error: 'Failed to load approvals.' };
  }

  const now = Date.now();
  const items = (data ?? []).map((row: any) => {
    const b = (row.body || {}) as Partial<ApprovalRecordBody>;
    const expired = row.kind === 'approval_pending' && b.expiresAt ? now > new Date(b.expiresAt).getTime() : false;
    return {
      approvalId: b.approvalId || String(row.summary || '').split('|')[0].trim(),
      kind: row.kind,
      expired,
      action: b.action,
      preview: b.preview,
      args: b.args,
      createdAt: b.createdAt || row.ts,
      expiresAt: b.expiresAt,
      executedAt: b.executedAt,
    };
  });

  return {
    ok: true,
    pending: items.filter((i) => i.kind === 'approval_pending' && !i.expired),
    history: items.filter((i) => i.kind !== 'approval_pending' || i.expired).slice(0, 15),
  };
}

async function dispatchApprovedAction(action: ImportantActionName, args: Record<string, unknown>) {
  if (action === 'fulfill_qikink_order') {
    const res = await adminOrdersPost(
      makeInternalAdminRequest('/api/admin/orders', 'POST', {
        orderId: args.orderId,
        force: Boolean(args.force),
      })
    );
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'update_order_status') {
    const res = await adminOrdersPatch(
      makeInternalAdminRequest('/api/admin/orders', 'PATCH', {
        orderId: args.orderId,
        status: args.status,
        tracking_number: args.trackingNumber,
        tracking_url: args.trackingUrl,
        cod_confirmed: args.codConfirmed,
      })
    );
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'send_support_reply') {
    const res = await adminSupportPost(
      makeInternalAdminRequest('/api/admin/support', 'POST', {
        ticketId: args.ticketId,
        toEmail: args.toEmail,
        customerName: args.customerName,
        subject: args.subject,
        message: args.message,
        markResolved: args.markResolved !== false,
      })
    );
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'reply_inbox_email') {
    return await sendHostingerReply({
      toEmail: String(args.toEmail || ''),
      subject: String(args.subject || 'Re: Rare Ember Support'),
      message: String(args.message || ''),
      inReplyToUid: args.inReplyToUid != null ? Number(args.inReplyToUid) : undefined,
      folder: args.folder ? String(args.folder) : 'INBOX',
    });
  }

  if (action === 'release_return_action') {
    const res = await adminReturnsPost(
      makeInternalAdminRequest('/api/admin/returns/approve', 'POST', {
        claimId: args.claimId,
        orderId: args.orderId,
        action: args.action || 'release_credit',
      })
    );
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'update_product') {
    const productId = String(args.productId || '').trim();
    const safetyErr = validateProductSafetyInvariant(productId, args);
    if (safetyErr) return { ok: false, error: safetyErr };

    if (args.active !== undefined && args.price === undefined && args.title === undefined && args.compareAtPrice === undefined) {
      const res = await adminProductsPatch(
        makeInternalAdminRequest('/api/admin/products', 'PATCH', {
          action: 'toggle_active',
          productId,
          active: Boolean(args.active),
        })
      );
      return { httpStatus: res.status, ...(await res.json()) };
    }

    const res = await adminProductsPatch(
      makeInternalAdminRequest('/api/admin/products', 'PATCH', {
        action: 'update_details',
        productId,
        updates: {
          title: args.title,
          price: args.price,
          compareAtPrice: args.compareAtPrice,
          category: args.category,
          tag: args.tag,
          active: args.active,
        },
      })
    );
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'run_daily_retention') {
    const res = await dailyAgentPost(makeInternalAdminRequest('/api/agent/daily', 'POST'));
    return { httpStatus: res.status, ...(await res.json()) };
  }

  if (action === 'delete_record') {
    const kind = String(args.kind || '');
    const id = String(args.id || '');
    if (kind === 'order') {
      const res = await adminOrdersDelete(makeInternalAdminRequest(`/api/admin/orders?orderId=${encodeURIComponent(id)}`, 'DELETE'));
      return { httpStatus: res.status, ...(await res.json()) };
    }
    if (kind === 'ticket' || kind === 'lead') {
      const res = await adminSupportDelete(
        makeInternalAdminRequest(`/api/admin/support?id=${encodeURIComponent(id)}&type=${encodeURIComponent(kind)}`, 'DELETE')
      );
      return { httpStatus: res.status, ...(await res.json()) };
    }
    if (kind === 'product') {
      const res = await adminProductsDelete(
        makeInternalAdminRequest(`/api/admin/products?id=${encodeURIComponent(id)}`, 'DELETE')
      );
      return { httpStatus: res.status, ...(await res.json()) };
    }
  }

  return { ok: false, error: `Unsupported action: ${action}` };
}

export async function executeApprovedAction(params: {
  approvalId: string;
  founderApproved: boolean;
  actor?: string;
  approvalToken?: string;
}) {
  if (params.founderApproved !== true) {
    return { ok: false, error: 'Explicit founderApproved: true confirmation is required before executing.' };
  }

  // Mandatory out-of-band token gate for ALL non-Telegram executions (fails closed if unset!).
  const actor = String(params.actor || 'hermes-rest').trim();
  const isTelegramOrigin = actor === 'telegram-tap' || actor === 'telegram-cmd';
  if (!isTelegramOrigin) {
    const requiredMcpToken = (process.env.MCP_FOUNDER_APPROVAL_TOKEN || '').trim();
    if (!requiredMcpToken) {
      return {
        ok: false,
        error: 'Out-of-band founder approval token (MCP_FOUNDER_APPROVAL_TOKEN) is required for non-Telegram execution.',
      };
    }
    const provided = Buffer.from(String(params.approvalToken || '').trim(), 'utf8');
    const expected = Buffer.from(requiredMcpToken, 'utf8');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return { ok: false, error: 'Invalid or missing out-of-band approvalToken.' };
    }
  }

  const approvalId = String(params.approvalId || '').trim().toUpperCase();
  if (!/^APR-[A-Z0-9]{4,16}$/.test(approvalId)) {
    return { ok: false, error: 'Invalid approvalId format (expected APR-XXXXXX)' };
  }

  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const { data: rows, error } = await supabase
    .from('agent_reports')
    .select('id,kind,summary,body')
    .eq('kind', 'approval_pending')
    .ilike('summary', `${approvalId} |%`)
    .limit(1);

  if (error || !rows || rows.length === 0) {
    return { ok: false, error: `No pending approval found for ${approvalId}` };
  }

  const row = rows[0];
  const body = (row.body || {}) as ApprovalRecordBody;
  if (body.expiresAt && Date.now() > new Date(body.expiresAt).getTime()) {
    await supabase
      .from('agent_reports')
      .update({ kind: 'approval_rejected', body: { ...body, status: 'rejected', rejectReason: 'Expired (30m TTL)' } })
      .eq('id', row.id);
    return { ok: false, error: `Approval ${approvalId} expired. Please stage a fresh request.` };
  }

  // Atomic single-use lock
  const { data: claimed, error: claimErr } = await supabase
    .from('agent_reports')
    .update({ kind: 'approval_executing', body: { ...body, status: 'executing' } })
    .eq('id', row.id)
    .eq('kind', 'approval_pending')
    .select('id');

  if (claimErr || !claimed || claimed.length === 0) {
    return { ok: false, error: `Approval ${approvalId} was already claimed or executed.` };
  }

  const result = await dispatchApprovedAction(body.action, body.args || {});
  const executedAt = new Date().toISOString();
  const finalOk = Boolean((result as any).ok);

  await supabase
    .from('agent_reports')
    .update({
      kind: finalOk ? 'approval_done' : 'approval_failed',
      body: {
        ...body,
        status: finalOk ? 'executed' : 'failed',
        executedAt,
        actor,
        result,
      },
    })
    .eq('id', row.id);

  await sendFounderTelegramAlert(
    [
      `${finalOk ? '✅' : '❌'} <b>APPROVAL ${finalOk ? 'EXECUTED' : 'FAILED'} (${escapeHtml(approvalId)})</b>`,
      `<b>Action:</b> <code>${escapeHtml(body.action)}</code>`,
      `<b>Actor:</b> ${escapeHtml(actor)}`,
    ].join('\n')
  ).catch(() => false);

  return {
    ok: finalOk,
    approvalId,
    action: body.action,
    executedAt,
    result,
  };
}

export async function rejectPendingAction(params: { approvalId: string; reason?: string }) {
  const approvalId = String(params.approvalId || '').trim().toUpperCase();
  if (!/^APR-[A-Z0-9]{4,16}$/.test(approvalId)) {
    return { ok: false, error: 'Invalid approvalId format' };
  }

  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false, error: 'Database service unavailable' };

  const { data: rows } = await supabase
    .from('agent_reports')
    .select('id,body')
    .eq('kind', 'approval_pending')
    .ilike('summary', `${approvalId} |%`)
    .limit(1);

  if (!rows || rows.length === 0) {
    return { ok: false, error: `No pending approval found for ${approvalId}` };
  }

  const row = rows[0];
  const body = (row.body || {}) as ApprovalRecordBody;
  await supabase
    .from('agent_reports')
    .update({
      kind: 'approval_rejected',
      body: {
        ...body,
        status: 'rejected',
        rejectReason: params.reason || 'Rejected by founder',
        executedAt: new Date().toISOString(),
      },
    })
    .eq('id', row.id);

  return { ok: true, approvalId, status: 'rejected' };
}
