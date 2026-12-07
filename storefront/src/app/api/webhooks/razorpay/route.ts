import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { fulfillQikinkOrder, isTestOrder } from '@/lib/fulfillment/qikink';
import { notifyTelegramOrder } from '@/lib/notifications/telegram';
import { sendOrderConfirmationEmail } from '@/lib/notifications/email';
import { releaseStoreCredit } from '@/lib/store-credit';

export const runtime = 'nodejs';

/**
 * POST /api/webhooks/razorpay
 * Razorpay → mark order paid → auto-fulfill via CJ (best-effort).
 * Configure in Razorpay Dashboard with events:
 *   payment.captured, payment.failed
 * Webhook secret: RAZORPAY_WEBHOOK_SECRET.
 */

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Service role ONLY. The anon key cannot read `orders` under RLS, so the
  // webhook silently found no order, skipped mark-paid and skipped fulfilment,
  // yet still answered 200 -- paid customers were never shipped.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

interface RazorpayEvent {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        status?: string;
        amount?: number;
      };
    };
  };
}

export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const supabase = getSupabase();
  if (!secret || !supabase) {
    return NextResponse.json(
      { error: 'Webhooks not configured (RAZORPAY_WEBHOOK_SECRET / SUPABASE_SERVICE_ROLE_KEY required)' },
      { status: 503 }
    );
  }

  const signature = req.headers.get('x-razorpay-signature');
  if (!signature) return NextResponse.json({ error: 'Missing signature' }, { status: 400 });

  const rawBody = await req.text();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  let event: RazorpayEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayEvent;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const orderId = event.payload?.payment?.entity?.order_id;
  if (!orderId) return NextResponse.json({ received: true, ignored: 'no order_id' });

  try {
    if (event.event === 'payment.captured') {
      let lookup = await supabase
        .from('orders')
        .select('id, status, user_email, total_amount, shipping_name, shipping_address, items, cj_order_id, payment_method')
        .eq('stripe_session_id', orderId)
        .maybeSingle();
      if (!lookup.data && !lookup.error) {
        lookup = await supabase
          .from('orders')
          .select('id, status, user_email, total_amount, shipping_name, shipping_address, items, cj_order_id, payment_method')
          .eq('razorpay_order_id', orderId)
          .maybeSingle();
      }
      if (lookup.error && /column .* does not exist/i.test(lookup.error.message)) {
        // Migration 0002 hasn't run: no payment-ref column to match on.
        // Acknowledge so Razorpay stops retrying; run the migration to
        // restore auto-fulfillment.
        console.error('Razorpay webhook: orders.stripe_session_id missing — run migration 0002.');
        return NextResponse.json({ received: true, orderId, deferred: 'missing stripe_session_id column' });
      }
      const order = lookup.data as {
        id: string;
        status: string;
        user_email?: string;
        total_amount?: number;
        shipping_name?: string;
        shipping_address?: any;
        items?: any[];
        cj_order_id?: string | null;
        payment_method?: string;
      } | null;

      // Only the transition pending -> paid may trigger fulfilment. Razorpay
      // replays webhooks; without this guard a replay dispatched a SECOND
      // physical order from the same payment.
      const justPaid = Boolean(order && order.status === 'pending');

      if (order && order.status === 'pending') {
        const isPartialCod = order.payment_method === 'partial_cod';
        const paidPaise = Number(event?.payload?.payment?.entity?.amount);

        // Anti-Tampering Amount Guard
        if (isPartialCod) {
          // Exact enforcement: MUST be exactly 10,000 paise (₹100 advance booking)
          if (paidPaise !== 10000) {
            console.error(`[SECURITY ALERT] Partial COD advance mismatch for order ${order.id}: received ${paidPaise}, expected 10000 paise`);
            return NextResponse.json({ error: 'Invalid advance payment amount' }, { status: 400 });
          }
        } else {
          // Full prepaid: must match expected full total exactly
          const expectedPaise = Math.round(Number(order.total_amount || 0) * 100);
          if (!Number.isFinite(paidPaise) || !Number.isFinite(expectedPaise) || paidPaise !== expectedPaise) {
            console.error(`[SECURITY ALERT] Prepaid amount mismatch for order ${order.id}: received ${paidPaise}, expected ${expectedPaise}`);
            return NextResponse.json({ error: 'Payment amount mismatch' }, { status: 400 });
          }
        }

        const newStatus = isPartialCod ? 'partial_paid_cod_pending' : 'paid';
        const codBalance = isPartialCod ? Math.max(0, Math.round(Number(order.total_amount || 0) - 100)) : 0;
        const advancePaid = isPartialCod ? 100 : Number(order.total_amount || 0);
        const paymentId = event.payload?.payment?.entity?.id || null;
        const existingAddress =
          order.shipping_address && typeof order.shipping_address === 'object'
            ? order.shipping_address
            : {};

        const updatePayload: Record<string, unknown> = {
          status: newStatus,
          shipping_address: {
            ...existingAddress,
            payment_status: isPartialCod ? 'partial_paid' : 'paid_full',
            advance_paid: advancePaid,
            cod_balance: codBalance,
          },
        };
        if (paymentId) {
          updatePayload.razorpay_payment_id = paymentId;
        }

        const claim = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('id', order.id)
          .eq('status', 'pending')
          .select('id')
          .maybeSingle();
        if (claim.error) {
          console.error('Razorpay webhook: failed to mark order paid:', claim.error.message);
          return NextResponse.json({ error: 'Failed to mark order paid' }, { status: 500 });
        }
        if (!claim.data) {
          // Another replay won the race.
          return NextResponse.json({ received: true, orderId, idempotent: true });
        }
        
        // Notify store owner on Telegram automatically with 1-click WhatsApp link & dispatch status
        notifyTelegramOrder({
          id: order.id,
          total: Number(order.total_amount || 0),
          paymentMethod: isPartialCod ? 'partial_cod' : 'online',
          advancePaid: isPartialCod ? 100 : Number(order.total_amount || 0),
          codBalance,
          email: order.user_email || (order as { email?: string }).email || 'customer@rareember.shop',
          name: order.shipping_name,
          itemsCount: Array.isArray(order.items) ? order.items.length : 1,
          items: order.items || [],
          address: order.shipping_address,
        }).catch((e) => console.error('Telegram notification error:', e));

        // Send customer order confirmation email immediately after payment capture
        const customerEmail = order.user_email || (order as { email?: string }).email;
        if (customerEmail) {
          const addr = (order.shipping_address as Record<string, any>) || {};
          sendOrderConfirmationEmail({
            orderId: order.id,
            email: customerEmail,
            name: order.shipping_name,
            total: Number(order.total_amount || 0),
            paymentMethod: isPartialCod ? 'partial_cod' : 'prepaid',
            items: (Array.isArray(order.items) ? order.items : []).map((it: any) => ({
              title: it.title || it.name,
              qty: it.qty,
              price: it.price,
              size: it.size,
              color: it.color,
            })),
            address: {
              city: addr.city || '',
              state: addr.state || '',
              zip: addr.zip || '',
            },
          }).catch((e) => console.error('Order confirmation email error:', e));
        }
      }

      // Best-effort auto-fulfillment. Failures are recorded and retried by
      // GET /api/fulfillment/retry — always return 200 so Razorpay stops retrying.
      let fulfilled: { ok: boolean; cjOrderId?: string; reason?: string } = { ok: false };
      try {
        if (order && (justPaid || !order.cj_order_id)) {
          if (isTestOrder(order)) {
            console.log(`[Razorpay Webhook] Order ${order.id} is a test/gateway verification drop (${order.user_email}). Skipping Qikink factory dispatch.`);
            await supabase.from('orders').update({ cj_order_id: 'TEST_ORDER_SKIPPED' }).eq('id', order.id);
            fulfilled = { ok: false, reason: 'Test/gateway verification drop. Qikink factory transmission blocked.' };
          } else {
            const result = await fulfillQikinkOrder(supabase, order.id);
            fulfilled = result.ok
              ? { ok: true, cjOrderId: result.qikinkOrderId }
              : { ok: false, reason: result.reason };
          }
        }
      } catch (err) {
        console.error('Auto-fulfillment error:', err instanceof Error ? err.message : err);
        fulfilled = { ok: false, reason: 'fulfillment threw (see logs); retry worker will pick it up' };
      }
      return NextResponse.json({ received: true, orderId, fulfilled });
    }

    if (event.event === 'payment.failed') {
      // Release any locked store credit voucher back to the customer
      try {
        const orderLookup = await supabase
          .from('orders')
          .select('id, fulfillment_error')
          .eq('stripe_session_id', orderId)
          .eq('status', 'pending')
          .maybeSingle();

        if (orderLookup.data) {
          const errText = orderLookup.data.fulfillment_error || '';
          const match = errText.match(/STORE_CREDIT_APPLIED:\s*\[([^\]]+)\]/);
          if (match && match[1]) {
            await releaseStoreCredit(match[1], supabase);
            console.log(`[Razorpay Webhook] Auto-released store credit ${match[1]} for failed order ${orderLookup.data.id}`);
          }
        }
      } catch (releaseErr) {
        console.error('[Razorpay Webhook] Error releasing store credit:', releaseErr);
      }

      // Only cancel still-pending orders — never clobber an order that has
      // since been paid/fulfilled (late failure callbacks happen).
      const cancelled = await supabase
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('stripe_session_id', orderId)
        .eq('status', 'pending');
      if (cancelled.error) {
        console.error('Razorpay webhook (failed) DB error:', cancelled.error.message);
      }
      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ received: true, ignored: event.event ?? 'unknown' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook handler failed';
    console.error('Razorpay webhook error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
