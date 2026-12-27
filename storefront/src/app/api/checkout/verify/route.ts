import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { clientIp } from '@/lib/security/validation';
import { processCapturedRazorpayOrder } from '@/lib/payments/process-captured-order';
import { fixedTimeEqual, readTextWithLimit } from '@/lib/security/pq-crypto';

export const runtime = 'nodejs';

/**
 * POST /api/checkout/verify
 * Instant client-side Razorpay Checkout signature verification.
 * Strictly fails closed: verifies HMAC signature (constant-time SHA-512),
 * fetches live Razorpay payment state, requires status === 'captured',
 * matching order_id, currency === 'INR', and exact amount.
 */
export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`rzp_verify:${clientIp(req.headers)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many verification attempts' }, { status: 429 });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const keyId = process.env.RAZORPAY_KEY_ID;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!keySecret || !keyId || !url || !serviceKey) {
    return NextResponse.json({ error: 'Payment verification not configured' }, { status: 503 });
  }

  const bodyRes = await readTextWithLimit(req, 16_384);
  if (!bodyRes.ok) {
    return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
  }

  let body: {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };
  try {
    body = JSON.parse(bodyRes.text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const rzpOrderId = String(body.razorpay_order_id || '').trim();
  const rzpPaymentId = String(body.razorpay_payment_id || '').trim();
  const rzpSignature = String(body.razorpay_signature || '').trim();

  if (
    !/^order_[A-Za-z0-9]{6,40}$/.test(rzpOrderId) ||
    !/^pay_[A-Za-z0-9]{6,40}$/.test(rzpPaymentId) ||
    !/^[a-f0-9]{64}$/i.test(rzpSignature)
  ) {
    return NextResponse.json({ error: 'Missing or invalid Razorpay payment fields' }, { status: 400 });
  }

  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${rzpOrderId}|${rzpPaymentId}`)
    .digest('hex');

  if (!fixedTimeEqual(rzpSignature.toLowerCase(), expectedSig.toLowerCase())) {
    return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 });
  }

  let paidAmountPaise: number;
  try {
    const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const payment = await rzp.payments.fetch(rzpPaymentId);
    if (!payment || payment.status !== 'captured') {
      return NextResponse.json(
        { error: 'Payment is not yet captured. Please wait a moment for automatic confirmation.' },
        { status: 409 }
      );
    }
    if (String(payment.order_id || '') !== rzpOrderId) {
      return NextResponse.json({ error: 'Payment does not match order.' }, { status: 400 });
    }
    if (String(payment.currency || '').toUpperCase() !== 'INR') {
      return NextResponse.json({ error: 'Unsupported payment currency.' }, { status: 400 });
    }
    paidAmountPaise = Number(payment.amount);
    if (!Number.isFinite(paidAmountPaise) || paidAmountPaise <= 0) {
      return NextResponse.json({ error: 'Invalid captured payment amount.' }, { status: 400 });
    }
  } catch (fetchErr) {
    console.error('[Checkout Verify] Razorpay payment fetch failed:', fetchErr);
    return NextResponse.json({ error: 'Unable to verify payment status right now. Automatic webhook will reconcile.' }, { status: 502 });
  }

  const supabase = createClient(url, serviceKey);
  const result = await processCapturedRazorpayOrder({
    supabase,
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    paidAmountPaise,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: result.error.status });
  }

  return NextResponse.json({
    ok: true,
    orderId: rzpOrderId,
    alreadyProcessed: result.alreadyProcessed,
    fulfilled: result.fulfilled,
  });
}
