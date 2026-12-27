import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAdmin } from '@/lib/security/auth';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { readTextWithLimit } from '@/lib/security/pq-crypto';
import { generateSignedStoreCreditV2 } from '@/lib/store-credit';
import { sendStoreCreditActivatedEmail } from '@/lib/notifications/email';
import { notifyTelegramStoreCreditReleased } from '@/lib/notifications/telegram';

export const runtime = 'nodejs';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/**
 * GET /api/admin/returns/approve
 * Lists all customer return/replacement/store-credit claims from returns & return_claims.
 * Gated by ADMIN_SECRET.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`admin_returns_get:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized — Admin passkey required' }, { status: 401 });
  }
  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase database credentials not configured' }, { status: 503 });
  }

  const seen = new Map<string, any>();
  for (const tableName of ['returns', 'return_claims'] as const) {
    try {
      const { data, error } = await supabase
        .from(tableName)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const key = String(row.claim_id || row.id);
          if (!seen.has(key)) seen.set(key, { ...row, _source: tableName });
        }
      }
    } catch {
      // ignore absent fallback table
    }
  }

  const claims = Array.from(seen.values()).sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
  return NextResponse.json({ claims });
}

/**
 * POST /api/admin/returns/approve
 *
 * Founder 1-Click Action to Approve and Release 100% Store Credit
 * once unboxing/defect verification or original piece return is confirmed.
 *
 * Body: { claimId?: string; orderId?: string; action: 'release_credit' | 'approve_exchange' | 'reject' }
 * Gated by ADMIN_SECRET.
 */
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`admin_approve:${clientIp(req.headers)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized — Admin passkey required' }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase database credentials not configured' }, { status: 503 });
  }

  try {
    const rawBody = await readTextWithLimit(req, 8_192);
    if (!rawBody.ok) {
      return NextResponse.json({ error: rawBody.error }, { status: rawBody.status });
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody.text) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const rawClaimId = String(body.claimId || '').trim();
    const rawOrderId = String(body.orderId || '').trim();
    const action = String(body.action || 'release_credit').trim().toLowerCase();

    if (!rawClaimId && !rawOrderId) {
      return NextResponse.json({ error: 'claimId or orderId is required' }, { status: 400 });
    }

    // 1. Locate the claim across returns, return_claims, or orders table
    let returnRecord: any = null;
    let orderRecord: any = null;

    // Check returns table
    try {
      let q = supabase.from('returns').select('*');
      if (rawClaimId) q = q.eq('claim_id', rawClaimId);
      else if (rawOrderId) q = q.eq('order_id', rawOrderId);
      const { data, error } = await q.order('created_at', { ascending: false }).limit(1);
      if (!error && data && data.length > 0) returnRecord = data[0];
    } catch {
      // returns table might not exist
    }

    // Check return_claims table
    if (!returnRecord) {
      try {
        let q = supabase.from('return_claims').select('*');
        if (rawClaimId) q = q.eq('claim_id', rawClaimId);
        else if (rawOrderId) q = q.eq('order_id', rawOrderId);
        const { data, error } = await q.order('created_at', { ascending: false }).limit(1);
        if (!error && data && data.length > 0) returnRecord = data[0];
      } catch {
        // return_claims table fallback
      }
    }

    // Resolve Order ID
    const targetOrderId = returnRecord?.order_id || rawOrderId || rawClaimId;

    // Fetch order details for customer info, total, and status updates
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (targetOrderId) {
      if (UUID_REGEX.test(targetOrderId)) {
        const { data: orderData } = await supabase
          .from('orders')
          .select('*')
          .eq('id', targetOrderId)
          .maybeSingle();
        orderRecord = orderData;
      } else {
        const { data: recentOrders } = await supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        if (recentOrders) {
          orderRecord = recentOrders.find((o: any) =>
            o.id.toLowerCase().startsWith(targetOrderId.toLowerCase())
          ) || null;
        }
      }
    }

    if (!returnRecord && !orderRecord) {
      return NextResponse.json({ error: 'No matching return claim or order found' }, { status: 404 });
    }

    const effectiveOrderId = orderRecord?.id || returnRecord?.order_id || targetOrderId;
    const effectiveClaimId = returnRecord?.claim_id || rawClaimId || `RE-CLM-${effectiveOrderId.slice(0, 8).toUpperCase()}`;

    // Target the specific claim if claim_id is known, otherwise order_id
    const targetCol = returnRecord?.claim_id || rawClaimId ? 'claim_id' : 'order_id';
    const targetVal = targetCol === 'claim_id' ? effectiveClaimId : effectiveOrderId;

    // Handle Actions
    if (action === 'release_credit') {
      const ordStatus = String(orderRecord?.status || '').toLowerCase();
      if (['pending', 'cancelled', 'failed', 'pending_cod', 'refunded', 'returned'].includes(ordStatus)) {
        return NextResponse.json(
          { error: 'Cannot release store credit for an unpaid, cancelled, refunded, or returned order.' },
          { status: 400 }
        );
      }
      if (returnRecord?.is_redeemed === true || returnRecord?.status === 'credit_released') {
        return NextResponse.json(
          { error: 'Store credit for this claim has already been released or redeemed.' },
          { status: 409 }
        );
      }
      const orderTotal = Number(orderRecord?.total_amount || returnRecord?.order_total_inr || 0);
      const isPartialCod = String(orderRecord?.payment_method || '').toLowerCase() === 'partial_cod';
      const ordAddr = (orderRecord?.shipping_address as any) || {};
      const creditCap =
        isPartialCod && ordStatus !== 'delivered' && ordStatus !== 'completed'
          ? Math.min(orderTotal, Number(ordAddr.advance_paid || 100))
          : orderTotal;
      const requestedCredit = returnRecord?.credit_amount
        ? Number(returnRecord.credit_amount)
        : Math.max(1, Math.round(creditCap));
      const creditAmount = Math.max(1, Math.min(requestedCredit, Math.round(creditCap || requestedCredit)));

      // Get or generate v2 post-quantum-hardened signed voucher code (128-bit HMAC-SHA3-512)
      let voucherCode = returnRecord?.voucher_code;
      if (!voucherCode || !voucherCode.startsWith('CREDIT-')) {
        voucherCode = generateSignedStoreCreditV2(effectiveOrderId, creditAmount);
      }

      // Conditionally transition claim ONLY from pending / pending_pickup so re-approval cannot reset is_redeemed
      try {
        await supabase
          .from('returns')
          .update({
            status: 'credit_released',
            voucher_code: voucherCode,
            is_redeemed: false,
            credit_amount: creditAmount,
            updated_at: new Date().toISOString(),
          })
          .eq(targetCol, targetVal)
          .in('status', ['pending', 'pending_pickup']);
      } catch {
        // table update fallback
      }

      // Update return_claims table conditionally
      try {
        await supabase
          .from('return_claims')
          .update({
            status: 'credit_released',
            voucher_code: voucherCode,
            is_redeemed: false,
            notes: `[STORE_CREDIT_RELEASED: ${voucherCode} (₹${creditAmount})] ${returnRecord?.notes || ''}`.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq(targetCol, targetVal)
          .in('status', ['pending', 'pending_pickup']);
      } catch {
        // table update fallback
      }

      // Update orders table to refunded + note voucher released
      try {
        await supabase
          .from('orders')
          .update({
            status: 'refunded',
            fulfillment_error: `STORE_CREDIT_RELEASED: [${voucherCode}] Value: ₹${creditAmount} (100% Store Credit) | Claim: ${effectiveClaimId}`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', effectiveOrderId);
      } catch (e) {
        console.warn('[Admin Returns Approve] Order status update failed:', e);
      }

      // Always send activated voucher to the verified order owner email first (never trust unverified contact override)
      const customerContact = String(returnRecord?.contact || '').trim();
      const customerEmail =
        orderRecord?.user_email ||
        orderRecord?.shipping_address?.email ||
        (customerContact.includes('@') ? customerContact : null);
      const customerName =
        orderRecord?.shipping_name ||
        orderRecord?.shipping_address?.name ||
        'Valued Patron';

      // Automatically send Resend email with active voucher code
      if (customerEmail) {
        await sendStoreCreditActivatedEmail({
          email: customerEmail,
          name: customerName,
          orderId: effectiveOrderId,
          claimId: effectiveClaimId,
          voucherCode,
          amount: creditAmount,
        }).catch((e) => console.error('[Admin Returns Approve] Email dispatch failed:', e));
      }

      // Ping Telegram with confirmation
      await notifyTelegramStoreCreditReleased({
        orderId: effectiveOrderId,
        claimId: effectiveClaimId,
        customerName,
        voucherCode,
        amount: creditAmount,
        email: customerEmail || undefined,
      }).catch((e) => console.error('[Admin Returns Approve] Telegram ping failed:', e));

      return NextResponse.json({
        success: true,
        ok: true,
        status: 'credit_released',
        voucherCode,
        creditAmount,
        claimId: effectiveClaimId,
        orderId: effectiveOrderId,
        message: `Store credit voucher ${voucherCode} (₹${creditAmount}) successfully approved, activated, and emailed to customer.`,
      });
    }

    if (action === 'approve_exchange') {
      try {
        await supabase
          .from('returns')
          .update({ status: 'approved', updated_at: new Date().toISOString() })
          .eq(targetCol, targetVal);
        await supabase
          .from('return_claims')
          .update({ status: 'approved', updated_at: new Date().toISOString() })
          .eq(targetCol, targetVal);
      } catch {
        // ignore
      }
      return NextResponse.json({ success: true, ok: true, status: 'approved', claimId: effectiveClaimId });
    }

    if (action === 'reject') {
      try {
        await supabase
          .from('returns')
          .update({ status: 'rejected', updated_at: new Date().toISOString() })
          .eq(targetCol, targetVal);
        await supabase
          .from('return_claims')
          .update({ status: 'rejected', updated_at: new Date().toISOString() })
          .eq(targetCol, targetVal);
      } catch {
        // ignore
      }
      return NextResponse.json({ success: true, ok: true, status: 'rejected', claimId: effectiveClaimId });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err: any) {
    console.error('POST /api/admin/returns/approve error:', err);
    return NextResponse.json({ error: 'Server error approving claim' }, { status: 500 });
  }
}
