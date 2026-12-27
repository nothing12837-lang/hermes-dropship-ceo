import { SupabaseClient } from '@supabase/supabase-js';
import { fulfillQikinkOrder, isTestOrder } from '@/lib/fulfillment/qikink';
import { notifyTelegramOrder } from '@/lib/notifications/telegram';
import { sendOrderConfirmationEmail } from '@/lib/notifications/email';
import { autoHandleOrderLifecycleForHermes } from '@/lib/agent/auto-triage';

export interface ProcessCapturedOrderResult {
  found: boolean;
  alreadyProcessed: boolean;
  justPaid: boolean;
  fulfilled: { ok: boolean; cjOrderId?: string; reason?: string };
  error?: { message: string; status: number };
}

/**
 * Shared atomic finalization pipeline used by both `/api/webhooks/razorpay`
 * and `/api/checkout/verify`. Claims `pending -> paid` strictly once, awaits
 * Telegram + Confirmation Email notifications, and dispatches to Qikink.
 */
export async function processCapturedRazorpayOrder(params: {
  supabase: SupabaseClient;
  razorpayOrderId: string;
  razorpayPaymentId?: string | null;
  paidAmountPaise?: number | null;
}): Promise<ProcessCapturedOrderResult> {
  const { supabase, razorpayOrderId, razorpayPaymentId, paidAmountPaise } = params;

  let lookup = await supabase
    .from('orders')
    .select('id, status, user_email, total_amount, shipping_name, shipping_address, items, cj_order_id, payment_method')
    .eq('stripe_session_id', razorpayOrderId)
    .maybeSingle();

  if (!lookup.data && !lookup.error) {
    lookup = await supabase
      .from('orders')
      .select('id, status, user_email, total_amount, shipping_name, shipping_address, items, cj_order_id, payment_method')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();
  }

  if (lookup.error && /column .* does not exist/i.test(lookup.error.message)) {
    return {
      found: false,
      alreadyProcessed: false,
      justPaid: false,
      fulfilled: { ok: false, reason: 'missing stripe_session_id column' },
    };
  }

  const order = lookup.data as {
    id: string;
    status: string;
    user_email?: string;
    total_amount?: number;
    shipping_name?: string;
    shipping_address?: Record<string, any>;
    items?: any[];
    cj_order_id?: string | null;
    payment_method?: string;
  } | null;

  if (!order) {
    return {
      found: false,
      alreadyProcessed: false,
      justPaid: false,
      fulfilled: { ok: false, reason: 'Order not found' },
    };
  }

  const justPaid = order.status === 'pending';

  if (justPaid) {
    const isPartialCod = order.payment_method === 'partial_cod';
    if (paidAmountPaise == null || !Number.isFinite(paidAmountPaise) || paidAmountPaise <= 0) {
      return {
        found: true,
        alreadyProcessed: false,
        justPaid: false,
        fulfilled: { ok: false, reason: 'Verified payment amount required' },
        error: { message: 'Verified payment amount required', status: 502 },
      };
    }
    if (isPartialCod) {
      if (paidAmountPaise !== 10000) {
        return {
          found: true,
          alreadyProcessed: false,
          justPaid: false,
          fulfilled: { ok: false, reason: 'Invalid advance payment amount' },
          error: { message: 'Invalid advance payment amount', status: 400 },
        };
      }
    } else {
      const expectedPaise = Math.round(Number(order.total_amount || 0) * 100);
      if (!Number.isFinite(expectedPaise) || paidAmountPaise !== expectedPaise) {
        return {
          found: true,
          alreadyProcessed: false,
          justPaid: false,
          fulfilled: { ok: false, reason: 'Payment amount mismatch' },
          error: { message: 'Payment amount mismatch', status: 400 },
        };
      }
    }

    const codBalance = isPartialCod ? Math.max(0, Math.round(Number(order.total_amount || 0) - 100)) : 0;
    const advancePaid = isPartialCod ? 100 : Number(order.total_amount || 0);
    const existingAddress =
      order.shipping_address && typeof order.shipping_address === 'object'
        ? order.shipping_address
        : {};

    const updatePayload: Record<string, unknown> = {
      status: 'paid',
      shipping_address: {
        ...existingAddress,
        payment_status: isPartialCod ? 'partial_paid' : 'paid_full',
        advance_paid: advancePaid,
        cod_balance: codBalance,
      },
    };
    if (razorpayPaymentId) {
      updatePayload.razorpay_payment_id = razorpayPaymentId;
    }

    const claim = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', order.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (claim.error) {
      console.error('[Razorpay Capture] Failed to mark order paid:', claim.error.message);
      return {
        found: true,
        alreadyProcessed: false,
        justPaid: false,
        fulfilled: { ok: false, reason: 'Failed to mark order paid' },
        error: { message: 'Failed to mark order paid', status: 500 },
      };
    }

    if (!claim.data) {
      // Lost race with concurrent webhook or client verify
      return {
        found: true,
        alreadyProcessed: true,
        justPaid: false,
        fulfilled: { ok: Boolean(order.cj_order_id), cjOrderId: order.cj_order_id || undefined },
      };
    }

    order.status = 'paid';
    order.shipping_address = updatePayload.shipping_address as Record<string, any>;

    const customerEmail = order.user_email || (order as { email?: string }).email;
    const addr = order.shipping_address || {};

    // Strictly await notifications before returning so serverless never terminates sockets early
    await Promise.allSettled([
      notifyTelegramOrder({
        id: order.id,
        total: Number(order.total_amount || 0),
        paymentMethod: isPartialCod ? 'partial_cod' : 'online',
        advancePaid,
        codBalance,
        email: customerEmail || 'customer@rareember.shop',
        name: order.shipping_name,
        itemsCount: Array.isArray(order.items) ? order.items.length : 1,
        items: order.items || [],
        address: addr,
      }),
      customerEmail
        ? sendOrderConfirmationEmail({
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
          })
        : Promise.resolve(),
    ]);
  }

  let fulfilled: { ok: boolean; cjOrderId?: string; reason?: string } = { ok: false };
  try {
    if (justPaid || !order.cj_order_id) {
      if (isTestOrder(order)) {
        console.log(`[Razorpay Capture] Order ${order.id} identified as test order (${order.user_email}). Skipping Qikink.`);
        await supabase.from('orders').update({ cj_order_id: 'TEST_ORDER_SKIPPED' }).eq('id', order.id);
        fulfilled = { ok: false, reason: 'Test/gateway verification drop. Qikink factory transmission blocked.' };
      } else {
        const result = await fulfillQikinkOrder(supabase, order.id);
        fulfilled = result.ok
          ? { ok: true, cjOrderId: result.qikinkOrderId }
          : { ok: false, reason: result.reason };
      }
    } else {
      fulfilled = { ok: true, cjOrderId: order.cj_order_id || undefined };
    }
  } catch (err) {
    console.error('[Razorpay Capture] Auto-fulfillment error:', err instanceof Error ? err.message : err);
    fulfilled = { ok: false, reason: 'Fulfillment queued for retry worker' };
  }

  if (justPaid) {
    await autoHandleOrderLifecycleForHermes({
      orderId: order.id,
      totalAmount: Number(order.total_amount || 0),
      paymentMethod: order.payment_method === 'partial_cod' ? 'partial_cod' : 'prepaid',
      fulfilledOk: fulfilled.ok,
      cjOrderId: fulfilled.cjOrderId,
      reason: fulfilled.reason,
      isTest: isTestOrder(order),
    }).catch(() => undefined);
  }

  return {
    found: true,
    alreadyProcessed: !justPaid,
    justPaid,
    fulfilled,
  };
}
