import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { fulfillQikinkOrder, syncQikinkOrderStatus, syncActiveQikinkOrders, verifyQikinkAuth, estimateOrderFactoryCost, isTestOrder, isPlaceholderTracking, sanitizeTrackingUrl } from '@/lib/fulfillment/qikink';
import { sendOrderConfirmationEmail, sendOrderDeliveredInvoiceEmail } from '@/lib/notifications/email';
import { issueOrderLoyaltyVoucher } from '@/lib/loyalty';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';

export const runtime = 'nodejs';

/**
 * Admin ops API (gated by ADMIN_SECRET / CRON_SECRET).
 * GET  /api/admin/orders?limit=20&status=paid — recent orders with fulfillment state.
 * POST /api/admin/orders { orderId } — retry fulfillment for one order.
 */

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function guard(req: NextRequest): NextResponse | null {
  if (!process.env.ADMIN_SECRET && !process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: 'Admin not configured. Set ADMIN_SECRET (see .env.example).' },
      { status: 503 }
    );
  }
  const rl = checkRateLimit(`admin:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const supabase = getAdminSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const params = new URL(req.url).searchParams;
  const limit = Math.min(100, Math.max(1, parseInt(params.get('limit') ?? '50', 10) || 50));
  const status = params.get('status')?.trim();
  const shouldSync = params.get('sync') === '1' || params.get('sync') === 'true';
  const includeHealth = params.get('health') === '1' || params.get('health') === 'true';

  const fetchOrdersList = async () => {
    let query = supabase
      .from('orders')
      .select(
        'id,user_email,total_amount,subtotal,shipping,status,cj_order_id,meesho_order_id,meesho_url,tracking_number,tracking_url,items,payment_method,shipping_name,shipping_address,fulfillment_error,created_at'
      )
      .order('created_at', { ascending: false })
      .limit(limit);
    if (status) query = query.eq('status', status);

    const queryResult = await query;
    let rows = queryResult.data;
    if (queryResult.error) {
      console.warn('[Admin API] Comprehensive column select warning, falling back to base columns:', queryResult.error.message);
      let fallbackQuery = supabase
        .from('orders')
        .select('id,user_email,total_amount,status,cj_order_id,tracking_number,tracking_url,items,payment_method,shipping_name,shipping_address,fulfillment_error,created_at')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (status) fallbackQuery = fallbackQuery.eq('status', status);
      const fallbackRes = await fallbackQuery;
      if (fallbackRes.error) return { data: null, error: fallbackRes.error };
      rows = fallbackRes.data as any;
    }
    return { data: rows ?? [], error: null };
  };

  let fetched = await fetchOrdersList();
  if (fetched.error) {
    return NextResponse.json({ error: 'Order query failed' }, { status: 500 });
  }

  let syncSummary: { checked: number; updated: number } | undefined;
  if (shouldSync && Array.isArray(fetched.data)) {
    syncSummary = await syncActiveQikinkOrders(supabase, fetched.data as any[], 15);
    if (syncSummary.updated > 0) {
      fetched = await fetchOrdersList();
    }
  }

  const orders = ((fetched.data ?? []) as any[]).map((o) => {
    const addr = (o.shipping_address as Record<string, any>) || {};
    const syncMeta = (addr.qikink_sync as Record<string, any>) || null;
    const rawTn = o.tracking_number ? String(o.tracking_number) : null;
    const cjId = o.cj_order_id ? String(o.cj_order_id) : null;
    const cleanTn = isPlaceholderTracking(rawTn, cjId) ? null : rawTn;
    const cleanUrl = sanitizeTrackingUrl(o.tracking_url ? String(o.tracking_url) : null, rawTn, cjId);
    const isPartialCod = String(o.payment_method || '').toLowerCase() === 'partial_cod' || Number(addr.advance_paid || 0) === 100;
    const isFullCod = String(o.payment_method || '').toLowerCase() === 'cod';
    const advancePaid = isPartialCod
      ? Number(addr.advance_paid ?? 100)
      : isFullCod
      ? (o.status === 'delivered' ? Number(o.total_amount || 0) : 0)
      : ['paid', 'processing', 'shipped', 'delivered'].includes(String(o.status || '').toLowerCase())
      ? Number(o.total_amount || 0)
      : 0;
    const codBalance = isPartialCod
      ? Number(addr.cod_balance ?? Math.max(0, Number(o.total_amount || 0) - 100))
      : isFullCod
      ? Number(o.total_amount || 0)
      : 0;
    const costBreakdown = estimateOrderFactoryCost(o.items);
    const estimatedPgFee = Math.round(Number(advancePaid || 0) * 0.0236 * 100) / 100;

    return {
      ...o,
      tracking_number: cleanTn,
      tracking_url: cleanUrl,
      advance_paid: advancePaid,
      cod_balance: o.status === 'delivered' ? 0 : codBalance,
      courier: syncMeta?.courier || null,
      qikink_status: syncMeta?.qikink_status || null,
      qikink_synced_at: syncMeta?.synced_at || null,
      estimated_base_cost: costBreakdown.baseCost,
      estimated_shipping_cost: costBreakdown.shippingCost,
      estimated_pg_fee: estimatedPgFee,
      estimated_landed_cost: Math.round((costBreakdown.landedCost + estimatedPgFee) * 100) / 100,
      is_test_order: isTestOrder(o),
    };
  });

  let health: Record<string, any> | undefined;
  if (includeHealth) {
    const qikinkAuth = await verifyQikinkAuth();
    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const resendFrom = (process.env.RESEND_FROM_EMAIL || '').trim() || 'Rare Ember <support@rareember.shop>';
    const tgToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const tgChat = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const tgEnabled = process.env.TELEGRAM_ALERTS_ENABLED !== 'false';
    health = {
      checkedAt: new Date().toISOString(),
      supabase: { ok: true },
      qikink: {
        ok: qikinkAuth.ok,
        apiUrl: qikinkAuth.apiUrl,
        clientId: process.env.QIKINK_CLIENT_ID || '658581',
        reason: qikinkAuth.reason || null,
      },
      razorpay: {
        ok: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
      },
      resend: {
        ok: Boolean(resendKey && resendFrom.includes('rareember.shop')),
        fromEmail: resendFrom,
        domainVerified: resendFrom.includes('rareember.shop'),
      },
      telegram: {
        ok: Boolean(tgEnabled && tgToken && tgChat),
        enabled: tgEnabled,
      },
    };
  }

  return NextResponse.json({ orders, syncSummary, health });
}

export async function PATCH(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const supabase = getAdminSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  try {
    const body = (await req.json()) as { orderId?: string; status?: string; tracking_number?: string; meesho_order_id?: string; meesho_url?: string };
    const { orderId, status, tracking_number } = body;
    if (!orderId) return NextResponse.json({ error: 'orderId required' }, { status: 400 });

    // NOTE: `cod_confirmed` is a BOOLEAN column on `orders`, not a status
    // value. It is set separately below.
    const ALLOWED_STATUSES = new Set([
      'pending', 'pending_cod', 'partial_paid_cod_pending', 'paid', 'processing',
      'shipped', 'delivered', 'cancelled', 'refunded', 'returned', 'return_requested',
    ]);

    // Read the current status so the transition can be logged
    const { data: currentRow, error: currentErr } = await supabase
      .from('orders')
      .select('status')
      .eq('id', orderId)
      .maybeSingle();
    if (currentErr) {
      return NextResponse.json({ error: 'Order lookup failed' }, { status: 500 });
    }
    if (!currentRow) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    const currentStatus = String(currentRow.status || '').trim().toLowerCase();

    const updates: Record<string, unknown> = {};
    if (status) {
      const cleanStatus = status.trim().toLowerCase();
      if (!ALLOWED_STATUSES.has(cleanStatus)) {
        return NextResponse.json({ error: `Invalid status. Allowed: ${[...ALLOWED_STATUSES].join(', ')}` }, { status: 400 });
      }
      updates.status = cleanStatus;
    }

    if ((body as any).cod_confirmed !== undefined) {
      updates.cod_confirmed = Boolean((body as any).cod_confirmed);
    }

    if (tracking_number !== undefined) {
      const cleanTn = String(tracking_number).trim().slice(0, 64);
      updates.tracking_number = cleanTn || null;
      if ((body as any).tracking_url) {
        const rawUrl = String((body as any).tracking_url).trim();
        if (rawUrl.startsWith('https://') && rawUrl.length <= 500) {
          updates.tracking_url = rawUrl;
        }
      } else if (cleanTn) {
        const encTn = encodeURIComponent(cleanTn);
        if (/^SF/i.test(cleanTn)) {
          updates.tracking_url = `https://tracker.shadowfax.in/#/track/${encTn}`;
        } else if (/^1\d{10,13}$/.test(cleanTn) || /^\d{12,14}$/.test(cleanTn)) {
          updates.tracking_url = `https://www.delhivery.com/track/package/${encTn}`;
        } else if (/^XB/i.test(cleanTn)) {
          updates.tracking_url = `https://www.xpressbees.com/shipment/tracking?awbNo=${encTn}`;
        } else {
          updates.tracking_url = `https://courierupdates.com/?awb=${encTn}`;
        }
      }
    }

    if (body.meesho_order_id !== undefined) {
      updates.meesho_order_id = String(body.meesho_order_id).trim().slice(0, 64) || null;
    }
    if (body.meesho_url !== undefined) {
      const u = String(body.meesho_url).trim().slice(0, 500);
      if (u === "" || u.startsWith("https://")) updates.meesho_url = u || null;
    }

    const { error } = await supabase
      .from('orders')
      .update(updates)
      .eq('id', orderId);
    if (error) return NextResponse.json({ error: 'Order update failed' }, { status: 500 });

    // When status changes to delivered, automatically dispatch the Official Tax Invoice email
    if (updates.status === 'delivered') {
      try {
        const { data: fullOrder } = await supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();

        if (fullOrder) {
          const addr = (fullOrder.shipping_address as any) || {};
          let voucherData: any = undefined;
          try {
            voucherData = await issueOrderLoyaltyVoucher({
              id: String(fullOrder.id),
              email: String(fullOrder.user_email || ''),
              name: fullOrder.shipping_name,
              total: Number(fullOrder.total_amount || 0),
              purchasedItemTitle: Array.isArray(fullOrder.items) && fullOrder.items[0]?.title ? fullOrder.items[0].title : undefined,
            }, supabase);
          } catch (vErr) {
            console.warn('[Admin Orders] Loyalty voucher issuance error:', vErr);
          }

          const isPartialCodOrder = String(fullOrder.payment_method || '').toLowerCase() === 'partial_cod' || Number(addr.advance_paid || 0) === 100;
          const computedAdvance = addr.advance_paid != null ? Number(addr.advance_paid) : (isPartialCodOrder ? 100 : 0);
          const computedBalance = addr.cod_balance != null
            ? Number(addr.cod_balance)
            : (isPartialCodOrder ? Math.max(0, Number(fullOrder.total_amount || 0) - 100) : 0);

          await sendOrderDeliveredInvoiceEmail({
            voucher: voucherData || undefined,
            orderId: String(fullOrder.id),
            email: String(fullOrder.user_email || ''),
            name: fullOrder.shipping_name,
            phone: addr.phone || '',
            total: Number(fullOrder.total_amount || 0),
            subtotal: Number(fullOrder.subtotal || fullOrder.total_amount || 0),
            paymentMethod: String(fullOrder.payment_method || 'cod'),
            advancePaid: Number((fullOrder as any).advance_paid ?? computedAdvance),
            codBalance: Number((fullOrder as any).cod_balance ?? computedBalance),
            trackingNumber: fullOrder.tracking_number,
            deliveryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
            items: Array.isArray(fullOrder.items) ? fullOrder.items : [],
            address: {
              line1: addr.line1 || addr.street || '',
              flat: addr.flat || addr.flatHouse || '',
              street: addr.street || addr.areaStreet || '',
              landmark: addr.landmark || '',
              city: addr.city || '',
              state: addr.state || '',
              zip: addr.zip || '',
            },
          }).catch((err) => console.error('[Delivery Invoice Email] Dispatch failed:', err));
        }
      } catch (emailErr) {
        console.error('[Admin Orders] Failed to query full order for delivery invoice:', emailErr);
      }
    }

    return NextResponse.json({ ok: true, orderId, updates });
  } catch (err: unknown) {
    return NextResponse.json({ error: 'Update failed' }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const supabase = getAdminSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  let orderId: unknown;
  let force = false;
  let action: string | undefined;
  try {
    const body = (await req.json()) as { orderId?: unknown; force?: boolean; action?: string };
    orderId = body.orderId;
    force = Boolean(body.force);
    action = body.action;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (action !== 'sync_qikink' && (typeof orderId !== 'string' || orderId.length === 0)) {
    return NextResponse.json({ error: 'orderId required' }, { status: 400 });
  }

  // Action: Sync live status, AWB & courier directly from Qikink API
  if (action === 'sync_qikink') {
    if (typeof orderId === 'string' && orderId.length > 0 && orderId !== 'all') {
      const { data: ord } = await supabase
        .from('orders')
        .select('id,cj_order_id,status,tracking_number,tracking_url,shipping_address')
        .eq('id', orderId)
        .maybeSingle();
      if (!ord) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      const syncRes = await syncQikinkOrderStatus(supabase, ord as any);
      return NextResponse.json({ ok: syncRes.synced, ...syncRes });
    }

    const { data: activeList } = await supabase
      .from('orders')
      .select('id,cj_order_id,status,tracking_number,tracking_url,shipping_address')
      .in('status', ['paid', 'pending_cod', 'processing', 'shipped'])
      .not('cj_order_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(25);
    const batchRes = await syncActiveQikinkOrders(supabase, (activeList ?? []) as any[], 25);
    return NextResponse.json({ ok: true, ...batchRes });
  }

  // Action: Resend Order Confirmation Email cleanly to customer
  if (action === 'send_confirmation') {
    const { data: fullOrder } = await supabase
      .from('orders')
      .select('*')
      .eq('id', String(orderId))
      .maybeSingle();
    if (!fullOrder) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    const addr = (fullOrder.shipping_address as any) || {};
    const emailRes = await sendOrderConfirmationEmail({
      orderId: String(fullOrder.id),
      email: String(fullOrder.user_email || ''),
      name: fullOrder.shipping_name,
      total: Number(fullOrder.total_amount || 0),
      paymentMethod: String(fullOrder.payment_method || 'prepaid'),
      items: Array.isArray(fullOrder.items) ? fullOrder.items : [],
      address: {
        city: addr.city || '',
        state: addr.state || '',
        zip: addr.zip || '',
      },
    });
    return NextResponse.json({ ok: emailRes.ok, error: emailRes.error });
  }

  // Action: Manually send/resend original Tax Invoice email for delivered order
  if (action === 'send_invoice') {
    const { data: fullOrder, error: fetchErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !fullOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const addr = (fullOrder.shipping_address as any) || {};
    let voucherData: any = undefined;
    try {
      voucherData = await issueOrderLoyaltyVoucher({
        id: String(fullOrder.id),
        email: String(fullOrder.user_email || ''),
        name: fullOrder.shipping_name,
        total: Number(fullOrder.total_amount || 0),
        purchasedItemTitle: Array.isArray(fullOrder.items) && fullOrder.items[0]?.title ? fullOrder.items[0].title : undefined,
      }, supabase);
    } catch (vErr) {
      console.warn('[Admin Orders] Loyalty voucher query/issue error:', vErr);
    }

    const isPartialCodOrder = String(fullOrder.payment_method || '').toLowerCase() === 'partial_cod' || Number(addr.advance_paid || 0) === 100;
    const computedAdvance = addr.advance_paid != null ? Number(addr.advance_paid) : (isPartialCodOrder ? 100 : 0);
    const computedBalance = addr.cod_balance != null
      ? Number(addr.cod_balance)
      : (isPartialCodOrder ? Math.max(0, Number(fullOrder.total_amount || 0) - 100) : 0);

    const emailResult = await sendOrderDeliveredInvoiceEmail({
      voucher: voucherData || undefined,
      orderId: String(fullOrder.id),
      email: String(fullOrder.user_email || ''),
      name: fullOrder.shipping_name,
      phone: addr.phone || '',
      total: Number(fullOrder.total_amount || 0),
      subtotal: Number(fullOrder.subtotal || fullOrder.total_amount || 0),
      paymentMethod: String(fullOrder.payment_method || 'cod'),
      advancePaid: Number((fullOrder as any).advance_paid ?? computedAdvance),
      codBalance: Number((fullOrder as any).cod_balance ?? computedBalance),
      trackingNumber: fullOrder.tracking_number,
      deliveryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      items: Array.isArray(fullOrder.items) ? fullOrder.items : [],
      address: {
        line1: addr.line1 || addr.street || '',
        flat: addr.flat || addr.flatHouse || '',
        street: addr.street || addr.areaStreet || '',
        landmark: addr.landmark || '',
        city: addr.city || '',
        state: addr.state || '',
        zip: addr.zip || '',
      },
    });

    return NextResponse.json({ ok: emailResult.ok, error: emailResult.error });
  }

  const result = await fulfillQikinkOrder(supabase, String(orderId), undefined, { force });
  if (result.ok) return NextResponse.json({ ok: true, qikinkOrderId: result.qikinkOrderId, trackingUrl: result.trackingUrl });
  return NextResponse.json(
    { ok: false, reason: result.reason },
    { status: 400 }
  );
}

export async function DELETE(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const supabase = getAdminSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const params = new URL(req.url).searchParams;
  let orderId = params.get('orderId')?.trim();
  if (!orderId) {
    try {
      const body = (await req.json()) as { orderId?: string };
      orderId = body.orderId?.trim();
    } catch {
      // ignore
    }
  }
  if (!orderId) {
    return NextResponse.json({ error: 'orderId required' }, { status: 400 });
  }

  const { error } = await supabase.from('orders').delete().eq('id', orderId);
  if (error) {
    console.error('[Admin Orders DELETE] Error:', error.message);
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, deleted: orderId });
}
