import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { releaseStoreCredit } from '@/lib/store-credit';
import { processCapturedRazorpayOrder } from '@/lib/payments/process-captured-order';
import { fixedTimeEqual, readTextWithLimit } from '@/lib/security/pq-crypto';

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

  const bodyRes = await readTextWithLimit(req, 262_144);
  if (!bodyRes.ok) {
    return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
  }
  const rawBody = bodyRes.text;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!fixedTimeEqual(signature.toLowerCase(), expected.toLowerCase())) {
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
      const paymentEntity = event.payload?.payment?.entity;
      const result = await processCapturedRazorpayOrder({
        supabase,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentEntity?.id || null,
        paidAmountPaise: paymentEntity?.amount != null ? Number(paymentEntity.amount) : null,
      });

      if (result.error) {
        return NextResponse.json({ error: result.error.message }, { status: result.error.status });
      }
      if (!result.found) {
        return NextResponse.json({ received: true, orderId, ignored: 'order not found' });
      }
      if (result.alreadyProcessed && !result.fulfilled.ok && result.fulfilled.reason === 'missing stripe_session_id column') {
        return NextResponse.json({ received: true, orderId, deferred: 'missing stripe_session_id column' });
      }
      if (result.alreadyProcessed && !result.fulfilled.ok) {
        return NextResponse.json({ received: true, orderId, idempotent: true, fulfilled: result.fulfilled });
      }

      return NextResponse.json({ received: true, orderId, fulfilled: result.fulfilled });
    }

    if (event.event === 'payment.failed') {
      // Atomically transition pending -> cancelled FIRST to eliminate TOCTOU race with payment.captured.
      const cancelled = await supabase
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('stripe_session_id', orderId)
        .eq('status', 'pending')
        .select('id, fulfillment_error')
        .maybeSingle();

      if (cancelled.error) {
        console.error('Razorpay webhook (failed) DB error:', cancelled.error.message);
      } else if (cancelled.data?.id) {
        const errText = cancelled.data.fulfillment_error || '';
        const match = errText.match(/STORE_CREDIT_APPLIED:\s*\[([^\]]+)\]/);
        if (match && match[1]) {
          await releaseStoreCredit(match[1], supabase, cancelled.data.id).catch((releaseErr) =>
            console.error('[Razorpay Webhook] Error releasing store credit:', releaseErr)
          );
          console.log(`[Razorpay Webhook] Auto-released store credit ${match[1]} for cancelled order ${cancelled.data.id}`);
        }
      }
      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ received: true, ignored: event.event ?? 'unknown' });
  } catch (err) {
    console.error('Razorpay webhook error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
